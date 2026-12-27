import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { checkoutGuestTestData } from '../test-data/checkout';
import { apiOrigin } from '../utils/env';

interface CheckoutMockState {
  apiRequests: string[];
  unexpectedApiRequests: string[];
  mutationRequests: string[];
}

async function openCheckoutGuestForm(
  page: Page,
  context: BrowserContext,
): Promise<CheckoutMockState> {
  const state: CheckoutMockState = {
    apiRequests: [],
    unexpectedApiRequests: [],
    mutationRequests: [],
  };

  await context.addInitScript((cartId) => {
    sessionStorage.setItem('cart_id', cartId);
    sessionStorage.removeItem('guestCheckout');
  }, checkoutGuestTestData.cartId);

  await page.route(`${apiOrigin}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const requestKey = `${request.method()} ${url.pathname}`;
    state.apiRequests.push(requestKey);

    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      state.mutationRequests.push(requestKey);
    }

    if (
      request.method() === 'GET' &&
      url.pathname === `/carts/${checkoutGuestTestData.cartId}`
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(checkoutGuestTestData.cartResponse),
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

    state.unexpectedApiRequests.push(requestKey);
    await route.abort();
  });

  await page.route(/\/g\/collect/, (route) => route.abort());

  await page.goto('/checkout');
  await expect(page.locator('[data-test="proceed-1"]')).toBeVisible();
  await page.locator('[data-test="proceed-1"]').click();
  await expect(page.locator('a[href="#guest-tab"]')).toBeVisible();
  await page.locator('a[href="#guest-tab"]').click();
  await expect(page.locator('[data-test="guest-email"]')).toBeVisible();

  expect(state.apiRequests).toContain(`GET /carts/${checkoutGuestTestData.cartId}`);
  return state;
}

function expectNoLiveMutations(state: CheckoutMockState): void {
  expect(state.mutationRequests).toHaveLength(0);
  expect(state.unexpectedApiRequests).toHaveLength(0);
}

test.describe('P0 mocked checkout guest sign-in', () => {
  test('CHK-N-001 - Guest empty fields', async ({ page, context }) => {
    const state = await openCheckoutGuestForm(page, context);

    await page.locator('[data-test="guest-submit"]').click();

    await expect(page.locator('[data-test="guest-email-error"]')).toHaveText(
      checkoutGuestTestData.expectedErrors.emailRequired,
    );
    await expect(page.locator('[data-test="guest-first-name-error"]')).toHaveText(
      checkoutGuestTestData.expectedErrors.firstNameRequired,
    );
    await expect(page.locator('[data-test="guest-last-name-error"]')).toHaveText(
      checkoutGuestTestData.expectedErrors.lastNameRequired,
    );

    for (const selector of ['guest-email', 'guest-first-name', 'guest-last-name']) {
      const input = page.locator(`[data-test="${selector}"]`);
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(input).toHaveClass(/is-invalid/);
    }

    expect(await page.evaluate(() => sessionStorage.getItem('guestCheckout'))).toBeNull();
    await expect(page.locator('[data-test="proceed-2-guest"]')).toHaveCount(0);
    await expect(page.locator('[data-test="guest-submit"]')).toBeVisible();
    expectNoLiveMutations(state);
  });

  test('CHK-N-002 - Guest invalid email', async ({ page, context }) => {
    const state = await openCheckoutGuestForm(page, context);

    await page.locator('[data-test="guest-email"]').fill(checkoutGuestTestData.invalidEmail);
    await page.locator('[data-test="guest-first-name"]').fill(checkoutGuestTestData.guest.firstName);
    await page.locator('[data-test="guest-last-name"]').fill(checkoutGuestTestData.guest.lastName);
    await page.locator('[data-test="guest-submit"]').click();

    await expect(page.locator('[data-test="guest-email-error"]')).toHaveText(
      checkoutGuestTestData.expectedErrors.emailFormat,
    );
    await expect(page.locator('[data-test="guest-email"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('[data-test="guest-first-name-error"]')).toHaveCount(0);
    await expect(page.locator('[data-test="guest-last-name-error"]')).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('guestCheckout'))).toBeNull();
    await expect(page.locator('[data-test="proceed-2-guest"]')).toHaveCount(0);
    await expect(page.locator('[data-test="guest-submit"]')).toBeVisible();
    expectNoLiveMutations(state);
  });

  test('CHK-P-001 - Continue as guest', async ({ page, context }) => {
    const state = await openCheckoutGuestForm(page, context);

    await page.locator('[data-test="guest-email"]').fill(checkoutGuestTestData.guest.email);
    await page.locator('[data-test="guest-first-name"]').fill(checkoutGuestTestData.guest.firstName);
    await page.locator('[data-test="guest-last-name"]').fill(checkoutGuestTestData.guest.lastName);
    await page.locator('[data-test="guest-submit"]').click();

    const proceedAsGuest = page.locator('[data-test="proceed-2-guest"]');
    await expect(proceedAsGuest).toBeVisible();
    await expect(proceedAsGuest).toBeEnabled();
    await expect(page.locator('[data-test="guest-email"]')).toHaveCount(0);
    await expect(page.locator('[data-test="guest-first-name"]')).toHaveCount(0);
    await expect(page.locator('[data-test="guest-last-name"]')).toHaveCount(0);
    await expect(page.locator('[data-test="guest-submit"]')).toHaveCount(0);

    const storedGuest = await page.evaluate(() => {
      const value = sessionStorage.getItem('guestCheckout');
      return value ? JSON.parse(value) as unknown : null;
    });
    expect(storedGuest).toEqual({
      email: checkoutGuestTestData.guest.email,
      first_name: checkoutGuestTestData.guest.firstName,
      last_name: checkoutGuestTestData.guest.lastName,
      isGuest: true,
    });

    await proceedAsGuest.click();

    for (const field of ['street', 'city', 'state', 'country', 'postal_code', 'house_number']) {
      await expect(page.locator(`[data-test="${field}"]`)).toBeVisible();
    }

    await expect(page).toHaveURL(/\/checkout$/);
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
    expectNoLiveMutations(state);
  });
});
