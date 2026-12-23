/** @jest-environment node */
import { NextRequest } from 'next/server';

jest.mock('@auth/core', () => ({
  ...jest.requireActual('@auth/core'),
  Auth: jest.fn(async () => new Response('ok')),
}));

import { Auth } from '@auth/core';
import { authConfig, handlers } from '@/auth';

const originalEnv = process.env;
beforeEach(() => {
  process.env = {
    ...originalEnv,
    AUTH_URL: 'https://app-abc.example.azurecontainerapps.io/api/auth',
    AUTH_SECRET: 'test-secret',
    APP_CUSTOM_DOMAINS: 'www.customer.com',
  };
});
afterEach(() => {
  process.env = originalEnv;
  jest.clearAllMocks();
});

function lastRequest(): Request {
  return (Auth as jest.Mock).mock.calls[0][0];
}

describe('Auth.js handlers', () => {
  it('trusts the host but hands Auth.js the validated custom-domain origin', async () => {
    await handlers.GET(
      new NextRequest('https://internal:3000/api/auth/signin/microsoft-entra-id', {
        headers: { 'x-forwarded-host': 'www.customer.com' },
      }),
    );
    expect(authConfig.trustHost).toBe(true);
    expect(lastRequest().url).toBe('https://www.customer.com/api/auth/signin/microsoft-entra-id');
    expect((Auth as jest.Mock).mock.calls[0][1]).toMatchObject({
      basePath: '/api/auth',
      secret: 'test-secret',
    });
  });

  it('uses the custom domain when the ingress reports the default host', async () => {
    await handlers.POST(
      new NextRequest('https://internal:3000/api/auth/signin/microsoft-entra-id', {
        method: 'POST',
        headers: {
          'x-forwarded-host': 'app-abc.example.azurecontainerapps.io',
          'x-eai-custom-host': 'www.customer.com',
        },
      }),
    );
    expect(lastRequest().url).toBe('https://www.customer.com/api/auth/signin/microsoft-entra-id');
  });

  it('sends a spoofed host to the default AUTH_URL origin', async () => {
    await handlers.POST(
      new NextRequest('https://internal:3000/api/auth/callback/microsoft-entra-id', {
        method: 'POST',
        headers: { 'x-forwarded-host': 'evil.example', host: 'evil.example' },
      }),
    );
    expect(lastRequest().url).toBe(
      'https://app-abc.example.azurecontainerapps.io/api/auth/callback/microsoft-entra-id',
    );
  });

  it('keeps session cookies host-only', () => {
    const cookies = Object.values(authConfig.cookies ?? {});
    expect(cookies.every((cookie) => !cookie?.options?.domain)).toBe(true);
  });

  it('neutralizes an external callbackUrl through Auth.js even when APP_BASE_PATH is empty', async () => {
    jest.resetModules();
    process.env = {
      ...originalEnv,
      AUTH_URL: 'https://app-abc.example.azurecontainerapps.io/api/auth',
      AUTH_SECRET: 'test-secret',
      APP_CUSTOM_DOMAINS: 'www.customer.com',
    };
    delete process.env.APP_BASE_PATH;
    const { Auth: actualAuth } = jest.requireActual('@auth/core') as typeof import('@auth/core');
    const { authConfig: freshConfig } = await import('@/auth');
    const csrfResponse = await actualAuth(
      new Request(
        'https://www.customer.com/api/auth/csrf?callbackUrl=' +
          encodeURIComponent('https://evil.example/phish'),
      ),
      {
        ...freshConfig,
        basePath: '/api/auth',
        secret: 'test-secret',
      },
    );
    const cookies = csrfResponse.headers.getSetCookie();
    const callbackCookie = cookies.find((cookie) => cookie.startsWith('__Secure-authjs.callback-url='));
    expect(callbackCookie).toBeDefined();
    expect(decodeURIComponent(callbackCookie!)).toContain('=https://www.customer.com;');
    expect(decodeURIComponent(callbackCookie!)).not.toContain('evil.example');

    const { csrfToken } = (await csrfResponse.json()) as { csrfToken: string };
    const cookieHeader = cookies.map((cookie) => cookie.split(';')[0]).join('; ');
    const signOutResponse = await actualAuth(
      new Request('https://www.customer.com/api/auth/signout', {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          cookie: cookieHeader,
        },
        body: new URLSearchParams({
          csrfToken,
          callbackUrl: 'https://evil.example/phish',
        }),
      }),
      {
        ...freshConfig,
        basePath: '/api/auth',
        secret: 'test-secret',
      },
    );
    expect(signOutResponse.status).toBe(302);
    expect(signOutResponse.headers.get('location')).toBe('https://www.customer.com');
  });
});

describe('cookie names written by handlers equal those auth() reads', () => {
  /**
   * The handler rewrites the request to the (possibly custom, https) host; auth()
   * and getSession build their request URL from AUTH_URL. Both feed the same
   * authConfig to @auth/core, so the cookie names must match across both URLs.
   */
  const csrfCookieNames = async (env: Record<string, string>, host: string) => {
    jest.resetModules();
    process.env = { ...originalEnv, AUTH_SECRET: 'test-secret' };
    delete process.env.APP_CUSTOM_DOMAINS;
    Object.assign(process.env, env);
    const { Auth: actualAuth } = jest.requireActual('@auth/core') as typeof import('@auth/core');
    const { authConfig: config } = await import('@/auth');
    const names = async (origin: string) => {
      const response = await actualAuth(new Request(`${origin}/api/auth/csrf`), {
        ...config,
        basePath: '/api/auth',
        secret: 'test-secret',
      });
      return response.headers.getSetCookie().map((cookie) => cookie.split('=')[0]);
    };
    const authUrl = new URL(env.AUTH_URL);
    const { resolveAuthOrigin } = await import('@/lib/auth-origin');
    const handlerOrigin = resolveAuthOrigin(new Headers({ 'x-forwarded-host': host }), process.env);
    return { handler: await names(handlerOrigin), session: await names(authUrl.origin) };
  };

  it('https AUTH_URL + custom host: secure names on both sides', async () => {
    const { handler, session } = await csrfCookieNames(
      {
        AUTH_URL: 'https://app-abc.example.azurecontainerapps.io/api/auth',
        APP_CUSTOM_DOMAINS: 'www.customer.com',
      },
      'www.customer.com',
    );
    expect(handler).toEqual(['__Host-authjs.csrf-token', '__Secure-authjs.callback-url']);
    expect(session).toEqual(handler);
  });

  it('http localhost AUTH_URL without custom domains: plain names on both sides', async () => {
    const { handler, session } = await csrfCookieNames(
      { AUTH_URL: 'http://localhost:3000/api/auth' },
      'localhost:3000',
    );
    expect(handler).toEqual(['authjs.csrf-token', 'authjs.callback-url']);
    expect(session).toEqual(handler);
  });

  it('rejects http AUTH_URL combined with custom domains at config time', async () => {
    jest.resetModules();
    process.env = {
      ...originalEnv,
      AUTH_URL: 'http://localhost:3000/api/auth',
      APP_CUSTOM_DOMAINS: 'www.customer.com',
    };
    await expect(import('@/auth')).rejects.toThrow(/APP_CUSTOM_DOMAINS/);
  });
});
