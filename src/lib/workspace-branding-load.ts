/** Server-side workspace branding read for app chrome. Never returns the company profile. */

import { getPublicApiAppToken } from '@/lib/platform/app-token';
import {
  isGroupTenantMode,
  readWorkspaceCookie,
} from '@/lib/platform/tenant-mode';
import {
  brandingFromCompanyProfile,
  type TenantBranding,
} from '@/lib/tenant-branding';

const BRAND_COLOR_PATTERN = /^#[a-f0-9]{6}$/i;

function optionalBrandString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  return normalized && normalized.length <= maxLength ? normalized : undefined;
}

function brandColor(value: unknown): string | undefined {
  const normalized = optionalBrandString(value, 7);
  return normalized && BRAND_COLOR_PATTERN.test(normalized) ? normalized : undefined;
}

function tenantKeys(): string[] {
  const raw = process.env.TENANT_KEYS;
  if (!raw) return ['template'];
  return raw.split(',').map((key) => key.trim()).filter(Boolean);
}

/** Tenant whose branding this request should show. */
export function brandingTenantId(headers: Pick<Headers, 'get'>): string | undefined {
  if (isGroupTenantMode()) return readWorkspaceCookie(headers);
  for (const key of tenantKeys()) {
    const envKey = key.toUpperCase().replace(/-/g, '_');
    const tenantId = process.env[`TENANT_${envKey}_ID`]?.trim();
    if (tenantId) return tenantId;
  }
  return process.env.NEXT_PUBLIC_EAI_TENANT_ID?.trim() || process.env.EAI_TENANT_ID?.trim();
}

function brandingFromPublicApi(payload: unknown, logoPath: string): TenantBranding | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const record = payload as Record<string, unknown>;
  const branding: TenantBranding = {
    displayName: optionalBrandString(record.displayName, 100),
    primaryColor: brandColor(record.primaryColor),
    secondaryColor: brandColor(record.secondaryColor),
    accentColor: brandColor(record.accentColor),
    logoUrl: record.logoUrl ? logoPath : undefined,
  };
  return Object.values(branding).some(Boolean) ? branding : undefined;
}

/** Reads the narrow PublicAPI branding projection with the app identity. */
export async function loadWorkspaceBranding(
  headers: Pick<Headers, 'get'>,
  basePath = '',
): Promise<TenantBranding | undefined> {
  const tenantId = brandingTenantId(headers);
  const baseUrl = process.env.BASE_URL_PUBLIC_API?.trim();
  if (!tenantId || !baseUrl) return undefined;
  try {
    const token = await getPublicApiAppToken();
    const url = new URL(
      `v4/platform/runtime/tenants/${encodeURIComponent(tenantId)}/branding`,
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
    if (!response.ok) return undefined;
    return brandingFromPublicApi(
      await response.json(),
      `${basePath}/api/eai/branding/logo`,
    );
  } catch {
    return undefined;
  }
}

export { brandingFromCompanyProfile };
