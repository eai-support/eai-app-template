import {
  COMPANY_SIGN_IN_REQUIRED_MESSAGE,
  getRoutingRedirectUrl,
  NO_WORKSPACE_MESSAGE,
  resolvePublicApiBaseUrl,
} from '@/lib/platform/session-resolve';

const originalEnv = process.env;

describe('resolvePublicApiBaseUrl', () => {
  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.ROUTING_BOOTSTRAP_PUBLIC_API_URL = 'https://api.example.com';
    global.fetch = jest.fn();
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.resetAllMocks();
  });

  it('returns fallback base URL when no user token is available', async () => {
    const result = await resolvePublicApiBaseUrl({
      accessToken: null,
      fallbackBaseUrl: 'https://api.test.example.com',
      product: 'eai-app-template',
    });

    expect(result.baseUrl).toBe('https://api.test.example.com');
    expect(result.routing).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns resolved regional API base URL for authenticated users', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'resolved',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: true,
        apiBaseUrl: 'https://api.eu.example.com',
        appBaseUrl: null,
        routingMode: 'api_only',
      }),
    });

    const result = await resolvePublicApiBaseUrl({
      accessToken: 'user-token',
      fallbackBaseUrl: 'https://api.test.example.com',
      product: 'eai-app-template',
      currentAppHost: 'localhost:3000',
      requestedTenantId: 'tenant-eu',
    });

    expect(result.baseUrl).toBe('https://api.eu.example.com');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.example.com/v4/identity/session/resolve',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer user-token',
        }),
      }),
    );
  });

  it('HP001 uses the v4 identity bootstrap route without feature flags', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'resolved',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: true,
        apiBaseUrl: 'https://api.eu.example.com',
        appBaseUrl: null,
        routingMode: 'api_only',
      }),
    });

    await resolvePublicApiBaseUrl({
      accessToken: 'user-token',
      fallbackBaseUrl: 'https://api.test.example.com',
      product: 'eai-app-template',
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.example.com/v4/identity/session/resolve',
      expect.any(Object),
    );
  });

  it('throws RoutingResolutionError when tenant selection is required', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'selection_required',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: false,
        apiBaseUrl: null,
        appBaseUrl: null,
        routingMode: 'selection_required',
        reason: 'tenant_selection_required',
        candidateTenants: [
          {
            id: 'tenant-eu',
            slug: 'tenant-eu',
            displayName: 'Tenant EU',
            depth: 2,
            role: 'tenant-viewer',
            createdAt: '2026-04-08T00:00:00Z',
            homeRegion: 'eu',
          },
        ],
      }),
    });

    try {
      await resolvePublicApiBaseUrl({
        accessToken: 'user-token',
        fallbackBaseUrl: 'https://api.test.example.com',
        product: 'eai-app-template',
      });
      throw new Error('Expected RoutingResolutionError to be thrown');
    } catch (error) {
      expect(error).toHaveProperty('statusCode', 409);
      expect(error).toHaveProperty(
        'responseBody.candidateTenants.0.id',
        'tenant-eu',
      );
    }
  });

  it('throws RoutingResolutionError when routing is blocked', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'blocked',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: false,
        apiBaseUrl: null,
        appBaseUrl: null,
        routingMode: 'blocked',
        reason: 'tenant_region_unresolved',
      }),
    });

    await expect(
      resolvePublicApiBaseUrl({
        accessToken: 'user-token',
        fallbackBaseUrl: 'https://api.test.example.com',
        product: 'eai-app-template',
      }),
    ).rejects.toHaveProperty('statusCode', 403);
  });

  it('3796-apps-sso-template:AC-3 surfaces COMPANY_SIGN_IN_REQUIRED instead of falling back', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: 'COMPANY_SIGN_IN_REQUIRED',
        message: 'Sign in through your company.',
      }),
    });

    await expect(
      resolvePublicApiBaseUrl({
        accessToken: 'user-token',
        fallbackBaseUrl: 'https://api.test.example.com',
        product: 'eai-app-template',
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'COMPANY_SIGN_IN_REQUIRED',
      message: COMPANY_SIGN_IN_REQUIRED_MESSAGE,
    });
  });

  it('3796-apps-sso-template:AC-3 tells a person with no workspace to ask their admin', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'blocked',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: false,
        routingMode: 'blocked',
        reason: 'no_tenants',
      }),
    });

    await expect(
      resolvePublicApiBaseUrl({
        accessToken: 'user-token',
        fallbackBaseUrl: 'https://api.test.example.com',
        product: 'eai-app-template',
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'NO_WORKSPACE',
      message: NO_WORKSPACE_MESSAGE,
    });
  });

  it('3796-apps-sso-template:AC-5 sends mode group only when asked, and no mode in fixed mode', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'resolved',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: true,
        activeTenantId: 'tenant-b',
        apiBaseUrl: 'https://api.eu.example.com',
        routingMode: 'api_only',
      }),
    });

    await resolvePublicApiBaseUrl({
      accessToken: 'user-token',
      product: 'eai-app-template',
      requestedTenantId: 'tenant-a',
    });
    await resolvePublicApiBaseUrl({
      accessToken: 'user-token',
      product: 'eai-app-template',
      mode: 'group',
    });

    const bodies = (global.fetch as jest.Mock).mock.calls.map(([, init]) =>
      JSON.parse(init.body),
    );
    expect(bodies[0]).toEqual({
      product: 'eai-app-template',
      requestedTenantId: 'tenant-a',
    });
    expect(bodies[1]).toEqual({ product: 'eai-app-template', mode: 'group' });
  });

  it('returns redirect URL when routing resolves to redirect mode', () => {
    expect(
      getRoutingRedirectUrl({
        status: 'resolved',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: true,
        apiBaseUrl: 'https://api.eu.example.com',
        appBaseUrl: 'https://app.eu.example.com/',
        routingMode: 'redirect',
        currentHostMatchesTarget: false,
      }),
    ).toBe('https://app.eu.example.com');
  });

  it('returns null when routing does not require redirect', () => {
    expect(
      getRoutingRedirectUrl({
        status: 'resolved',
        userId: 'user-123',
        product: 'eai-app-template',
        productAllowed: true,
        apiBaseUrl: 'https://api.eu.example.com',
        appBaseUrl: null,
        routingMode: 'api_only',
        currentHostMatchesTarget: null,
      }),
    ).toBeNull();
  });
});
