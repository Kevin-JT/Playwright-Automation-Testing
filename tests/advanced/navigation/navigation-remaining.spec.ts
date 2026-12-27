import { expect, test } from '@playwright/test';
import {
  expectNoBlockedMutations,
  installFailClosedGuard,
  mockAdminProfile,
  mockJwt,
  mockUserProfile,
  mockCurrentUser,
  seedAuthToken,
} from '../support/advanced-mock-support';

// Canonical Order 16 navigation scenarios. The legacy NAV-P-002
// (categories page) and NAV-P-003 (contact page) tests in
// tests/navigation.spec.ts are frozen LEGACY_ID_MAPPING_CONFLICT entries.

test.describe('P2 advanced canonical navigation scenarios', () => {
  test('NAV-P-002 | Authenticated user menu', async ({ page, context }) => {
    const blocked = await installFailClosedGuard(page);
    const userToken = mockJwt('user');
    await seedAuthToken(context, userToken);
    await mockCurrentUser(page, mockUserProfile, userToken);

    await page.goto('/');
    await page.locator('[data-test="nav-menu"]').click();

    for (const [testId, href] of [
      ['nav-my-account', '/account'],
      ['nav-my-favorites', '/account/favorites'],
      ['nav-my-profile', '/account/profile'],
      ['nav-my-invoices', '/account/invoices'],
      ['nav-my-messages', '/account/messages'],
    ] as const) {
      const link = page.locator(`[data-test="${testId}"]`);
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', href);
    }
    await expect(page.locator('[data-test="nav-sign-out"]')).toBeVisible();
    expectNoBlockedMutations(blocked);
  });

  test('NAV-P-003 | Administrator menu', async ({ page, context }) => {
    const blocked = await installFailClosedGuard(page);
    const adminToken = mockJwt('admin', mockAdminProfile.email);
    await seedAuthToken(context, adminToken);
    await mockCurrentUser(page, mockAdminProfile, adminToken);

    await page.goto('/');
    await page.locator('[data-test="nav-menu"]').click();

    await expect(page.locator('[data-test="nav-admin-dashboard"]')).toHaveAttribute(
      'href',
      '/admin/dashboard',
    );
    for (const testId of [
      'nav-admin-brands',
      'nav-admin-categories',
      'nav-admin-products',
      'nav-admin-orders',
      'nav-admin-users',
      'nav-admin-messages',
      'nav-admin-settings',
    ]) {
      await expect(page.locator(`[data-test="${testId}"]`)).toBeVisible();
    }
    await expect(page.locator('[data-test="nav-sign-out"]')).toBeVisible();
    expectNoBlockedMutations(blocked);
  });
});
