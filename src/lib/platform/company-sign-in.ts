/**
 * Email-first company sign-in lookup for the app's BFF (Issues2025#3796). Server-only.
 *
 * The BFF asks PublicAPI, with the app's own app-only token, whether a company
 * that uses company sign-in owns an email's domain. Only the domain is sent.
 * The answer only chooses which sign-in page appears; access is still decided
 * after sign-in from the account's memberships.
 *
 * Same limits as the Admin Portal's login page: one client address may look up
 * 20 distinct domains a minute, so the answers cannot list company domains, and
 * definite answers are reused for 30 seconds. The address comes only from what
 * the hosting ingress appends (see `clientAddressKey`). Fails closed: when PublicAPI
 * cannot answer, the caller must not send the email to the ordinary sign-in.
 * Neither the email nor the domain is ever logged.
 */
import { isIP } from 'node:net';

import { getPublicApiAppToken } from '@/lib/platform/app-token';

const DISTINCT_DOMAINS_PER_WINDOW = 20;
const WINDOW_MS = 60_000;
const ANSWER_TTL_MS = 30_000;
/** Bound on tracked client addresses and on cached answers (oldest dropped first). */
const MAX_ENTRIES = 5_000;
const LOOKUP_TIMEOUT_MS = 5_000;
const MAX_EMAIL_LENGTH = 254;
// Lower-case DNS name with at least two labels; no ports, paths or wildcards.
const DOMAIN =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Only the exact value `true` switches email-first company sign-in on. */
export function companySignInEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return env.EAI_COMPANY_SIGN_IN_ENABLED === 'true';
}

/** Trim and lower-case a typed email; `null` when it is not one address. */
export function normaliseWorkEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const email = input.trim().toLowerCase();
  if (email.length === 0 || email.length > MAX_EMAIL_LENGTH) return null;
  const match = /^[^\s@]+@([^\s@]+)$/.exec(email);
  return match && DOMAIN.test(match[1]) ? email : null;
}

/** Shared bucket for requests without an address the ingress vouches for. */
const UNTRUSTED_ADDRESS = 'untrusted';
const MAX_TRUSTED_PROXIES = 10;

/**
 * What to count a client by. Only the `x-forwarded-for` entry a trusted proxy
 * appended is used: the right-most one by default (Azure Container Apps ingress),
 * or `EAI_TRUSTED_PROXY_COUNT` hops from the right when more trusted proxies sit
 * in front (2 only when traffic reaches the app from Front Door alone).
 * Everything left of it, and headers such as `x-azure-socketip` or `x-real-ip`,
 * can be set by the caller on a public ingress, so they are never used. Without a trustworthy address the request
 * counts in one shared bucket. IPv6 counts by its /64, so one device cannot
 * rotate addresses to dodge the limit; an IPv4-mapped address counts as its IPv4.
 */
export function clientAddressKey(
  headers: Headers,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const configured = Number(env.EAI_TRUSTED_PROXY_COUNT ?? '1');
  const hops =
    Number.isInteger(configured) &&
    configured >= 1 &&
    configured <= MAX_TRUSTED_PROXIES
      ? configured
      : 1;
  const ip = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .at(-hops)
    ?.trim();
  if (!ip || !isIP(ip)) return UNTRUSTED_ADDRESS;
  if (isIP(ip) !== 6) return ip;

  // The URL parser gives the canonical form (lower case, IPv4 tail as hex groups).
  const canonical = new URL(`http://[${ip.split('%')[0]}]`).hostname.slice(
    1,
    -1,
  );
  const [head, tail] = canonical.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  if (
    groups.slice(0, 5).every((group) => group === '0') &&
    groups[5] === 'ffff'
  ) {
    const high = parseInt(groups[6], 16);
    const low = parseInt(groups[7], 16);
    return [high >> 8, high & 255, low >> 8, low & 255].join('.');
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/** Client address to the domains it looked up, each with when it was first seen. */
const lookups = new Map<string, Map<string, number>>();

/** Whether `address` may look up `domain` now; records it when allowed. */
export function lookupAllowed(
  address: string,
  domain: string,
  now: number = Date.now(),
): boolean {
  let domains = lookups.get(address);
  if (!domains) {
    if (lookups.size >= MAX_ENTRIES)
      lookups.delete(lookups.keys().next().value!);
    domains = new Map();
    lookups.set(address, domains);
  }
  for (const [seen, firstSeen] of domains) {
    if (now - firstSeen >= WINDOW_MS) domains.delete(seen);
  }
  if (domains.has(domain)) return true;
  if (domains.size >= DISTINCT_DOMAINS_PER_WINDOW) return false;
  domains.set(domain, now);
  return true;
}

const answers = new Map<string, { hint: string | null; expiresAt: number }>();

function remember(domain: string, hint: string | null, now: number): void {
  answers.delete(domain);
  if (answers.size >= MAX_ENTRIES) answers.delete(answers.keys().next().value!);
  answers.set(domain, { hint, expiresAt: now + ANSWER_TTL_MS });
}

function unavailable(failure: string): 'unavailable' {
  console.warn(`[company-sign-in] route lookup gave no answer (${failure}).`);
  return 'unavailable';
}

/**
 * The `domain_hint` of the company that owns `domain` when its company sign-in
 * is on, `null` when no such company owns it, or `'unavailable'` when PublicAPI
 * cannot say. `'unavailable'` must never be treated as `null`.
 */
export async function lookupCompanySignIn(
  domain: string,
  now: number = Date.now(),
): Promise<string | null | 'unavailable'> {
  const cachedAnswer = answers.get(domain);
  if (cachedAnswer && cachedAnswer.expiresAt > now) return cachedAnswer.hint;

  const baseUrl = process.env.BASE_URL_PUBLIC_API?.trim();
  if (!baseUrl) return unavailable('config');
  try {
    const token = await getPublicApiAppToken();
    const url = new URL(
      `v4/platform/company-sign-in/route?domain=${encodeURIComponent(domain)}`,
      baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`,
    );
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    if (!response.ok) return unavailable(`http-${response.status}`);
    const body = (await response.json()) as { signInHint?: unknown } | null;
    const hint = body?.signInHint;
    if (hint !== null && !(typeof hint === 'string' && DOMAIN.test(hint))) {
      return unavailable('body');
    }
    remember(domain, hint, now);
    return hint;
  } catch (error) {
    return unavailable(
      error instanceof Error && error.name === 'TimeoutError'
        ? 'timeout'
        : 'error',
    );
  }
}
