'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';

import { useActiveWorkspaceId } from '@/components/workspace/workspace-gate';
import {
  applyTenantBranding,
  brandingFromCompanyProfile,
  companyProfileUrl,
  type TenantBranding as Branding,
} from '@/lib/tenant-branding';

const BASE_PATH = (process.env.NEXT_PUBLIC_APP_BASE_PATH ?? '').replace(
  /\/+$/,
  '',
);

function firstTenantId(config: unknown): string | undefined {
  if (!config || typeof config !== 'object') return undefined;
  const tenants = (config as { tenants?: Record<string, { tenantId?: string }> })
    .tenants;
  if (!tenants) return undefined;
  for (const tenant of Object.values(tenants)) {
    if (tenant?.tenantId) return tenant.tenantId;
  }
  return undefined;
}

function brandingFromConfig(config: unknown): Branding | undefined {
  if (!config || typeof config !== 'object') return undefined;
  const branding = (config as { branding?: Branding }).branding;
  return branding && typeof branding === 'object' ? branding : undefined;
}

function applyChrome(branding: Branding | undefined) {
  applyTenantBranding(branding);
  if (branding?.displayName) document.title = branding.displayName;
  if (branding?.logoUrl) {
    let icon = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      document.head.appendChild(icon);
    }
    icon.href = branding.logoUrl;
  }
}

/** Apply workspace branding at load, then refresh after sign-in or a workspace choice. */
export function TenantBranding() {
  const { status } = useSession();
  const activeWorkspaceId = useActiveWorkspaceId();

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const configResponse = await fetch(`${BASE_PATH}/api/eai/config`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!configResponse.ok) return;
        const config = await configResponse.json();
        const fromConfig = brandingFromConfig(config);
        if (fromConfig) applyChrome(fromConfig);

        if (status !== 'authenticated') return;

        const tenantId = activeWorkspaceId ?? firstTenantId(config);
        if (!tenantId) return;

        const profileResponse = await fetch(
          companyProfileUrl(tenantId, BASE_PATH),
          { cache: 'no-store', signal: controller.signal },
        );
        if (!profileResponse.ok) return;
        const branding = brandingFromCompanyProfile(
          await profileResponse.json(),
          tenantId,
          BASE_PATH,
        );
        applyChrome(branding ?? fromConfig);
      } catch (error) {
        if ((error as { name?: string }).name === 'AbortError') return;
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [activeWorkspaceId, status]);

  return null;
}
