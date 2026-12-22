import {
  requestClientFingerprint,
  requestClientIp,
  requestHasSameOrigin,
  validateSubmissionPatch,
} from './public-guards';

describe('generated workflow public request guards', () => {
  it('accepts bounded autosave and completion fields', () => {
    expect(
      validateSubmissionPatch({
        status: 'completed',
        currentStep: 2,
        formData: { contact: { name: 'Alex' } },
        userName: 'Alex',
        userEmail: 'alex@example.com',
      }),
    ).toEqual({
      ok: true,
      value: {
        status: 'completed',
        currentStep: 2,
        formData: { contact: { name: 'Alex' } },
        userName: 'Alex',
        userEmail: 'alex@example.com',
      },
    });
  });

  it('rejects invalid status, email, and oversized form data', () => {
    expect(validateSubmissionPatch({ status: 'approved' })).toMatchObject({
      ok: false,
    });
    expect(
      validateSubmissionPatch({ userEmail: 'not-an-email' }),
    ).toMatchObject({ ok: false });
    expect(
      validateSubmissionPatch({ formData: { value: 'x'.repeat(300_000) } }),
    ).toMatchObject({ ok: false });
  });

  it('accepts bounded assistant history and rejects malformed history', () => {
    const assistantMessages = [
      { role: 'user', content: 'What happens next?' },
      { role: 'assistant', content: 'Continue to the next step.' },
    ];
    expect(validateSubmissionPatch({ assistantMessages })).toEqual({
      ok: true,
      value: { assistantMessages },
    });
    expect(
      validateSubmissionPatch({
        assistantMessages: [{ role: 'system', content: 'unsafe' }],
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateSubmissionPatch({
        assistantMessages: [{ role: 'user', content: 'x'.repeat(2001) }],
      }),
    ).toMatchObject({ ok: false });
  });

  it('uses the proxy-appended address instead of a spoofed forwarded prefix', () => {
    const headers = new Headers({
      'x-forwarded-for': '198.51.100.88, 192.0.2.10',
    });

    expect(requestClientIp(headers)).toBe('192.0.2.10');
    expect(requestClientFingerprint(headers)).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  describe('same-origin check behind the Container Apps ingress', () => {
    const APP_HOST = 'app-abc.example.azurecontainerapps.io';
    const env = {
      AUTH_URL: `https://${APP_HOST}`,
      APP_CUSTOM_DOMAINS: 'www.customer.com',
    };
    // The ingress replaces X-Forwarded-Host with the app's own host.
    const allowed = (origin: string | null, customHost?: string) =>
      requestHasSameOrigin(
        {
          headers: new Headers({
            'x-forwarded-proto': 'https',
            'x-forwarded-host': APP_HOST,
            ...(origin ? { origin } : {}),
            ...(customHost ? { 'x-eai-custom-host': customHost } : {}),
          }),
          nextUrl: { origin: 'https://internal:3000' },
        },
        env,
      );

    it('accepts the default address and a verified custom domain', () => {
      expect(allowed(`https://${APP_HOST}`)).toBe(true);
      expect(allowed('https://www.customer.com', 'www.customer.com')).toBe(
        true,
      );
    });

    it.each([
      ['no browser origin', null, 'www.customer.com'],
      [
        'another site on the custom domain',
        'https://evil.example',
        'www.customer.com',
      ],
      ['an unlisted custom host', 'https://evil.example', 'evil.example'],
      ['a plain-http page', 'http://www.customer.com', 'www.customer.com'],
      [
        'a custom domain page calling the default address',
        'https://www.customer.com',
        undefined,
      ],
    ])('rejects %s', (_case, origin, customHost) => {
      expect(allowed(origin, customHost)).toBe(false);
    });
  });
});
