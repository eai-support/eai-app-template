'use client';

import { useEffect, useState } from 'react';

const BASE_PATH = (process.env.NEXT_PUBLIC_APP_BASE_PATH ?? '').replace(
  /\/+$/,
  '',
);

/** Shows the workspace logo on every screen once branding is available. */
export function WorkspaceLogo() {
  const [logoUrl, setLogoUrl] = useState<string>();
  const [name, setName] = useState('Workspace');

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${BASE_PATH}/api/eai/config`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : undefined))
      .then((config: { branding?: { logoUrl?: string; displayName?: string } } | undefined) => {
        if (config?.branding?.logoUrl) setLogoUrl(config.branding.logoUrl);
        if (config?.branding?.displayName) setName(config.branding.displayName);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!logoUrl) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt={`${name} logo`}
      className='pointer-events-none fixed left-4 top-4 z-50 h-9 w-9 object-contain'
    />
  );
}
