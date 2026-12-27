import { expect, test, type Page } from '@playwright/test';

test('Basic request event test', async ({ page }) => {
  const requests: Array<{url: string, method: string}> = [];
  page.on('request', (req) => {
    requests.push({ url: req.url(), method: req.method() });
  });

  await page.goto('/');
  await page.waitForTimeout(1000);

  console.log('Requests captured on / page load:', requests.length);
  requests.forEach(r => console.log(' -', r.method, r.url.substring(0, 60)));
});
