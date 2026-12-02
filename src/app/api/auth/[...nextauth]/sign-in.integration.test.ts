/** @jest-environment node */

import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { NextRequest } from 'next/server';

test('Auth.js signs in through the configured Entra provider and keeps provider tokens server-side', async () => {
  const origin = 'https://app.example.test';
  const basePath = '/fixture-app';
  const clientId = 'fixture-client';
  const tenantId = 'fixture-directory';
  const tenantEndpoint = 'https://fixture-tenant.ciamlogin.com/' + tenantId;
  const issuer = 'https://' + tenantId + '.ciamlogin.com/' + tenantId + '/v2.0';
  const authorizeUrl = tenantEndpoint + '/oauth2/v2.0/authorize';
  const tokenUrl = tenantEndpoint + '/oauth2/v2.0/token';
  const callbackUrl = origin + basePath + '/api/auth/callback/microsoft-entra-id';
  const profile = { sub: 'fixture-account', name: 'Fixture User', email: 'user@example.test' };
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyId = 'fixture-signing-key';
  const jwksUrl = issuer + '/keys';
  let authorization: URL;

  const previousEnv = process.env;
  process.env = {
    ...previousEnv,
    APP_BASE_PATH: basePath,
    AUTH_URL: origin + basePath + '/api/auth',
    AUTH_SECRET: 'fixture-secret-for-local-auth-integration-only',
    AUTH_TRUST_HOST: 'true',
    ENTRA_TENANT_ID: tenantId,
    ENTRA_TENANT_NAME: 'fixture-tenant',
    ENTRA_CLIENT_ID: clientId,
    ENTRA_CLIENT_SECRET: 'fixture-client-secret',
    ENTRA_SCOPES: 'openid profile email offline_access',
  };
  // Only outbound provider HTTP is stubbed. Both the route and Auth.js handle
  // the requests, cookies, provider callback and session in this test.
  const provider = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.href === issuer + '/.well-known/openid-configuration') {
      return Response.json({
        issuer, authorization_endpoint: authorizeUrl, token_endpoint: tokenUrl, jwks_uri: jwksUrl,
      });
    }
    if (url.href === jwksUrl) {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: keyId }] });
    }
    if (url.href === tokenUrl) {
      const form = new URLSearchParams(String(init?.body));
      expect(form.get('code')).toBe('fixture-code');
      expect(form.get('redirect_uri')).toBe(callbackUrl);
      const verifier = form.get('code_verifier') ?? '';
      expect(createHash('sha256').update(verifier).digest('base64url'))
        .toBe(authorization.searchParams.get('code_challenge'));

      const now = Math.floor(Date.now() / 1000);
      const idTokenBody = [
        { alg: 'RS256', kid: keyId },
        {
          ...profile, iss: issuer, aud: clientId, iat: now, exp: now + 300, tid: tenantId,
          nonce: authorization.searchParams.get('nonce') ?? undefined,
        },
      ].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
      const signature = sign('sha256', Buffer.from(idTokenBody), privateKey).toString('base64url');

      return Response.json({
        token_type: 'Bearer',
        expires_in: 3600,
        access_token: 'fixture-access-token',
        refresh_token: 'fixture-refresh-token',
        id_token: idTokenBody + '.' + signature,
      });
    }
    if (url.hostname === 'graph.microsoft.com' && url.pathname === '/v1.0/me/photos/48x48/$value') {
      return new Response(null, { status: 404 });
    }
    throw new Error('Unexpected Entra fixture request: ' + url.href);
  });

  try {
    const { GET, POST } = await import('./route');
    const cookies = new Map<string, string>();
    async function request(action: string, body?: URLSearchParams) {
      // Next hands the route a path with the app base path removed.
      const input = new NextRequest(origin + '/api/auth/' + action, {
        method: body ? 'POST' : 'GET',
        headers: { cookie: Array.from(cookies.values()).join('; ') },
        body,
      });
      const response = await (body ? POST(input) : GET(input));
      for (const header of response.headers.getSetCookie()) {
        const [pair] = header.split(';', 1);
        const name = pair.slice(0, pair.indexOf('='));
        if (/;\s*Max-Age=0(?:;|$)/i.test(header)) cookies.delete(name);
        else cookies.set(name, pair);
      }
      return response;
    }

    const csrf = await request('csrf');
    expect(csrf.status).toBe(200);
    const { csrfToken } = await csrf.json();
    const signIn = await request('signin/microsoft-entra-id', new URLSearchParams({
      csrfToken,
      callbackUrl: origin + basePath + '/',
    }));
    expect(signIn.status).toBe(302);
    authorization = new URL(signIn.headers.get('location') ?? '');
    expect(authorization.origin + authorization.pathname).toBe(authorizeUrl);
    expect(authorization.searchParams.get('redirect_uri')).toBe(callbackUrl);
    expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');

    const callbackParams = new URLSearchParams({ code: 'fixture-code' });
    const state = authorization.searchParams.get('state');
    if (state) callbackParams.set('state', state);
    const callback = await request('callback/microsoft-entra-id?' + callbackParams);
    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toBe(origin + basePath + '/');
    expect(callback.headers.getSetCookie()).toEqual(expect.arrayContaining([
      expect.stringMatching(/authjs\.session-token=[^;]/),
    ]));

    const sessionResponse = await request('session');
    expect(sessionResponse.status).toBe(200);
    const session = await sessionResponse.json();
    expect(session.user).toMatchObject({
      id: expect.any(String), name: profile.name, email: profile.email,
    });
    expect(session).not.toHaveProperty('accessToken');
    expect(session).not.toHaveProperty('refreshToken');
  } finally {
    provider.mockRestore();
    process.env = previousEnv;
  }
});
