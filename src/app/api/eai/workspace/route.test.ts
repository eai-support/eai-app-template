/** @jest-environment node */

const mockGetAccessToken = jest.fn();
jest.mock('@enterpriseaigroup/core/server', () => ({
  getAccessToken: () => mockGetAccessToken(),
}));

import { GET, POST } from './route';
import { NO_WORKSPACE_MESSAGE } from '@/lib/platform/session-resolve';

const TWO_WORKSPACES = [
  {
    id: 'tenant-a',
    slug: 'a',
    displayName: 'Age Care Alpha',
    depth: 2,
    role: 'tenant-viewer',
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'tenant-b',
    slug: 'b',
    displayName: 'Age Care Beta',
    depth: 2,
    role: 'tenant-viewer',
    createdAt: '2026-12-01T00:00:00Z',
  },
];

function resolved(activeTenantId: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      status: 'resolved',
      userId: 'user-1',
      product: 'skedtris',
      productAllowed: true,
      activeTenantId,
      apiBaseUrl: 'https://api.test/public',
      routingMode: 'api_only',
    }),
  };
}

function refused(status: 'selection_required' | 'blocked', reason: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      status,
      userId: 'user-1',
      product: 'skedtris',
      productAllowed: false,
      routingMode: status,
      reason,
      candidateTenants: [
        'tenant_not_found',
        'tenant_selection_required',
      ].includes(reason)
        ? TWO_WORKSPACES
        : [],
    }),
  };
}

function request(
  method: 'GET' | 'POST',
  options: { cookie?: string; body?: unknown } = {},
) {
  return new Request('https://skedtris.test/api/eai/workspace', {
    method,
    headers: {
      'content-type': 'application/json',
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    body: method === 'POST' ? JSON.stringify(options.body) : undefined,
  });
}

const GROUP = {
  product: 'skedtris',
  currentAppHost: 'skedtris.test',
  mode: 'group',
};

function resolveBodies() {
  return (global.fetch as jest.Mock).mock.calls.map(([, init]) =>
    JSON.parse(init.body),
  );
}

describe('3796-apps-sso-template:AC-6 workspace choice in group mode', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      EAI_TENANT_MODE: 'group',
      NEXT_PUBLIC_EAI_TENANT_ID: 'vendor-tenant',
      EAI_PRODUCT_SLUG: 'skedtris',
      ROUTING_BOOTSTRAP_PUBLIC_API_URL: 'https://bootstrap.test',
      APP_BASE_PATH: '/skedtris',
    };
    mockGetAccessToken.mockResolvedValue('user-token');
    global.fetch = jest.fn();
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.resetAllMocks();
  });

  it('resolves a person with one eligible workspace without a picker', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(resolved('tenant-a'));

    const response = await GET(request('GET'));

    await expect(response.json()).resolves.toEqual({
      status: 'resolved',
      activeTenantId: 'tenant-a',
    });
    expect(resolveBodies()).toEqual([GROUP]);
    expect(JSON.stringify(resolveBodies())).not.toContain('vendor-tenant');
  });

  it('lists the workspaces of a person in several', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      refused('selection_required', 'tenant_selection_required'),
    );

    const response = await GET(request('GET'));

    await expect(response.json()).resolves.toEqual({
      status: 'selection_required',
      candidates: [
        { id: 'tenant-a', displayName: 'Age Care Alpha' },
        { id: 'tenant-b', displayName: 'Age Care Beta' },
      ],
    });
  });

  it('keeps a confirmed choice: one resolve with it, cookie untouched', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(resolved('tenant-b'));

    const response = await GET(
      request('GET', { cookie: 'eai-workspace=tenant-b' }),
    );

    await expect(response.json()).resolves.toEqual({
      status: 'resolved',
      activeTenantId: 'tenant-b',
    });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(resolveBodies()).toEqual([
      { ...GROUP, requestedTenantId: 'tenant-b' },
    ]);
  });

  it('drops a forged choice that resolve refuses and shows the picker again', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(refused('blocked', 'tenant_not_found'))
      .mockResolvedValueOnce(
        refused('selection_required', 'tenant_selection_required'),
      );

    const response = await GET(
      request('GET', { cookie: 'eai-workspace=someone-elses' }),
    );

    expect(response.headers.get('set-cookie')).toMatch(
      /^eai-workspace=; .*Max-Age=0/,
    );
    await expect(response.json()).resolves.toMatchObject({
      status: 'selection_required',
    });
    expect(resolveBodies()).toEqual([
      { ...GROUP, requestedTenantId: 'someone-elses' },
      GROUP,
    ]);
  });

  it('drops a stored choice that resolve blocks for any other reason, and resolves afresh', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(
        refused('blocked', 'product_not_enabled_in_region'),
      )
      .mockResolvedValueOnce(resolved('tenant-a'));

    const response = await GET(
      request('GET', { cookie: 'eai-workspace=tenant-b' }),
    );

    expect(response.headers.get('set-cookie')).toMatch(
      /^eai-workspace=; .*Max-Age=0/,
    );
    await expect(response.json()).resolves.toEqual({
      status: 'resolved',
      activeTenantId: 'tenant-a',
    });
    expect(resolveBodies()).toEqual([
      { ...GROUP, requestedTenantId: 'tenant-b' },
      GROUP,
    ]);
  });

  it('stores a choice only after resolve confirms it, in an httpOnly cookie', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(resolved('tenant-b'));

    const response = await POST(
      request('POST', { body: { tenantId: 'tenant-b' } }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBe(
      'eai-workspace=tenant-b; Path=/skedtris; HttpOnly; Secure; SameSite=Lax',
    );
    expect(resolveBodies()).toEqual([
      { ...GROUP, requestedTenantId: 'tenant-b' },
    ]);
  });

  it('refuses a workspace the person cannot use, and stores nothing', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      refused('blocked', 'tenant_not_found'),
    );

    const response = await POST(
      request('POST', { body: { tenantId: 'vendor-tenant' } }),
    );

    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      status: 'selection_required',
    });
  });

  it('refuses a malformed workspace ID without calling PublicAPI', async () => {
    for (const tenantId of ['', '../x', 'a b', 42, 'x'.repeat(129)]) {
      expect((await POST(request('POST', { body: { tenantId } }))).status).toBe(
        422,
      );
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('tells a person in no eligible workspace to ask their admin', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      refused('blocked', 'no_tenants'),
    );

    const response = await GET(request('GET'));

    await expect(response.json()).resolves.toEqual({
      status: 'blocked',
      message: NO_WORKSPACE_MESSAGE,
    });
  });

  it('needs a signed-in person', async () => {
    mockGetAccessToken.mockResolvedValue(null);

    expect((await GET(request('GET'))).status).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('does not exist in fixed mode', async () => {
    process.env.EAI_TENANT_MODE = 'fixed';

    expect((await GET(request('GET'))).status).toBe(404);
    expect(
      (await POST(request('POST', { body: { tenantId: 'tenant-a' } }))).status,
    ).toBe(404);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
