/**
 * Per-request public origin for Auth.js callbacks, Entra logout and the
 * workflow-assistant same-origin guard.
 *
 * Azure Front Door sets X-EAI-Custom-Host to the edge-verified custom hostname
 * (TenantInfra custom-domain contract). It is read first because the Container
 * Apps ingress behind Front Door replaces X-Forwarded-Host with the app's own
 * host. Headers count only when the host is in the allow-list: the default app
 * host from AUTH_URL plus the verified hostnames in APP_CUSTOM_DOMAINS
 * (comma-separated). Anything else falls back to the default AUTH_URL origin,
 * so a forged host header can never steer a redirect elsewhere.
 */

const DEFAULT_ORIGIN = 'http://localhost:3000';
const HOST_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/;

export type HeaderReader = { get(name: string): string | null };
export type OriginEnv = Readonly<Record<string, string | undefined>>;

/** Lowercase, trim, drop a trailing dot and a default :443 port; undefined if not a plain host[:port]. */
function normalizeHost(raw: string | null | undefined): string | undefined {
  const value = (raw ?? '').trim().toLowerCase().replace(/\.(?=$|:)/, '');
  if (!value || !HOST_PATTERN.test(value)) return undefined;
  try {
    return new URL(`https://${value}`).host; // strips a default :443
  } catch {
    return undefined;
  }
}

/** Valid origin from AUTH_URL / NEXTAUTH_URL when configured (path dropped). */
function configuredAuthOrigin(env: OriginEnv): string | undefined {
  const raw = env.AUTH_URL ?? env.NEXTAUTH_URL;
  if (!raw) return undefined;
  try {
    return new URL(raw).origin;
  } catch {
    return undefined;
  }
}

/** True only for local loopback host[:port] values (localhost / 127.0.0.1). */
function isLoopbackHost(host: string): boolean {
  try {
    const { hostname } = new URL(`http://${host}`);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

/** Default origin from AUTH_URL / NEXTAUTH_URL (path dropped). */
export function defaultAuthOrigin(env: OriginEnv): string {
  return configuredAuthOrigin(env) ?? DEFAULT_ORIGIN;
}

/** Verified custom hostnames from APP_CUSTOM_DOMAINS; invalid entries are ignored. */
export function customDomainHosts(env: OriginEnv): string[] {
  return (env.APP_CUSTOM_DOMAINS ?? '')
    .split(',')
    .map((entry) => normalizeHost(entry))
    .filter((host): host is string => Boolean(host));
}

/** First (client-facing) value of a possibly comma-separated forwarded header. */
function firstValue(value: string | null): string | null {
  return value ? value.split(',')[0] : null;
}

/** Https origin of the custom domain Front Door names in X-EAI-Custom-Host, when allow-listed. */
export function edgeCustomOrigin(headers: HeaderReader, env: OriginEnv): string | undefined {
  const host = normalizeHost(firstValue(headers.get('x-eai-custom-host')));
  return host && customDomainHosts(env).includes(host) ? `https://${host}` : undefined;
}

/**
 * Resolve the origin to use for this request. Custom domains are https-only;
 * the default host keeps the AUTH_URL origin (scheme included). When no
 * AUTH_URL/NEXTAUTH_URL is configured (e.g. unconfigured local dev on a
 * non-3000 port), loopback hosts stay on their local http origin.
 */
export function resolveAuthOrigin(headers: HeaderReader, env: OriginEnv): string {
  const customOrigin = edgeCustomOrigin(headers, env);
  if (customOrigin) return customOrigin;

  const configured = configuredAuthOrigin(env);
  const defaultOrigin = configured ?? DEFAULT_ORIGIN;
  const requested = [headers.get('x-forwarded-host'), headers.get('host')]
    .map((value) => normalizeHost(firstValue(value)))
    .find((host): host is string => Boolean(host));
  if (!requested) return defaultOrigin;

  if (requested === new URL(defaultOrigin).host) return defaultOrigin;
  if (!configured && isLoopbackHost(requested)) return `http://${requested}`;
  if (customDomainHosts(env).includes(requested)) return `https://${requested}`;
  return defaultOrigin;
}

/**
 * Cookie security for every Auth.js entry point (handlers and auth()). Derived
 * only from the AUTH_URL scheme so both read the same cookie names, even when a
 * custom host is rewritten to https for the handler. Custom domains are
 * https-only, so an http AUTH_URL alongside APP_CUSTOM_DOMAINS fails fast.
 */
export function resolveUseSecureCookies(env: OriginEnv): boolean {
  const secure = new URL(defaultAuthOrigin(env)).protocol === 'https:';
  if (!secure && customDomainHosts(env).length > 0) {
    throw new Error(
      'APP_CUSTOM_DOMAINS is set but AUTH_URL is not https: custom domains require an https AUTH_URL so session cookie names match across Auth.js handlers and auth().',
    );
  }
  return secure;
}
