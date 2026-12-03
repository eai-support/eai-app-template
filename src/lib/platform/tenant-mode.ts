/**
 * Group mode (Issues2025#3796): one app serves many customer workspaces.
 *
 * Only the exact value `EAI_TENANT_MODE=group` turns it on. Hosted apps always
 * receive `NEXT_PUBLIC_EAI_TENANT_ID` set to the vendor's own workspace, so in
 * group mode that variable must never route a call: the workspace comes from
 * session resolve, which re-checks the person's choice on every request.
 */

export const WORKSPACE_COOKIE = 'eai-workspace';
const WORKSPACE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function isGroupTenantMode(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return env.EAI_TENANT_MODE === 'group';
}

export function isWorkspaceId(value: unknown): value is string {
  return typeof value === 'string' && WORKSPACE_ID.test(value);
}

/** The person's chosen workspace from the cookie header; a request, never proof. */
export function readWorkspaceCookie(
  headers: Pick<Headers, 'get'>,
): string | undefined {
  for (const part of headers.get('cookie')?.split(';') ?? []) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === WORKSPACE_COOKIE) {
      const value = part.slice(separator + 1).trim();
      return isWorkspaceId(value) ? value : undefined;
    }
  }
  return undefined;
}

/** `Set-Cookie` that stores the choice (httpOnly), or clears it when `null`. */
export function workspaceCookieHeader(tenantId: string | null): string {
  const path = (process.env.APP_BASE_PATH ?? '').replace(/\/+$/, '') || '/';
  return `${WORKSPACE_COOKIE}=${tenantId ?? ''}; Path=${path}; HttpOnly; Secure; SameSite=Lax${
    tenantId ? '' : '; Max-Age=0'
  }`;
}
