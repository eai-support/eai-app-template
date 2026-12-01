import { expect, test } from '@playwright/test';

test('business user can open the starter app', async ({ baseURL, page, request }) => {
  const appUrl = new URL('./', baseURL);
  const expectedIconUrl = new URL('favicon.ico', appUrl);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const landing = await page.goto(appUrl.href);
  expect(landing?.status()).toBe(200);

  await expect(page).toHaveTitle(/EAI App Template/);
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

  expect(pageErrors).toEqual([]);
});
