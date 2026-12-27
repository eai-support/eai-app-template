import 'reflect-metadata';
import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import { headers } from 'next/headers';
import Script from 'next/script';

import './globals.css';
import { Providers } from './providers';
import { tenantConfigs } from '@/eai.config';
import { generatedWorkflowDocumentMetadata } from '@/lib/generated-workflow/document-metadata';
import { getGeneratedWorkflowRuntime } from '@/lib/generated-workflow/runtime';
import { isGroupTenantMode } from '@/lib/platform/tenant-mode';
import { readableForeground } from '@/lib/tenant-branding';
import { loadWorkspaceBranding } from '@/lib/workspace-branding-load';

// Fonts
const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

function brandingStyle(branding: Awaited<ReturnType<typeof loadWorkspaceBranding>>): string | undefined {
  if (!branding?.primaryColor && !branding?.secondaryColor && !branding?.accentColor) {
    return undefined;
  }
  const rules: string[] = [];
  if (branding.primaryColor) {
    const foreground = readableForeground(branding.primaryColor);
    rules.push(`--primary:${branding.primaryColor}`);
    rules.push(`--primary-foreground:${foreground}`);
    rules.push(`--ring:${branding.primaryColor}`);
    rules.push(`--sidebar-primary:${branding.primaryColor}`);
    rules.push(`--sidebar-primary-foreground:${foreground}`);
  }
  if (branding.secondaryColor) rules.push(`--brand-secondary:${branding.secondaryColor}`);
  if (branding.accentColor) rules.push(`--brand-accent:${branding.accentColor}`);
  return `:root{${rules.join(';')}}`;
}

/** Bind document title and icon to live workspace branding, then generated-workflow branding. */
export async function generateMetadata(): Promise<Metadata> {
  const generated = generatedWorkflowDocumentMetadata(getGeneratedWorkflowRuntime());
  const branding = await loadWorkspaceBranding(await headers());
  if (!branding) return generated;
  return {
    ...generated,
    title: branding.displayName ?? generated.title,
    ...(branding.logoUrl ? { icons: { icon: branding.logoUrl } } : {}),
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const allHeaders = await headers();
  const nonce = allHeaders.get('x-nonce') ?? '';
  const branding = await loadWorkspaceBranding(allHeaders);
  const theme = brandingStyle(branding);

  return (
    <html lang='en' suppressHydrationWarning>
      <head>
        {theme ? <style nonce={nonce}>{theme}</style> : null}
        {branding?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <link rel='icon' href={branding.logoUrl} />
        ) : null}
        <Script id='init' nonce={nonce} strategy='afterInteractive'>
          {`console.log("Nonce is attached securely!")`}
        </Script>
      </head>
      <body className={`${geistSans.variable} antialiased`}>
        <Providers tenants={tenantConfigs} groupMode={isGroupTenantMode()}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
