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
});
