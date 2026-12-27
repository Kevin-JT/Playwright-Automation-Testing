import { expect, test } from '@playwright/test';
import { authTestData } from '../test-data/auth';
import { apiOrigin } from '../utils/env';

test.describe('P0 mocked invalid login responses', () => {
  test('AUTH-N-012 - Invalid credentials', async ({ page }) => {
    const loginRequests: Array<{ email: string; password: string }> = [];
    const blockedUnexpectedApiRequests: string[] = [];

    // Both credential variants are synthetic and fulfilled locally; no login
    // attempt can reach the live API.
    await page.route(`${apiOrigin}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());

      if (request.method() === 'POST' && url.pathname === '/users/login') {
        loginRequests.push(request.postDataJSON() as { email: string; password: string });
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Unauthorized' }),
        });
        return;
      }

      if (request.method() === 'GET' && url.pathname === '/users/me') {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Unauthorized' }),
        });
        return;
      }

      blockedUnexpectedApiRequests.push(`${request.method()} ${url.pathname}`);
      await route.abort();
    });

    await page.goto('/auth/login');
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();

    const loginError = page.locator('[data-test="login-error"]');
    for (const variant of authTestData.invalidCredentials) {
      await page.locator('[data-test="email"]').fill(variant.email);
      await page.locator('[data-test="password"]').fill(variant.password);

      const responsePromise = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/users/login' &&
          response.request().method() === 'POST',
      );
      await page.locator('[data-test="login-submit"]').click();
      const response = await responsePromise;

      expect(response.status()).toBe(401);
      await expect(loginError).toHaveText('Invalid email or password');
      await expect(page).toHaveURL(/\/auth\/login$/);
      await expect(page.locator('[data-test="nav-sign-in"]')).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
    }

    expect(loginRequests).toHaveLength(2);
    expect(loginRequests.map((request) => request.email)).toEqual(
      authTestData.invalidCredentials.map((variant) => variant.email),
    );
    expect(loginRequests.map((request) => request.password)).toEqual(
      authTestData.invalidCredentials.map((variant) => variant.password),
    );
    expect(blockedUnexpectedApiRequests).toHaveLength(0);
  });
});
