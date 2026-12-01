import { expect, test } from '@playwright/test';

test('business user can open the starter app', async ({ page }) => {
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

  await page.goto('/');

  await expect(page).toHaveTitle(/EAI App Template/);
  await expect(
    page.getByText('Welcome to the Demo Template', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(unknownPropWarnings, 'React unknown DOM prop warnings').toEqual([]);
  expect(pageErrors).toEqual([]);
});
