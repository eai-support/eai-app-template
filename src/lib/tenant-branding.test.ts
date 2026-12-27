import {
  applyTenantBranding,
  brandingFromCompanyProfile,
  companyProfileUrl,
  readableForeground,
} from './tenant-branding';

describe('tenant branding from the company profile', () => {
  it('reads the Workspace Overview list URL', () => {
    expect(companyProfileUrl('tenant-1', '/my-app')).toBe(
      '/my-app/api/eai/v4/data/resources/tenant-1/tenant-common-config?limit=1&where=%7B%22configKey%22%3A%22company-profile%22%7D&includeTotal=false',
    );
  });

  it('keeps only safe hex colours and a logo path', () => {
    const branding = brandingFromCompanyProfile(
      {
        docs: [
          {
            id: 'profile-1',
            data: {
              displayName: 'Northwind',
              brandingLogo: 'file-1',
              branding: {
                primaryColor: '#123ABC',
                secondaryColor: 'blue',
                accentColor: '#0f766e',
                logoUpdatedAt: '2026-12-27',
              },
            },
          },
        ],
      },
      'tenant-1',
      '/my-app',
    );

    expect(branding).toEqual({
      displayName: 'Northwind',
      primaryColor: '#123ABC',
      secondaryColor: undefined,
      accentColor: '#0f766e',
      logoUrl:
        '/my-app/api/eai/v4/data/resources/tenant-1/tenant-common-config/profile-1/files/brandingLogo/sas?redirect=1&v=2026-12-27',
    });
  });

  it('returns nothing when the profile has no brand values', () => {
    expect(
      brandingFromCompanyProfile({ docs: [{ id: 'profile-1', data: {} }] }, 'tenant-1'),
    ).toBeUndefined();
  });

  it('chooses readable text for light and dark primaries', () => {
    expect(readableForeground('#ffffff')).toBe('#111111');
    expect(readableForeground('#123ABC')).toBe('#ffffff');
  });

  it('writes primary variables and leaves core accent alone', () => {
    const style = {
      values: new Map<string, string>([['--accent', 'keep-me']]),
      setProperty(name: string, value: string) {
        this.values.set(name, value);
      },
      removeProperty(name: string) {
        this.values.delete(name);
      },
    };

    applyTenantBranding(
      { primaryColor: '#123ABC', accentColor: '#0f766e' },
      style as unknown as CSSStyleDeclaration,
    );

    expect(style.values.get('--primary')).toBe('#123ABC');
    expect(style.values.get('--primary-foreground')).toBe('#ffffff');
    expect(style.values.get('--brand-accent')).toBe('#0f766e');
    expect(style.values.get('--accent')).toBe('keep-me');
  });
});
