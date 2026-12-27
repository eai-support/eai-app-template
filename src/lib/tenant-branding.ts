/** Tenant branding read from the workspace company profile after sign-in. */

export interface TenantBranding {
  displayName?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  logoUrl?: string;
}

const BRAND_COLOR_PATTERN = /^#[a-f0-9]{6}$/i;

function optionalBrandString(
  value: unknown,
  maxLength: number,
): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  return normalized && normalized.length <= maxLength ? normalized : undefined;
}

function brandColor(value: unknown): string | undefined {
  const normalized = optionalBrandString(value, 7);
  return normalized && BRAND_COLOR_PATTERN.test(normalized)
    ? normalized
    : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** Company-profile list URL used by Workspace Overview. */
export function companyProfileUrl(tenantId: string, basePath = ''): string {
  const where = encodeURIComponent(JSON.stringify({ configKey: 'company-profile' }));
  return `${basePath}/api/eai/v4/data/resources/${encodeURIComponent(
    tenantId,
  )}/tenant-common-config?limit=1&where=${where}&includeTotal=false`;
}

/** Logo preview URL for the company-profile file field. */
export function companyProfileLogoUrl(
  tenantId: string,
  resourceId: string,
  basePath = '',
  cacheKey?: string,
): string {
  const query = new URLSearchParams({ redirect: '1' });
  if (cacheKey) query.set('v', cacheKey);
  return `${basePath}/api/eai/v4/data/resources/${encodeURIComponent(
    tenantId,
  )}/tenant-common-config/${encodeURIComponent(
    resourceId,
  )}/files/brandingLogo/sas?${query.toString()}`;
}

function firstDoc(payload: unknown): Record<string, unknown> | undefined {
  const root = asRecord(payload);
  if (!root) return undefined;
  const docs = Array.isArray(root.docs)
    ? root.docs
    : Array.isArray(root.items)
      ? root.items
      : undefined;
  const first = docs?.[0];
  return asRecord(first);
}

/** Pulls safe brand fields from a company-profile list payload. */
export function brandingFromCompanyProfile(
  payload: unknown,
  tenantId: string,
  basePath = '',
): TenantBranding | undefined {
  const envelope = firstDoc(payload);
  if (!envelope) return undefined;
  const data = asRecord(envelope.data) ?? envelope;
  const branding = asRecord(data.branding) ?? {};
  const resourceId =
    optionalBrandString(envelope.id, 80) ?? optionalBrandString(data.id, 80);
  const logoPresent = Boolean(data.brandingLogo || branding.logoUrl || branding.logo);
  const result: TenantBranding = {
    displayName:
      optionalBrandString(data.displayName, 100) ??
      optionalBrandString(data.name, 100),
    primaryColor: brandColor(branding.primaryColor),
    secondaryColor: brandColor(branding.secondaryColor),
    accentColor: brandColor(branding.accentColor),
    logoUrl:
      logoPresent && resourceId
        ? companyProfileLogoUrl(
            tenantId,
            resourceId,
            basePath,
            optionalBrandString(branding.logoUpdatedAt, 40),
          )
        : undefined,
  };
  return Object.values(result).some(Boolean) ? result : undefined;
}

function channel(hex: string, start: number): number {
  return Number.parseInt(hex.slice(start, start + 2), 16);
}

/** Picks black or white text for a hex background. */
export function readableForeground(hex: string): string {
  const value = hex.replace('#', '');
  const r = channel(value, 0);
  const g = channel(value, 2);
  const b = channel(value, 4);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.6 ? '#111111' : '#ffffff';
}

const APPLIED_VARS = [
  '--primary',
  '--primary-foreground',
  '--ring',
  '--sidebar-primary',
  '--sidebar-primary-foreground',
  '--brand-secondary',
  '--brand-accent',
] as const;

/** Writes tenant colours onto the document root. Leaves core --accent alone. */
export function applyTenantBranding(
  branding: TenantBranding | undefined,
  root: CSSStyleDeclaration | undefined = typeof document === 'undefined'
    ? undefined
    : document.documentElement.style,
): void {
  if (!root) return;
  for (const name of APPLIED_VARS) root.removeProperty(name);
  if (!branding) return;
  if (branding.primaryColor) {
    const foreground = readableForeground(branding.primaryColor);
    root.setProperty('--primary', branding.primaryColor);
    root.setProperty('--primary-foreground', foreground);
    root.setProperty('--ring', branding.primaryColor);
    root.setProperty('--sidebar-primary', branding.primaryColor);
    root.setProperty('--sidebar-primary-foreground', foreground);
  }
  if (branding.secondaryColor) {
    root.setProperty('--brand-secondary', branding.secondaryColor);
  }
  if (branding.accentColor) {
    root.setProperty('--brand-accent', branding.accentColor);
  }
}
