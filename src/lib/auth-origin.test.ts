import { customDomainHosts, resolveAuthOrigin, resolveUseSecureCookies } from './auth-origin';

const env = {
  AUTH_URL: 'https://app-abc.example.azurecontainerapps.io/my-app/api/auth',
  APP_CUSTOM_DOMAINS: 'www.customer.com, Portal.Customer.com',
};
const DEFAULT = 'https://app-abc.example.azurecontainerapps.io';
const headers = (values: Record<string, string>) => new Headers(values);

describe('resolveAuthOrigin', () => {
  it('uses an allow-listed custom domain from X-Forwarded-Host', () => {
    expect(resolveAuthOrigin(headers({ 'x-forwarded-host': 'www.customer.com' }), env)).toBe(
      'https://www.customer.com',
    );
  });

  it('uses the edge-set X-EAI-Custom-Host when X-Forwarded-Host is absent', () => {
    expect(resolveAuthOrigin(headers({ 'x-eai-custom-host': 'portal.customer.com' }), env)).toBe(
      'https://portal.customer.com',
    );
  });

  // Container Apps ingress replaces X-Forwarded-Host with the app's own host, so on a
  // custom domain the app sees both headers and only X-EAI-Custom-Host names the domain.
  it('prefers an allow-listed X-EAI-Custom-Host over the ingress-set X-Forwarded-Host', () => {
    const appHost = new URL(DEFAULT).host;
    const behindIngress = (customHost: string) =>
      resolveAuthOrigin(
        headers({ 'x-forwarded-host': appHost, 'x-eai-custom-host': customHost, host: appHost }),
        env,
      );
    expect(behindIngress('www.customer.com')).toBe('https://www.customer.com');
    expect(behindIngress('evil.example')).toBe(DEFAULT);
    expect(behindIngress('www.customer.com:8443')).toBe(DEFAULT);
    expect(behindIngress('')).toBe(DEFAULT);
  });

  it('keeps the default host origin, ignoring the AUTH_URL path', () => {
    const request = headers({ 'x-forwarded-host': 'app-abc.example.azurecontainerapps.io' });
    expect(resolveAuthOrigin(request, env)).toBe(DEFAULT);
    expect(resolveAuthOrigin(headers({}), env)).toBe(DEFAULT);
  });

  it.each([
    'evil.example',
    'www.customer.com.evil.example',
    'evil.example/www.customer.com',
    'user@www.customer.com',
    'www.customer.com:8443',
    '',
  ])('falls back to the default origin for spoofed host %j', (spoofed) => {
    expect(
      resolveAuthOrigin(headers({ 'x-forwarded-host': spoofed, host: 'evil.example' }), env),
    ).toBe(DEFAULT);
  });

  it('does not let an allowed Host header override a spoofed X-Forwarded-Host', () => {
    expect(
      resolveAuthOrigin(
        headers({ 'x-forwarded-host': 'evil.example', host: 'www.customer.com' }),
        env,
      ),
    ).toBe(DEFAULT);
  });

  it('accepts the default HTTPS port and rejects other ports', () => {
    expect(resolveAuthOrigin(headers({ 'x-forwarded-host': 'www.customer.com:443' }), env)).toBe(
      'https://www.customer.com',
    );
    expect(resolveAuthOrigin(headers({ 'x-forwarded-host': 'www.customer.com:8080' }), env)).toBe(
      DEFAULT,
    );
  });

  it('uses only the first value of a comma-separated X-Forwarded-Host', () => {
    expect(
      resolveAuthOrigin(headers({ 'x-forwarded-host': 'www.customer.com, evil.example' }), env),
    ).toBe('https://www.customer.com');
    expect(
      resolveAuthOrigin(headers({ 'x-forwarded-host': 'evil.example, www.customer.com' }), env),
    ).toBe(DEFAULT);
  });

  it('normalizes case, whitespace and a trailing dot', () => {
    expect(
      resolveAuthOrigin(headers({ 'x-forwarded-host': '  WWW.Customer.COM. ' }), env),
    ).toBe('https://www.customer.com');
  });

  it('allows no custom hosts when APP_CUSTOM_DOMAINS is unset', () => {
    expect(
      resolveAuthOrigin(headers({ 'x-forwarded-host': 'www.customer.com' }), {
        AUTH_URL: env.AUTH_URL,
      }),
    ).toBe(DEFAULT);
  });

  it('falls back to localhost without AUTH_URL, preserving local loopback ports only when unconfigured', () => {
    expect(resolveAuthOrigin(headers({ host: 'evil.example' }), {})).toBe('http://localhost:3000');
    expect(resolveAuthOrigin(headers({ host: 'localhost:3000' }), {})).toBe(
      'http://localhost:3000',
    );
    expect(resolveAuthOrigin(headers({ host: '127.0.0.1:3107' }), {})).toBe(
      'http://127.0.0.1:3107',
    );
    expect(resolveAuthOrigin(headers({ host: 'localhost:3107' }), {})).toBe(
      'http://localhost:3107',
    );
    expect(resolveAuthOrigin(headers({ 'x-forwarded-host': '127.0.0.1:3107' }), env)).toBe(DEFAULT);
  });
});

describe('customDomainHosts', () => {
  it('normalizes entries and drops invalid ones', () => {
    expect(customDomainHosts({ APP_CUSTOM_DOMAINS: 'A.com, ,b.com/x,https://c.com,d.com' })).toEqual([
      'a.com',
      'd.com',
    ]);
  });
});

describe('resolveUseSecureCookies', () => {
  it('is true for an https AUTH_URL, with or without custom domains', () => {
    expect(resolveUseSecureCookies(env)).toBe(true);
    expect(resolveUseSecureCookies({ AUTH_URL: DEFAULT })).toBe(true);
  });

  it('is false for http AUTH_URL or no AUTH_URL without custom domains', () => {
    expect(resolveUseSecureCookies({ AUTH_URL: 'http://localhost:3000/api/auth' })).toBe(false);
    expect(resolveUseSecureCookies({})).toBe(false);
  });

  it('fails fast when custom domains are set but AUTH_URL is not https', () => {
    expect(() =>
      resolveUseSecureCookies({
        AUTH_URL: 'http://localhost:3000',
        APP_CUSTOM_DOMAINS: 'www.customer.com',
      }),
    ).toThrow(/APP_CUSTOM_DOMAINS.*AUTH_URL.*https/);
  });
});
