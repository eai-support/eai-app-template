import { customDomainHosts, resolveAuthOrigin } from './auth-origin';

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

  it('falls back to localhost without AUTH_URL', () => {
    expect(resolveAuthOrigin(headers({ host: 'evil.example' }), {})).toBe('http://localhost:3000');
    expect(resolveAuthOrigin(headers({ host: 'localhost:3000' }), {})).toBe(
      'http://localhost:3000',
    );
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
