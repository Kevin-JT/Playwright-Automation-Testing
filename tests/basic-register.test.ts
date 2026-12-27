import { expect, test, type Page } from '@playwright/test';

test('Request events on register page', async ({ page }) => {
  await page.goto('/auth/register');
  await expect(page.locator('[data-test="register-form"]')).toBeVisible();

  const requests: Array<{url: string, method: string}> = [];
  page.on('request', (req) => {
    requests.push({ url: req.url(), method: req.method() });
  });

  await page.waitForTimeout(3000);

  console.log('Requests captured on /auth/register:', requests.length);
  requests.forEach(r => console.log(' -', r.method, r.url.substring(0, 100)));
});
