import { render, screen } from '@testing-library/react';

import { HomeClient } from './home-client';

jest.mock('@enterpriseaigroup/demo', () => ({
  DemoPage: () => <div>Demo fallback</div>,
}));

jest.mock('@/components/company-sign-in/company-sign-in-form', () => ({
  CompanySignInForm: () => <form aria-label='Email-first sign-in' />,
}));

jest.mock('@/components/generated-workflow/workflow-form', () => ({
  GeneratedWorkflowForm: ({
    branding,
    assistantEnabled,
  }: {
    branding?: { displayName?: string };
    assistantEnabled?: boolean;
  }) => (
    <div data-assistant-enabled={assistantEnabled}>
      {branding?.displayName ?? 'Generated workflow form'}
    </div>
  ),
}));

describe('HomeClient generated workflow runtime', () => {
  it('exposes semantic workflow markers on the rendered root', () => {
    const { container } = render(
      <HomeClient
        generatedWorkflow={{
          appKey: 'rates-review',
          assistantEnabled: true,
          binding: {
            schemaVersion: 'eai.generated_app_runtime_binding.v1',
            workflowTemplate: {
              id: 'template-123',
              version: 2,
              digest: `sha256:${'a'.repeat(64)}`,
              title: 'Rates Review',
            },
            respondentAccess: {
              mode: 'anonymous',
              submissionObjectType: 'workflow-submission',
              fileObjectType: 'submission-file',
            },
          },
          branding: { displayName: 'Acme Council' },
          snapshot: { steps: [{ id: 'one', title: 'One', fields: [] }] },
        }}
      />,
    );

    const marker = container.querySelector('[data-eai-workflow-ready="true"]');
    expect(marker).toHaveAttribute(
      'data-eai-workflow-digest',
      `sha256:${'a'.repeat(64)}`,
    );
    expect(marker).toHaveAttribute('data-eai-workflow-title', 'Rates Review');
    expect(screen.getByText('Acme Council')).toBeVisible();
    expect(screen.getByText('Acme Council')).toHaveAttribute(
      'data-assistant-enabled',
      'true',
    );
  });

  it('keeps the general template demo when no generated runtime is exported', async () => {
    render(<HomeClient />);

    expect(await screen.findByText('Demo fallback')).toBeVisible();
  });

  it('3796-apps-sso-template:AC-1 shows the email-first sign-in instead of the demo when asked', () => {
    render(<HomeClient companySignIn />);

    expect(
      screen.getByRole('form', { name: 'Email-first sign-in' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Demo fallback')).toBeNull();
  });

  it('3796-apps-sso-template:AC-3 shows the notice with a way to sign out', () => {
    render(<HomeClient notice='Use your company sign-in.' />);

    expect(screen.getByText('Use your company sign-in.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Sign out' })).toHaveAttribute(
      'href',
      '/auth/signout',
    );
    expect(screen.queryByText('Demo fallback')).toBeNull();
  });
});
