import { expect, test } from '@playwright/test';
import { authTestData } from '../../../test-data/auth';
import {
  expectNoBlockedMutations,
  fulfillJson,
  installFailClosedGuard,
  mockAdminProfile,
  mockJwt,
  mockUserProfile,
  seedAuthToken,
} from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Canonical Order 16 implementations. The legacy tests carrying these IDs
// in tests/authentication.spec.ts and the advanced guard test are frozen
// (LEGACY_ID_MAPPING_CONFLICT) and are not modified here:
//  - AUTH-P-002 legacy (advanced) = route guard, official = valid user login
//  - AUTH-P-003 legacy = weak mock login with non-JWT token, no redirect check
//  - AUTH-P-004 legacy = valid login, official = valid password-reset request
// AUTH-P-008 is already canonical in authentication-advanced.spec.ts.

test.describe('P0 advanced canonical authentication scenarios', () => {
  test('AUTH-P-002 | Valid user login', async ({ page }) => {
    const blocked = await installFailClosedGuard(page);
    const userToken = mockJwt('user');

    await page.route(`${apiOrigin}/users/login`, async (route) => {
      await fulfillJson(route, 200, {
        access_token: userToken,
        token_type: 'bearer',
      });
    });
    await page.route(`${apiOrigin}/users/me`, async (route) => {
      const authorization = route.request().headers().authorization ?? '';
      if (authorization.includes(userToken)) {
        await fulfillJson(route, 200, mockUserProfile);
      } else {
        await fulfillJson(route, 401, { message: 'Unauthorized' });
      }
    });

    await page.goto('/auth/login');
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();
    await page.locator('[data-test="email"]').fill(authTestData.login.validFormatEmail);
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="login-submit"]').click();

    await page.waitForURL(/\/account$/, { timeout: 5000 });
    await expect(page.locator('[data-test="nav-menu"]')).toContainText('Mock User');
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBe(userToken);
    expectNoBlockedMutations(blocked);
  });

  test('AUTH-P-003 | Valid admin login', async ({ page }) => {
    const blocked = await installFailClosedGuard(page);
    const adminToken = mockJwt('admin', mockAdminProfile.email);

    await page.route(`${apiOrigin}/users/login`, async (route) => {
      await fulfillJson(route, 200, {
        access_token: adminToken,
        token_type: 'bearer',
      });
    });
    await page.route(`${apiOrigin}/users/me`, async (route) => {
      const authorization = route.request().headers().authorization ?? '';
      if (authorization.includes(adminToken)) {
        await fulfillJson(route, 200, mockAdminProfile);
      } else {
        await fulfillJson(route, 401, { message: 'Unauthorized' });
      }
    });

    await page.goto('/auth/login');
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();
    await page.locator('[data-test="email"]').fill(mockAdminProfile.email);
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="login-submit"]').click();

    await page.waitForURL(/\/admin\/dashboard$/, { timeout: 5000 });
    await expect(page.locator('[data-test="page-title"]')).toHaveText('Sales over the years');
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBe(adminToken);
    expectNoBlockedMutations(blocked);
  });

  test('AUTH-P-004 | Valid reset request', async ({ page }) => {
    const blocked = await installFailClosedGuard(page);
    const bodies: unknown[] = [];

    await page.route(`${apiOrigin}/users/forgot-password`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 200, { success: true });
    });

    await page.goto('/auth/forgot-password');
    await expect(page.locator('[data-test="forgot-password-form"]')).toBeVisible();
    await page.locator('[data-test="email"]').fill(authTestData.login.validFormatEmail);
    await page.locator('[data-test="forgot-password-submit"]').click();

    const successAlert = page.locator('[data-test="forgot-password-form"] .alert-success');
    await expect(successAlert).toBeVisible();
    await expect(successAlert).not.toBeEmpty();
    await expect(page).toHaveURL(/\/auth\/forgot-password$/);
    expect(bodies).toEqual([{ email: authTestData.login.validFormatEmail }]);
    expectNoBlockedMutations(blocked);
  });

  test('AUTH-P-007 | Valid challenge', async ({ page }) => {
    const blocked = await installFailClosedGuard(page);
    const userToken = mockJwt('user');
    const bodies: unknown[] = [];

    await page.route(`${apiOrigin}/users/login`, async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      bodies.push(body);
      if (typeof body.totp === 'string') {
        await fulfillJson(route, 200, {
          access_token: userToken,
          token_type: 'bearer',
        });
        return;
      }
      await fulfillJson(route, 200, {
        requires_totp: true,
        access_token: 'mock-totp-pending-token',
      });
    });
    await page.route(`${apiOrigin}/users/me`, async (route) => {
      const authorization = route.request().headers().authorization ?? '';
      if (authorization.includes(userToken)) {
        await fulfillJson(route, 200, mockUserProfile);
      } else {
        await fulfillJson(route, 401, { message: 'Unauthorized' });
      }
    });

    await page.goto('/auth/login');
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();
    await page.locator('[data-test="email"]').fill(authTestData.login.validFormatEmail);
    await page.locator('[data-test="password"]').fill(authTestData.login.syntheticPassword);
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="totp-code"]')).toBeVisible();
    await page.locator('[data-test="totp-code"]').fill('123456');
    await page.locator('[data-test="verify-totp"]').click();

    await page.waitForURL(/\/account$/, { timeout: 5000 });
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toMatchObject({
      totp: '123456',
      access_token: 'mock-totp-pending-token',
    });
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBe(userToken);
    expectNoBlockedMutations(blocked);
  });
});
