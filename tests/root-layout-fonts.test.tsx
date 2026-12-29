import React from 'react';

jest.mock('next/font/google', () => ({
  Geist: jest.fn(() => ({ variable: 'mock-geist-sans' })),
  Geist_Mono: jest.fn(() => ({ variable: 'mock-geist-mono' })),
}));

jest.mock('next/headers', () => ({
  headers: jest.fn(async () => new Headers({ 'x-nonce': 'test-nonce' })),
}));

jest.mock('next/script', () => ({
  __esModule: true,
  default: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/app/providers', () => ({
  Providers: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/eai.config', () => ({
  tenantConfigs: [],
}));

jest.mock('@/lib/platform/tenant-mode', () => ({
  isGroupTenantMode: () => false,
}));

jest.mock('@/lib/generated-workflow/runtime', () => ({
  getGeneratedWorkflowRuntime: () => ({}),
}));

jest.mock('@/lib/generated-workflow/document-metadata', () => ({
  generatedWorkflowDocumentMetadata: () => ({ title: 'Test App' }),
}));

describe('RootLayout font wiring', () => {
  it('attaches both Geist sans and mono variable classes on body', async () => {
    const { default: RootLayout } = await import('@/app/layout');
    const tree = await RootLayout({ children: <div>Hello</div> });
    const children = React.Children.toArray(
      tree.props.children,
    ) as React.ReactElement<{ className?: string }>[];
    const body = children.find((child) => child.type === 'body');

    expect(body).toBeDefined();
    expect(body?.props.className).toContain('mock-geist-sans');
    expect(body?.props.className).toContain('mock-geist-mono');
  });
});
