import { brandingTenantId } from './workspace-branding-load';

describe('workspace branding tenant', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it('uses the configured tenant in fixed mode', () => {
    process.env.EAI_TENANT_MODE = '';
    process.env.TENANT_KEYS = 'template';
    process.env.TENANT_TEMPLATE_ID = 'tenant-fixed';
    expect(brandingTenantId(new Headers())).toBe('tenant-fixed');
  });

  it('uses the workspace cookie in group mode', () => {
    process.env.EAI_TENANT_MODE = 'group';
    const headers = new Headers({ cookie: 'eai-workspace=tenant-group' });
    expect(brandingTenantId(headers)).toBe('tenant-group');
  });
});
