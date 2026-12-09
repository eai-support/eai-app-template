/** @jest-environment node */

const ENV = {
  ENTRA_TENANT_ID: 'tenant-guid',
  ENTRA_TENANT_NAME: 'example-ciam',
  ENTRA_CLIENT_ID: 'app-client-id',
  ENTRA_CLIENT_SECRET: 'app-client-secret',
  ENTRA_SCOPES:
    'openid profile email offline_access api://publicapi-id/access_as_user',
};

function tokenResponse(token: string, expiresIn = 3600) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ access_token: token, expires_in: expiresIn }),
  };
}

async function loadAppToken() {
  return import('./app-token');
}

describe('3796-apps-sso-template:AC-2 app-only token for the company lookup', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv, ...ENV };
    global.fetch = jest.fn().mockResolvedValue(tokenResponse('token-1'));
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.resetAllMocks();
  });

  it('turns the API scope in ENTRA_SCOPES into <app ID URI>/.default', async () => {
    const { publicApiAppScope } = await loadAppToken();
    expect(publicApiAppScope(ENV.ENTRA_SCOPES)).toBe(
      'api://publicapi-id/.default',
    );
    expect(publicApiAppScope('openid api://publicapi-id/.default')).toBe(
      'api://publicapi-id/.default',
    );
    expect(publicApiAppScope('openid profile email')).toBeNull();
    expect(publicApiAppScope('api://publicapi-id')).toBeNull();
    expect(publicApiAppScope(undefined)).toBeNull();
  });

  it("requests a client-credentials token with the app's own registration", async () => {
    const { getPublicApiAppToken } = await loadAppToken();

    await expect(getPublicApiAppToken()).resolves.toBe('token-1');

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe(
      'https://example-ciam.ciamlogin.com/tenant-guid/oauth2/v2.0/token',
    );
    expect(init.method).toBe('POST');
    const body = new URLSearchParams(init.body as URLSearchParams);
    expect(Object.fromEntries(body)).toEqual({
      grant_type: 'client_credentials',
      client_id: 'app-client-id',
      client_secret: 'app-client-secret',
      scope: 'api://publicapi-id/.default',
    });
  });

  it('reuses the token until a minute before it expires, then fetches a new one', async () => {
    const { getPublicApiAppToken } = await loadAppToken();
    let now = 1_000_000;
    const clock = () => now;

    await getPublicApiAppToken(clock);
    now += 3600_000 - 61_000;
    await expect(getPublicApiAppToken(clock)).resolves.toBe('token-1');
    expect(global.fetch).toHaveBeenCalledTimes(1);

    (global.fetch as jest.Mock).mockResolvedValue(tokenResponse('token-2'));
    now += 2_000;
    await expect(getPublicApiAppToken(clock)).resolves.toBe('token-2');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('fails without a request when the app has no PublicAPI scope or secret', async () => {
    process.env.ENTRA_SCOPES = 'openid profile email';
    const { getPublicApiAppToken } = await loadAppToken();
    await expect(getPublicApiAppToken()).rejects.toThrow('not configured');

    process.env = { ...originalEnv, ...ENV, ENTRA_CLIENT_SECRET: '' };
    await expect(getPublicApiAppToken()).rejects.toThrow('not configured');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails on a refused or malformed token answer and caches nothing', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: 'invalid_client' }),
    });
    const { getPublicApiAppToken } = await loadAppToken();
    await expect(getPublicApiAppToken()).rejects.toThrow('401');

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 42 }),
    });
    await expect(getPublicApiAppToken()).rejects.toThrow('malformed');

    await expect(getPublicApiAppToken()).resolves.toBe('token-1');
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });
});
