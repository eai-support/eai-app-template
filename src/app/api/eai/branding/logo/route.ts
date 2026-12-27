/** Streams the workspace logo. The storage address stays on the server. */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { getPublicApiAppToken } from '@/lib/platform/app-token';
import { brandingTenantId } from '@/lib/workspace-branding-load';

export async function GET(request: Request) {
  const tenantId = brandingTenantId(request.headers);
  const baseUrl = process.env.BASE_URL_PUBLIC_API?.trim();
  if (!tenantId || !baseUrl) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const token = await getPublicApiAppToken();
    const url = new URL(
      `v4/platform/runtime/tenants/${encodeURIComponent(tenantId)}/branding/logo`,
      baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`,
    );
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        tenant: tenantId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
    if (contentType.includes('svg') || contentType.includes('html')) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    return new Response(response.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
}
