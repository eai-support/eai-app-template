'use client';

import { useState, type FormEvent } from 'react';
import { signIn } from 'next-auth/react';

const BASE_PATH = (process.env.NEXT_PUBLIC_APP_BASE_PATH ?? '').replace(
  /\/+$/,
  '',
);
const INVALID_EMAIL = 'Enter your email address, for example you@example.com.';
// Neither message depends on the email, so neither reveals whether it is a company's.
const UNAVAILABLE =
  'Sign-in is unavailable right now. Please try again shortly.';
const TOO_MANY = 'Too many attempts. Please wait a minute and try again.';

/**
 * Email-first sign-in (Issues2025#3796): an email at a company that uses company
 * sign-in goes straight to that company's own sign-in through `domain_hint`; any
 * other email gets the ordinary sign-in page. Both prefill it with `login_hint`.
 * When the lookup cannot answer, nothing is sent to the ordinary page.
 */
export function CompanySignInForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed)) {
      setError(INVALID_EMAIL);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`${BASE_PATH}/api/auth/company-route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: typed }),
      });
      const body = (await response.json().catch(() => null)) as {
        signInHint?: unknown;
      } | null;
      if (!response.ok || !body || !('signInHint' in body)) {
        setError(
          response.status === 422
            ? INVALID_EMAIL
            : response.status === 429
              ? TOO_MANY
              : UNAVAILABLE,
        );
        return;
      }
      const hint = typeof body.signInHint === 'string' ? body.signInHint : null;
      await signIn('microsoft-entra-id', undefined, {
        login_hint: typed,
        ...(hint ? { domain_hint: hint } : {}),
      });
    } catch {
      setError(UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className='mx-auto flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm'
    >
      <h1 className='text-xl font-semibold text-slate-950'>Sign in</h1>
      <label htmlFor='company-sign-in-email' className='text-sm text-slate-700'>
        Email
      </label>
      <input
        id='company-sign-in-email'
        type='email'
        autoComplete='email'
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className='rounded-md border border-slate-300 px-3 py-2'
      />
      {error ? (
        <p role='alert' className='text-sm text-red-700'>
          {error}
        </p>
      ) : null}
      <button
        type='submit'
        disabled={busy}
        className='rounded-md bg-slate-900 px-4 py-2 text-white disabled:opacity-60'
      >
        Continue
      </button>
    </form>
  );
}
