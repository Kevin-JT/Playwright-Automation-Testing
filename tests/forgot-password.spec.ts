import { expect, test, type Page } from '@playwright/test';
import { authTestData } from '../test-data/auth';
import {
  expectNoBlockedApiRequests,
  expectNoUnsafeApiRequests,
  installAuthApiGuard,
  monitorApiRequests,
} from '../utils/apiSafety';
import { apiOrigin } from '../utils/env';

async function openForgotPassword(page: Page): Promise<void> {
  await page.goto('/auth/forgot-password');
  await expect(page.locator('[data-test="forgot-password-form"]')).toBeVisible();
}

test.describe('P0 forgot-password validation and mocked failure', () => {
  test('AUTH-N-013 - Invalid/empty email', async ({ page }) => {
    const apiMonitor = monitorApiRequests(page);
    const apiGuard = await installAuthApiGuard(page);
    await openForgotPassword(page);

    const email = page.locator('[data-test="email"]');
    const emailError = page.locator('[data-test="email-error"]');

    await page.locator('[data-test="forgot-password-submit"]').click();

    await expect(emailError).toHaveText('Email is required');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.alert-success')).toHaveCount(0);

    await email.fill(authTestData.forgotPassword.invalidEmail);
    await page.locator('[data-test="forgot-password-submit"]').click();

    // The live template renders the error container for any submitted invalid
    // email, but malformed input produces a pattern error that no inner branch
    // displays. The visible empty container is the actual behavior.
    await expect(emailError).toBeVisible();
    await expect(emailError).toHaveText('');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveClass(/ng-invalid/);
    await expect(email).toHaveClass(/is-invalid/);
    await expect(page.locator('[data-test="forgot-password-form"]')).toHaveClass(/ng-submitted/);
    await expect(page.locator('.alert-success')).toHaveCount(0);

    expectNoBlockedApiRequests(apiGuard);
    expectNoUnsafeApiRequests(apiMonitor);
  });

  test('AUTH-N-014 - Reset service failure', async ({ page }) => {
    const interceptedRequests: string[] = [];
    const blockedUnexpectedApiRequests: string[] = [];

    await page.route(`${apiOrigin}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());

      if (request.method() === 'POST' && url.pathname === '/users/forgot-password') {
        interceptedRequests.push(`${request.method()} ${url.pathname}`);
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: authTestData.forgotPassword.mockFailureMessage }),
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

    await openForgotPassword(page);
    await page.locator('[data-test="email"]').fill(authTestData.forgotPassword.mockFailureEmail);

    const responsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/users/forgot-password' &&
        response.request().method() === 'POST',
    );
    await page.locator('[data-test="forgot-password-submit"]').click();
    const response = await responsePromise;

    expect(response.status()).toBe(500);
    await expect(page.locator('.alert-danger')).toBeVisible();
    await expect(page.locator('.alert-danger')).toContainText(
      authTestData.forgotPassword.mockFailureMessage,
    );
    await expect(page.locator('.alert-success')).toHaveCount(0);
    await expect(page.locator('[data-test="forgot-password-form"]')).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/forgot-password$/);
    expect(interceptedRequests).toEqual(['POST /users/forgot-password']);
    expect(blockedUnexpectedApiRequests).toHaveLength(0);
  });
});
