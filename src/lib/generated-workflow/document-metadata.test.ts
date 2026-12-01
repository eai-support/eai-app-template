import { generatedWorkflowDocumentMetadata } from './document-metadata';

const binding = {
  schemaVersion: 'eai.generated_app_runtime_binding.v1' as const,
  workflowTemplate: {
    id: 'template-one',
    version: 3,
    digest: `sha256:${'a'.repeat(64)}` as `sha256:${string}`,
    title: 'Birthday bash',
  },
  respondentAccess: {
    mode: 'anonymous' as const,
    submissionObjectType: 'workflow-submission' as const,
    fileObjectType: 'submission-file' as const,
  },
};

describe('generated workflow document metadata', () => {
  it('uses the managed app name and tenant logo for browser chrome', () => {
    expect(
      generatedWorkflowDocumentMetadata({
        status: 'ready',
        runtime: {
          appKey: 'birthday-bash',
          tenantId: 'tenant-a',
          binding,
          snapshot: { steps: [] },
          branding: {
            displayName: 'Google',
            logoDataUrl: 'data:image/png;base64,cHVibGljLWxvZ28=',
          },
        },
      }),
    ).toStrictEqual({
      title: 'Google',
      description: 'Birthday bash workflow for Google',
      icons: { icon: 'data:image/png;base64,cHVibGljLWxvZ28=' },
    });
  });

  it('lets the unconfigured template use the default icon file', () => {
    expect(
      generatedWorkflowDocumentMetadata({ status: 'unconfigured' }),
    ).toStrictEqual({
      title: 'EAI App Template',
      description: 'Enterprise AI application template',
    });
  });

  it('uses the app name when tenant branding has no display name or logo', () => {
    expect(
      generatedWorkflowDocumentMetadata({
        status: 'ready',
        runtime: {
          appKey: 'birthday-bash',
          tenantId: 'tenant-a',
          binding,
          snapshot: { steps: [] },
        },
      }),
    ).toStrictEqual({
      title: 'Birthday bash',
      description: 'Birthday bash workflow',
    });
  });
});
