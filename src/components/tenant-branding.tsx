'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';

import { useActiveWorkspaceId } from '@/components/workspace/workspace-gate';
import {
  applyTenantBranding,
  brandingFromCompanyProfile,
  companyProfileUrl,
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

/** After sign-in, apply the workspace company-profile colours to the theme. */
export function TenantBranding() {
  const { status } = useSession();
  const activeWorkspaceId = useActiveWorkspaceId();

  useEffect(() => {
    if (status !== 'authenticated') {
      applyTenantBranding(undefined);
      return;
    }

    const controller = new AbortController();

    async function load() {
      try {
        const configResponse = await fetch(`${BASE_PATH}/api/eai/config`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!configResponse.ok) return;
        const tenantId =
          activeWorkspaceId ?? firstTenantId(await configResponse.json());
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
        applyTenantBranding(branding);
        if (branding?.displayName) {
          document.title = branding.displayName;
        }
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
