/** @jest-environment node */
const auth = jest.fn();
jest.mock('@/auth', () => ({ auth: () => auth() }));

import { GET } from './route';

const originalEnv = process.env;
const DEFAULT = 'https://app-abc.example.azurecontainerapps.io';

beforeEach(() => {
  process.env = {
    ...originalEnv,
    AUTH_URL: `${DEFAULT}/api/auth`,
    APP_CUSTOM_DOMAINS: 'www.customer.com',
    ENTRA_TENANT_NAME: 'directory',
    ENTRA_TENANT_ID: 'directory-id',
  };
  auth.mockResolvedValue({ user: { id: 'u1' } });
});
afterEach(() => {
  process.env = originalEnv;
  jest.clearAllMocks();
});

async function postLogoutRedirect(headers: Record<string, string>): Promise<string> {
  const response = await GET(new Request(`${DEFAULT}/api/auth/entra-logout`, { headers }));
  const { url } = (await response.json()) as { url: string };
  expect(url.startsWith('https://directory.ciamlogin.com/directory-id/oauth2/v2.0/logout?')).toBe(
    true,
  );
  return new URL(url).searchParams.get('post_logout_redirect_uri') ?? '';
}

describe('entra-logout post_logout_redirect_uri', () => {
  it('returns to the custom domain the user signed in on', async () => {
    expect(await postLogoutRedirect({ 'x-forwarded-host': 'www.customer.com' })).toBe(
      'https://www.customer.com/auth/signout',
    );
  });

  it('returns to the default origin on the default host', async () => {
    expect(await postLogoutRedirect({ host: 'app-abc.example.azurecontainerapps.io' })).toBe(
      `${DEFAULT}/auth/signout`,
    );
  });

  it('ignores a spoofed host and uses the default origin', async () => {
    expect(await postLogoutRedirect({ 'x-forwarded-host': 'evil.example' })).toBe(
      `${DEFAULT}/auth/signout`,
    );
  });

  it('uses the validated origin for the no-tenant-config fallback', async () => {
    delete process.env.ENTRA_TENANT_NAME;
    const response = await GET(
      new Request(`${DEFAULT}/api/auth/entra-logout`, {
        headers: { 'x-forwarded-host': 'www.customer.com' },
      }),
    );
    expect(await response.json()).toEqual({ url: 'https://www.customer.com/auth/signout' });
  });
});
