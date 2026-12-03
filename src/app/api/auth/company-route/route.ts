/**
 * Email-first company sign-in lookup (Issues2025#3796).
 *
 * POST `{ "email": "…" }` → `{ "signInHint": "<domain_hint>" | null }`. The email
 * stays in the body; only its domain goes to PublicAPI. 429 past the per-address
 * limit and 503 when PublicAPI cannot answer: the browser must then not fall back
 * to the ordinary sign-in. 404 unless `EAI_COMPANY_SIGN_IN_ENABLED=true`.
 */
import {
  clientAddressKey,
  companySignInEnabled,
  lookupAllowed,
  lookupCompanySignIn,
  normaliseWorkEmail,
} from '@/lib/platform/company-sign-in';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function reply(status: number, body: unknown): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!companySignInEnabled()) {
    return reply(404, { error: 'COMPANY_SIGN_IN_DISABLED' });
  }
  const body: unknown = await request.json().catch(() => null);
  const email = normaliseWorkEmail(
    typeof body === 'object' && body !== null
      ? (body as { email?: unknown }).email
      : undefined,
  );
  if (!email) return reply(422, { error: 'COMPANY_SIGN_IN_EMAIL_INVALID' });
  const domain = email.slice(email.lastIndexOf('@') + 1);

  const address = clientAddressKey(request.headers);
  if (!address) {
    // Hosted apps always have one; refusing here would stop every sign-in.
    console.error(
      JSON.stringify({ event: 'company_sign_in_lookup_no_client_address' }),
    );
  } else if (!lookupAllowed(address, domain)) {
    return reply(429, { error: 'COMPANY_SIGN_IN_RATE_LIMITED' });
  }

  const hint = await lookupCompanySignIn(domain);
  if (hint === 'unavailable') {
    return reply(503, { error: 'COMPANY_SIGN_IN_UNAVAILABLE' });
  }
  return reply(200, { signInHint: hint });
}
