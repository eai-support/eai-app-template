/** @jest-environment node */

const mockGetAppToken = jest.fn();
jest.mock('@/lib/platform/app-token', () => ({
  getPublicApiAppToken: () => mockGetAppToken(),
}));

function request(email: unknown, address = '203.0.113.7') {
  return new Request('https://app.test/api/auth/company-route', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `198.51.100.1, ${address}`,
    },
    body: JSON.stringify({ email }),
  });
}

function routeAnswer(signInHint: string | null) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ signInHint }),
  };
}

async function loadRoute() {
  return import('./route');
}

describe('3796-apps-sso-template:AC-1 company sign-in lookup BFF', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = {
      ...originalEnv,
      EAI_COMPANY_SIGN_IN_ENABLED: 'true',
      BASE_URL_PUBLIC_API: 'https://api.test/public',
    };
    mockGetAppToken.mockReset().mockResolvedValue('app-token');
    global.fetch = jest.fn().mockResolvedValue(routeAnswer('contoso.com'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it("asks PublicAPI with the app's own token, sending only the domain", async () => {
    const { POST } = await loadRoute();

    const response = await POST(request(' Nurse@Contoso.com '));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      signInHint: 'contoso.com',
    });
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toBe(
      'https://api.test/public/v4/platform/company-sign-in/route?domain=contoso.com',
    );
    expect(init.headers).toEqual({ Authorization: 'Bearer app-token' });
  });

  it('answers null for a domain no company owns', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(routeAnswer(null));
    const { POST } = await loadRoute();

    const response = await POST(request('someone@gmail.com'));

    await expect(response.json()).resolves.toEqual({ signInHint: null });
  });

  it('reuses a definite answer for 30 seconds', async () => {
    const { POST } = await loadRoute();

    await POST(request('a@contoso.com'));
    await POST(request('b@contoso.com'));

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('blocks the 21st distinct domain from one client address', async () => {
    const { POST } = await loadRoute();

    for (let index = 0; index < 20; index += 1) {
      const response = await POST(request(`a@domain${index}.com`));
      expect(response.status).toBe(200);
    }
    const blocked = await POST(request('a@domain20.com'));
    expect(blocked.status).toBe(429);
    await expect(blocked.json()).resolves.toEqual({
      error: 'COMPANY_SIGN_IN_RATE_LIMITED',
    });

    // A domain already looked up still answers, and another address is not affected.
    expect((await POST(request('b@domain3.com'))).status).toBe(200);
    expect((await POST(request('a@domain20.com', '203.0.113.8'))).status).toBe(
      200,
    );
  });

  it('counts IPv6 clients by their /64 and IPv4-mapped clients by their IPv4', async () => {
    const { clientAddressKey } = await import('@/lib/platform/company-sign-in');
    const key = (value: string) =>
      clientAddressKey(new Headers({ 'x-forwarded-for': value }));

    expect(key('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(key('2001:db8:1:2:bbbb::2')).toBe('2001:db8:1:2::/64');
    expect(key('::ffff:192.0.2.9')).toBe('192.0.2.9');
    expect(key('not-an-address')).toBeNull();
  });

  it('fails closed when PublicAPI cannot answer, and never caches that', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: 'COMPANY_SIGN_IN_RATE_LIMITED' }),
    });
    const { POST } = await loadRoute();

    const first = await POST(request('a@contoso.com'));
    expect(first.status).toBe(503);
    await expect(first.json()).resolves.toEqual({
      error: 'COMPANY_SIGN_IN_UNAVAILABLE',
    });

    mockGetAppToken.mockRejectedValue(new Error('App token is not configured'));
    expect((await POST(request('a@contoso.com'))).status).toBe(503);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('refuses a malformed hint from PublicAPI', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      routeAnswer('https://evil.example/path'),
    );
    const { POST } = await loadRoute();

    expect((await POST(request('a@contoso.com'))).status).toBe(503);
  });

  it('refuses an invalid email without calling PublicAPI', async () => {
    const { POST } = await loadRoute();

    for (const email of ['not-an-email', 'a@localhost', 42, '']) {
      expect((await POST(request(email))).status).toBe(422);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('does nothing when company sign-in is not switched on for this app', async () => {
    process.env.EAI_COMPANY_SIGN_IN_ENABLED = 'TRUE';
    const { POST } = await loadRoute();

    expect((await POST(request('a@contoso.com'))).status).toBe(404);
    expect(mockGetAppToken).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('never logs the email or domain', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('network down'));
    const { POST } = await loadRoute();

    await POST(request('secret.person@contoso.com'));

    const logged = JSON.stringify([
      (console.warn as jest.Mock).mock.calls,
      (console.error as jest.Mock).mock.calls,
    ]);
    expect(logged).not.toContain('contoso');
    expect(logged).not.toContain('secret.person');
  });
});
