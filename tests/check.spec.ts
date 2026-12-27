import { expect, test } from '@playwright/test';
import { installAuthApiGuard, monitorApiRequests } from '../utils/apiSafety';

// Diagnostic probe (no official scenario ID). The fail-closed auth guard
// is installed before navigation so the registration submission below is
// aborted locally and can never create a live account.
test('Check request pathnames', async ({ page }) => {
  const apiMonitor = monitorApiRequests(page);
  const apiGuard = await installAuthApiGuard(page);

  await page.goto('/auth/register');
  await expect(page.locator('[data-test="register-form"]')).toBeVisible();

  await page.locator('[data-test="first-name"]').fill('Test');
  await page.locator('[data-test="last-name"]').fill('User');
  await page.locator('[data-test="dob"]').fill('1990-01-01');
  await page.locator('[data-test="country"]').selectOption('US');
  await page.locator('[data-test="postal_code"]').fill('12345');
  await page.locator('[data-test="house_number"]').fill('10');
  await page.locator('[data-test="street"]').fill('Test Street');
  await page.locator('[data-test="city"]').fill('Test City');
  await page.locator('[data-test="state"]').fill('TS');
  await page.locator('[data-test="phone"]').fill('1234567890');
  await page.locator('[data-test="email"]').fill('test@example.com');
  await page.locator('[data-test="password"]').fill('Password1!');

  await page.locator('[data-test="register-submit"]').click();

  await expect
    .poll(() =>
      apiGuard.blockedRequests.some(
        (request) => request.method === 'POST' && request.pathname === '/users/register',
      ),
    )
    .toBe(true);

  console.log('Monitor requests:', JSON.stringify(apiMonitor.requests, null, 2));
});
