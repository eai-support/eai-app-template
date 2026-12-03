/**
 * Workspace choice for group mode (Issues2025#3796). 404 in fixed mode.
 *
 * GET: the workspace session resolve picks for this person and app, or the list
 * to choose from. POST `{ "tenantId" }`: store a choice, only after resolve
 * confirms it. The choice lives in an httpOnly cookie and is only a request:
 * every resolve re-checks it, and a refused one is dropped.
 */
import { getAccessToken } from '@enterpriseaigroup/core/server';

import {
  resolvePublicApiBaseUrl,
  RoutingResolutionError,
} from '@/lib/platform/session-resolve';
import {
  isGroupTenantMode,
  isWorkspaceId,
  readWorkspaceCookie,
  workspaceCookieHeader,
} from '@/lib/platform/tenant-mode';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Choice =
  | { status: 'resolved'; activeTenantId: string }
  | {
      status: 'selection_required';
      candidates: { id: string; displayName: string }[];
    }
  | { status: 'blocked'; message: string };

function reply(status: number, body: unknown, setCookie?: string): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (setCookie) headers.set('Set-Cookie', setCookie);
  return Response.json(body, { status, headers });
}

/** Resolve in group mode; `null` when PublicAPI gives no usable answer. */
async function resolveChoice(
  request: Request,
  accessToken: string,
  requestedTenantId: string | undefined,
): Promise<Choice | null> {
  try {
    const { routing } = await resolvePublicApiBaseUrl({
      accessToken,
      fallbackBaseUrl: process.env.BASE_URL_PUBLIC_API,
      product:
        process.env.EAI_PRODUCT_SLUG ||
        process.env.NEXT_PUBLIC_APP_NAME ||
        'eai-app-template',
      currentAppHost: new URL(request.url).host,
      mode: 'group',
      requestedTenantId,
    });
    return routing?.status === 'resolved' && routing.activeTenantId
      ? { status: 'resolved', activeTenantId: routing.activeTenantId }
      : null;
  } catch (error) {
    if (!(error instanceof RoutingResolutionError)) throw error;
    if (error.code) return { status: 'blocked', message: error.message };
    const body = error.responseBody;
    const candidates = (body?.candidateTenants ?? []).map(
      ({ id, displayName }) => ({ id, displayName }),
    );
    const choose =
      body?.status === 'selection_required' ||
      body?.reason === 'tenant_not_found';
    return choose && candidates.length > 0
      ? { status: 'selection_required', candidates }
      : null;
  }
}

export async function GET(request: Request): Promise<Response> {
  if (!isGroupTenantMode()) return reply(404, { error: 'NOT_FOUND' });
  const accessToken = await getAccessToken();
  if (!accessToken) return reply(401, { error: 'Authentication required' });

  const selected = readWorkspaceCookie(request.headers);
  const choice = await resolveChoice(request, accessToken, selected);
  if (selected && choice?.status === 'selection_required') {
    // The stored choice was refused: forget it and let PublicAPI decide afresh.
    const fresh = await resolveChoice(request, accessToken, undefined);
    return fresh
      ? reply(200, fresh, workspaceCookieHeader(null))
      : reply(
          502,
          { error: 'WORKSPACE_UNAVAILABLE' },
          workspaceCookieHeader(null),
        );
  }
  return choice
    ? reply(200, choice)
    : reply(502, { error: 'WORKSPACE_UNAVAILABLE' });
}

export async function POST(request: Request): Promise<Response> {
  if (!isGroupTenantMode()) return reply(404, { error: 'NOT_FOUND' });
  const body: unknown = await request.json().catch(() => null);
  const tenantId =
    typeof body === 'object' && body !== null
      ? (body as { tenantId?: unknown }).tenantId
      : undefined;
  if (!isWorkspaceId(tenantId)) {
    return reply(422, { error: 'WORKSPACE_ID_INVALID' });
  }
  const accessToken = await getAccessToken();
  if (!accessToken) return reply(401, { error: 'Authentication required' });

  const choice = await resolveChoice(request, accessToken, tenantId);
  if (choice?.status === 'resolved' && choice.activeTenantId === tenantId) {
    return reply(200, choice, workspaceCookieHeader(tenantId));
  }
  return choice
    ? reply(403, choice)
    : reply(502, { error: 'WORKSPACE_UNAVAILABLE' });
}
