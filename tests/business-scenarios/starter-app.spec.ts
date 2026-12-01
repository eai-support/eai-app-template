import { expect, test } from '@playwright/test';

test('business user can open the starter app', async ({ baseURL, page, request }) => {
  const appUrl = new URL('./', baseURL);
  const expectedIconUrl = new URL('favicon.ico', appUrl);
  const pageErrors: string[] = [];
  const unknownPropWarnings: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;

    const text = message.text();
    if (text.includes('React does not recognize') && text.includes('prop on a DOM element')) {
      unknownPropWarnings.push(text);
    }
  });

  const landing = await page.goto(appUrl.href);
  expect(landing?.status()).toBe(200);

  await expect(page).toHaveTitle(/EAI App Template/);
  await expect(
    page.getByText('Welcome to the Demo Template', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('body')).toBeVisible();
  const icons = page.locator('link[rel~="icon"]');
  await expect(icons.first()).toBeAttached();
  for (const icon of await icons.all()) {
    const href = await icon.getAttribute('href');
    const iconUrl = new URL(href ?? '', page.url());
    expect(iconUrl.origin).toBe(expectedIconUrl.origin);
    expect(iconUrl.pathname).toBe(expectedIconUrl.pathname);
    const response = await request.get(iconUrl.href, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^image\//);
  }

  expect(unknownPropWarnings, 'React unknown DOM prop warnings').toEqual([]);
  expect(pageErrors).toEqual([]);
});
