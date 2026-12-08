import { getAccessToken } from '@enterpriseaigroup/core/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { HomeClient } from './home-client';
import {
  getRoutingRedirectUrl,
  resolvePublicApiBaseUrl,
  RoutingResolutionError,
} from '@/lib/platform/session-resolve';
import { getGeneratedWorkflowRuntime } from '@/lib/generated-workflow/runtime';
import { companySignInEnabled } from '@/lib/platform/company-sign-in';
import {
  isGroupTenantMode,
  readWorkspaceCookie,
} from '@/lib/platform/tenant-mode';

const SERVER_TENANT_ID =
  process.env.NEXT_PUBLIC_EAI_TENANT_ID ||
  process.env.EAI_TENANT_ID ||
  process.env.TENANT_DEFAULT_ID;
const PRODUCT_SLUG =
  process.env.EAI_PRODUCT_SLUG ||
  process.env.NEXT_PUBLIC_APP_NAME ||
  'eai-app-template';

/**
 * Redirect a signed-in person to their region's app host when needed. Returns
 * whether someone is signed in, and why they cannot continue when resolve says
 * so (Issues2025#3796): company sign-in required, or no workspace yet.
 */
async function redirectToResolvedAppHost(): Promise<{
  signedIn: boolean;
  notice?: string;
}> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    return { signedIn: false };
  }

  const allHeaders = await headers();
  const currentAppHost =
    allHeaders.get('x-forwarded-host') || allHeaders.get('host');

  try {
    const { routing } = await resolvePublicApiBaseUrl({
      accessToken,
      fallbackBaseUrl: process.env.BASE_URL_PUBLIC_API,
      product: PRODUCT_SLUG,
      currentAppHost,
      // Group mode never routes by the deployment's own (vendor) workspace.
      ...(isGroupTenantMode()
        ? {
            mode: 'group' as const,
            requestedTenantId: readWorkspaceCookie(allHeaders),
          }
        : { requestedTenantId: SERVER_TENANT_ID }),
    });

    const redirectUrl = getRoutingRedirectUrl(routing);
    if (redirectUrl) {
      redirect(redirectUrl);
    }
  } catch (error) {
    if (error instanceof RoutingResolutionError) {
      return {
        signedIn: true,
        notice: error.code ? error.message : undefined,
      };
    }
    throw error;
  }
  return { signedIn: true };
}

/** Renders immutable generated workflows while retaining the generic template fallback. */
export default async function Home() {
  const generatedWorkflow = getGeneratedWorkflowRuntime();
  if (generatedWorkflow.status === 'ready') {
    const { appKey, binding, branding, snapshot, assistantEnabled } =
      generatedWorkflow.runtime;
    return (
      <HomeClient
        generatedWorkflow={{
          appKey,
          binding,
          branding,
          snapshot,
          assistantEnabled,
        }}
      />
    );
  }
  const { signedIn, notice } = await redirectToResolvedAppHost();
  return (
    <HomeClient
      runtimeError={
        generatedWorkflow.status === 'invalid'
          ? 'WORKFLOW_SNAPSHOT_INVALID'
          : undefined
      }
      notice={notice}
      companySignIn={!signedIn && companySignInEnabled()}
    />
  );
}
