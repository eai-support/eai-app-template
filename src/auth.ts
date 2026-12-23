import { Auth } from '@auth/core';
import NextAuth, { type DefaultSession, type NextAuthConfig } from 'next-auth';
import { NextRequest } from 'next/server';
import { resolveAuthOrigin, resolveUseSecureCookies } from '@/lib/auth-origin';
import MicrosoftEntraID from 'next-auth/providers/microsoft-entra-id';
import type { JWT } from 'next-auth/jwt';

// Extend the built-in session types...
declare module 'next-auth' {
  interface Session {
    accessToken?: string;
    error?: 'RefreshAccessTokenError';
    user: {
      id: string;
    } & DefaultSession['user'];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    accessToken?: string;
    refreshToken?: string;
    accessTokenExpires?: number;
    error?: 'RefreshAccessTokenError';
    name?: string;
    email?: string;
  }
}

// Use placeholder values during build if env vars are not set
// Sign-in requests are guarded in the auth route before redirecting to Entra.
const tenantId = process.env.ENTRA_TENANT_ID || 'placeholder';
const tenantName = process.env.ENTRA_TENANT_NAME || 'placeholder';

// Azure returns tenant ID in issuer, but we use tenant name for auth/token endpoints
const issuerBaseUrl = `https://${tenantId}.ciamlogin.com/${tenantId}`;
const authBaseUrl = `https://${tenantName}.ciamlogin.com/${tenantId}`;

const entraConfig = {
  clientId: process.env.ENTRA_CLIENT_ID || 'placeholder',
  clientSecret: process.env.ENTRA_CLIENT_SECRET || 'placeholder',
  issuer: `${issuerBaseUrl}/v2.0`,
  scope: process.env.ENTRA_SCOPES || 'openid profile email',
  sessionMaxAge: parseInt(process.env.AUTH_SESSION_MAX_AGE || '86400', 10),
  defaultTokenExpiry: parseInt(
    process.env.AUTH_DEFAULT_TOKEN_EXPIRY || '3600',
    10,
  ),
};

const tokenUrl = `${authBaseUrl}/oauth2/v2.0/token`;
const authUrl = `${authBaseUrl}/oauth2/v2.0/authorize`;

/**
 * Refresh the access token using the refresh token
 */
async function refreshAccessToken(token: JWT): Promise<JWT> {
  try {
    const response = await fetch(tokenUrl, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      body: new URLSearchParams({
        client_id: entraConfig.clientId,
        client_secret: entraConfig.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: token.refreshToken!,
      }),
    });

    const refreshedTokens = await response.json();

    if (!response.ok) {
      throw refreshedTokens;
    }

    return {
      ...token,
      accessToken: refreshedTokens.access_token,
      accessTokenExpires: Date.now() + refreshedTokens.expires_in * 1000,
      refreshToken: refreshedTokens.refresh_token ?? token.refreshToken, // Fall back to old refresh token
    };
  } catch (error) {
    console.error('Error refreshing access token:', error);
    return {
      ...token,
      error: 'RefreshAccessTokenError',
    };
  }
}

function normalizeBasePath(rawBasePath: string | undefined): string {
  const trimmed = (rawBasePath ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * Constrain Auth.js redirects (callbackUrl, sign-out redirectTo, pages.signIn)
 * to the validated request origin and prepend APP_BASE_PATH when mounted under
 * a subpath. Never returns an external, protocol-relative, or malformed target,
 * even when APP_BASE_PATH is empty.
 */
function resolveSafeRedirect(
  url: string,
  baseUrl: string,
  rawBasePath: string | undefined,
): string {
  const basePath = normalizeBasePath(rawBasePath);
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return basePath || '/';
  }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') {
    return basePath || '/';
  }

  const fallback = `${base.origin}${basePath}`;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return fallback;
  }

  let target: URL;
  if (trimmed.startsWith('/')) {
    // Reject protocol-relative (`//evil.example`) and backslash-prefixed (`/\evil.example`) paths.
    if (trimmed.startsWith('//') || /^\/+\\/.test(trimmed)) {
      return fallback;
    }
    try {
      target = new URL(trimmed, base.origin);
    } catch {
      return fallback;
    }
  } else {
    try {
      target = new URL(trimmed);
    } catch {
      return fallback;
    }
  }

  if (
    target.protocol !== base.protocol ||
    target.origin !== base.origin ||
    target.username ||
    target.password
  ) {
    return fallback;
  }

  if (!basePath) {
    return target.href;
  }

  if (target.pathname === basePath || target.pathname.startsWith(`${basePath}/`)) {
    return target.href;
  }

  const prefixedPath = `${basePath}${target.pathname === '/' ? '' : target.pathname}`;
  return `${base.origin}${prefixedPath}${target.search}${target.hash}`;
}

