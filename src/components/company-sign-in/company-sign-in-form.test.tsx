import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockSignIn = jest.fn();
jest.mock('next-auth/react', () => ({
  signIn: (...args: unknown[]) => mockSignIn(...args),
}));

import { CompanySignInForm } from './company-sign-in-form';

function answer(status: number, body: unknown) {
  return { ok: status < 400, status, json: async () => body };
}

async function submit(email: string) {
  render(<CompanySignInForm />);
  await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('3796-apps-sso-template:AC-1 email-first sign-in form', () => {
  beforeEach(() => {
    mockSignIn.mockReset();
    global.fetch = jest.fn();
  });

  it('sends a company email to its own sign-in with domain_hint and login_hint', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      answer(200, { signInHint: 'contoso.com' }),
    );

    await submit(' Nurse@Contoso.com ');

    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith('microsoft-entra-id', undefined, {
        login_hint: 'nurse@contoso.com',
        domain_hint: 'contoso.com',
      }),
    );
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('/api/auth/company-route');
    expect(JSON.parse(init.body)).toEqual({ email: 'nurse@contoso.com' });
  });

  it('sends any other email to the ordinary sign-in with login_hint only', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      answer(200, { signInHint: null }),
    );

    await submit('someone@gmail.com');

    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith('microsoft-entra-id', undefined, {
        login_hint: 'someone@gmail.com',
      }),
    );
  });

  it('never sends an email to the ordinary sign-in when the lookup cannot answer', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      answer(503, { error: 'COMPANY_SIGN_IN_UNAVAILABLE' }),
    );

    await submit('nurse@contoso.com');

    expect(
      await screen.findByText(
        'Sign-in is unavailable right now. Please try again shortly.',
      ),
    ).toBeVisible();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('shows the limit message after too many lookups', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      answer(429, { error: 'COMPANY_SIGN_IN_RATE_LIMITED' }),
    );

    await submit('nurse@contoso.com');

    expect(
      await screen.findByText(
        'Too many attempts. Please wait a minute and try again.',
      ),
    ).toBeVisible();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('asks for a real email address without a lookup', async () => {
    await submit('not-an-email');

    expect(
      await screen.findByText(
        'Enter your email address, for example you@example.com.',
      ),
    ).toBeVisible();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
