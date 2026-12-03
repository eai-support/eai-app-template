/**
 * App-only token for the company sign-in lookup (Issues2025#3796). Server-only.
 *
 * Client credentials with the app's own Entra registration (`ENTRA_CLIENT_ID` and
 * `ENTRA_CLIENT_SECRET`) for `<PublicAPI app ID URI>/.default`, taken from the
 * API scope in `ENTRA_SCOPES`. Cached until a minute before it expires.
 *
 * SECURITY: only the pre-sign-in lookup uses it. Every data call stays
 * user-delegated through the BFF; the token never reaches the browser.
 */

const EARLY_REFRESH_MS = 60_000;
const TOKEN_TIMEOUT_MS = 5_000;

let cached: { token: string; expiresAt: number } | null = null;

/**
 * `<app ID URI>/.default` for the first `api://` scope in `scopes`, else `null`.
 * A delegated scope such as `api://<id>/access_as_user` cannot be used for
 * client credentials, so its scope name is replaced with `.default`.
 */
export function publicApiAppScope(scopes: string | undefined): string | null {
  const apiScope = scopes
    ?.split(/\s+/)
    .find((scope) => scope.startsWith('api://'));
  const cut = apiScope?.lastIndexOf('/') ?? -1;
  return apiScope && cut > 'api://'.length
    ? `${apiScope.slice(0, cut)}/.default`
    : null;
}

/** The app's own token for PublicAPI; throws when it is not configured or Entra refuses. */
export async function getPublicApiAppToken(
  now: () => number = Date.now,
): Promise<string> {
  if (cached && now() < cached.expiresAt) return cached.token;

  const {
    ENTRA_TENANT_ID: tenantId,
    ENTRA_TENANT_NAME: tenantName,
    ENTRA_CLIENT_ID: clientId,
    ENTRA_CLIENT_SECRET: clientSecret,
  } = process.env;
  const scope = publicApiAppScope(process.env.ENTRA_SCOPES);
  if (!tenantId || !tenantName || !clientId || !clientSecret || !scope) {
    throw new Error('App token is not configured');
  }

  // Same External ID token endpoint as the user sign-in in src/auth.ts.
  const tokenUrl = `https://${tenantName}.ciamlogin.com/${tenantId}/oauth2/v2.0/token`;
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope,
    }),
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`App token request failed (${response.status})`);
  }
  const body = (await response.json()) as {
    access_token?: unknown;
    expires_in?: unknown;
  };
  if (
    typeof body.access_token !== 'string' ||
    typeof body.expires_in !== 'number'
  ) {
    throw new Error('App token response was malformed');
  }
  cached = {
    token: body.access_token,
    expiresAt: now() + body.expires_in * 1000 - EARLY_REFRESH_MS,
  };
  return body.access_token;
}
