'use client';

import { useCallback, useMemo } from 'react';
import { EAIPlatformClient } from '@enterpriseaigroup/platform-sdk';
import { useActiveWorkspaceId } from '@/components/workspace/workspace-gate';
import type { ChatStreamOptions } from '@enterpriseaigroup/platform-sdk';

/**
 * Chat hook using Platform SDK.
 *
 * @param workflowId - Platform workflow ID
 * @param stage - Workflow stage (e.g., 'chat')
 * @param tenantId - Optional tenant ID override
 *
 * @example
 * ```tsx
 * const { stream, send } = useChat('my-workflow', 'chat');
 *
 * const readable = await stream({
 *   message: 'Hello',
 *   conversationId: crypto.randomUUID(),
 *   params: { context: 'permits' },
 * });
 * ```
 */
export function useChat(workflowId: string, stage: string, tenantId?: string) {
  // Group mode's resolved workspace wins over the deployment's own (vendor) workspace.
  const activeWorkspaceId = useActiveWorkspaceId();
  const resolvedTenantId =
    tenantId || activeWorkspaceId || process.env.NEXT_PUBLIC_EAI_TENANT_ID || '';
  const client = useMemo(
    () => new EAIPlatformClient({ tenantId: resolvedTenantId }),
    [resolvedTenantId],
  );

  const stream = useCallback(
    (options: Omit<ChatStreamOptions, 'workflowId' | 'stage'>) =>
      client.chat.stream({ ...options, workflowId, stage }),
    [client, workflowId, stage],
  );

  const send = useCallback(
    (options: Omit<ChatStreamOptions, 'workflowId' | 'stage'>) =>
      client.chat.send({ ...options, workflowId, stage }),
    [client, workflowId, stage],
  );

  return { stream, send };
}