export const authConfig: NextAuthConfig = {
  // The effective origin is validated against an allow-list (see
  // src/lib/auth-origin.ts) before Auth.js sees the request.
  trustHost: true,
  // Explicit and AUTH_URL-derived so handlers and auth() agree on cookie names.
  useSecureCookies: resolveUseSecureCookies(process.env),
  providers: [
    MicrosoftEntraID({
      clientId: entraConfig.clientId,
      clientSecret: entraConfig.clientSecret,
      issuer: entraConfig.issuer,
      token: tokenUrl,
      authorization: {
        url: authUrl,
        params: {
          scope: entraConfig.scope,
        },
      },
    }),
  ],
  callbacks: {
    async redirect({ url, baseUrl }) {
      return resolveSafeRedirect(url, baseUrl, process.env.APP_BASE_PATH);
    },
    async jwt({ token, account, user }) {
      // Initial sign in
      if (account && user) {
        const newToken = {
          ...token,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          accessTokenExpires: account.expires_at
            ? account.expires_at * 1000
            : Date.now() + entraConfig.defaultTokenExpiry * 1000,
          // Extract user profile claims from ID token
          name: user.name ?? undefined,
          email: user.email ?? undefined,
          // To (2 minutes for testing):
          // accessTokenExpires: Date.now() + 2 * 60 * 1000, // 2 minute - for testing refresh token
        };
        return newToken;
      }

      // Return previous token if the access token has not expired yet
      if (token.accessTokenExpires && Date.now() < token.accessTokenExpires) {
        return token;
      }

      // Access token has expired, try to refresh it
      if (token.refreshToken) {
        return refreshAccessToken(token);
      }

      return token;
    },
    async session({ session, token }) {
      session.user.id = token.sub!;

      // Expose name and email from JWT token (extracted from ID token during sign-in)
      if (token.name) session.user.name = token.name;
      if (token.email) session.user.email = token.email;

      // Only include error status if token refresh failed
      if (token.error) {
        session.error = token.error;
      }

      // Note: accessToken is NOT included here - it stays server-side only in the JWT cookie.
      // Server-side code uses getServerAccessToken() which decodes the JWT directly.

      return session;
    },
  },
  session: {
    strategy: 'jwt',
    maxAge: entraConfig.sessionMaxAge,
  },
  pages: {
    signIn: '/',
    error: '/auth/error',
  },
};

const nextAuth = NextAuth(authConfig);
export const { auth, signIn, signOut } = nextAuth;

/** Auth.js basePath: the AUTH_URL path when set (e.g. /my-app/api/auth), else /api/auth. */
function authBasePath(env: NodeJS.ProcessEnv): string {
  try {
    const { pathname } = new URL(env.AUTH_URL ?? env.NEXTAUTH_URL ?? '');
    if (pathname !== '/') return pathname.replace(/\/+$/, '');
  } catch {
    // fall through to the Auth.js default
  }
  return '/api/auth';
}

/** Point the request at the allow-listed public origin; never at a raw header value. */
function withPublicOrigin(req: NextRequest): NextRequest {
  const origin = new URL(resolveAuthOrigin(req.headers, process.env));
  const url = new URL(req.url);
  url.protocol = origin.protocol;
  url.hostname = origin.hostname;
  url.port = origin.port; // reset the internal listener port
  return new NextRequest(url, req);
}

/**
 * Route handlers. next-auth's own `handlers` force the static AUTH_URL origin
 * onto every request, which sends callbacks back to the default ACA URL on a
 * custom domain, so we call Auth.js directly with the validated origin. Cookies
 * keep Auth.js defaults (no Domain attribute), so sessions stay host-only.
 */
async function handle(req: NextRequest): Promise<Response> {
  return Auth(withPublicOrigin(req), {
    ...authConfig,
    basePath: authBasePath(process.env),
    secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  });
}

export const handlers = { GET: handle, POST: handle };
