import { expect, test, type Page } from '@playwright/test';
import { checkoutCartTestData } from '../../../test-data/checkout';
import {
  openCheckoutCart,
  type CheckoutMockOptions,
} from '../../../utils/checkoutMocks';
import {
  fulfillJson,
  mockJwt,
  mockUserProfile,
  seedAuthToken,
} from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Canonical Order 16 checkout scenarios, built on the existing mocked-cart
// infrastructure (imported read-only). Auth-specific routes are registered
// after the checkout mock handler so they take precedence for their exact
// endpoints; everything else stays fail-closed inside checkoutMocks.

function cartOptions(
  overrides: Partial<CheckoutMockOptions> = {},
): CheckoutMockOptions {
  return {
    cartId: checkoutCartTestData.cartId,
    cart: checkoutCartTestData.discountedCart,
    postcodeLookup: () => ({
      status: 200,
      body: {
        street: '10 Mock Avenue',
        house_number: '7',
        city: 'Mock City',
        state: 'Mock State',
        country: 'US',
        postcode: '12345',
      },
    }),
    ...overrides,
  };
}

async function mockMeWithToken(page: Page, token: string): Promise<void> {
  await page.route(`${apiOrigin}/users/me`, async (route) => {
    const authorization = route.request().headers().authorization ?? '';
    if (authorization.includes(token)) {
      await fulfillJson(route, 200, mockUserProfile);
    } else {
      await fulfillJson(route, 401, { message: 'Unauthorized' });
    }
  });
}

test.describe('P0 advanced canonical checkout scenarios', () => {
  test('ADD-P-001 | Valid address for logged-in user', async ({ page, context }) => {
    const userToken = mockJwt('user');
    await seedAuthToken(context, userToken);
    const state = await openCheckoutCart(page, context, cartOptions());
    await mockMeWithToken(page, userToken);

    await page.locator('[data-test="proceed-1"]').click();
    await expect(page.locator('[data-test="proceed-2"]')).toBeVisible();
    await page.locator('[data-test="proceed-2"]').click();

    // Logged-in address step prefills from GET /users/me.
    await expect(page.locator('[data-test="street"]')).toHaveValue('10 Mock Avenue');
    await expect(page.locator('[data-test="city"]')).toHaveValue('Mock City');
    await expect(page.locator('[data-test="postal_code"]')).toHaveValue('12345');

    // Correct the one field the profile address does not carry, then proceed.
    await page.locator('[data-test="house_number"]').fill('7');
    await expect(page.locator('[data-test="proceed-3"]')).toBeEnabled();
    await page.locator('[data-test="proceed-3"]').click();
    await expect(page.locator('[data-test="payment-method"]')).toBeVisible();
    expect(state.pendingRequests).toBe(0);
  });

  test('CHK-P-002 | Logged-in customer proceeds', async ({ page, context }) => {
    const userToken = mockJwt('user');
    const state = await openCheckoutCart(page, context, cartOptions());
    await mockMeWithToken(page, userToken);
    await page.route(`${apiOrigin}/users/login`, async (route) => {
      await fulfillJson(route, 200, {
        access_token: userToken,
        token_type: 'bearer',
      });
    });

    await page.locator('[data-test="proceed-1"]').click();
    await page.locator('[data-test="email"]').fill(mockUserProfile.email);
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="proceed-2"]')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBe(userToken);

    await page.locator('[data-test="proceed-2"]').click();
    await expect(page.locator('[data-test="country"]')).toBeVisible();
    expect(state.pendingRequests).toBe(0);
  });

  test('CHK-N-003 | Invalid customer login', async ({ page, context }) => {
    await openCheckoutCart(page, context, cartOptions());
    await page.route(`${apiOrigin}/users/login`, async (route) => {
      await fulfillJson(route, 401, 'Unauthorized');
    });

    await page.locator('[data-test="proceed-1"]').click();
    await page.locator('[data-test="email"]').fill(mockUserProfile.email);
    await page.locator('[data-test="password"]').fill('WrongPass123!');
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="login-error"]')).toBeVisible();
    await expect(page.locator('[data-test="proceed-2"]')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
  });

  test('CHK-P-003 | Valid TOTP login challenge', async ({ page, context }) => {
    const userToken = mockJwt('user');
    await openCheckoutCart(page, context, cartOptions());
    await mockMeWithToken(page, userToken);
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

    await page.locator('[data-test="proceed-1"]').click();
    await page.locator('[data-test="email"]').fill(mockUserProfile.email);
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="totp-code"]')).toBeVisible();
    await page.locator('[data-test="totp-code"]').fill('123456');
    await page.locator('[data-test="verify-totp"]').click();

    await expect(page.locator('[data-test="proceed-2"]')).toBeVisible();
    expect(bodies[1]).toMatchObject({
      totp: '123456',
      access_token: 'mock-totp-pending-token',
    });
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBe(userToken);

    await page.locator('[data-test="proceed-2"]').click();
    await expect(page.locator('[data-test="country"]')).toBeVisible();
  });

  test('CHK-N-004 | Invalid TOTP', async ({ page, context }) => {
    await openCheckoutCart(page, context, cartOptions());
    await page.route(`${apiOrigin}/users/login`, async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (typeof body.totp === 'string') {
        await fulfillJson(route, 401, 'Unauthorized');
        return;
      }
      await fulfillJson(route, 200, {
        requires_totp: true,
        access_token: 'mock-totp-pending-token',
      });
    });

    await page.locator('[data-test="proceed-1"]').click();
    await page.locator('[data-test="email"]').fill(mockUserProfile.email);
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="totp-code"]')).toBeVisible();
    await page.locator('[data-test="verify-totp"]').click();
    await expect(page.locator('[data-test="login-error"]')).toHaveText(
      'TOTP code is required',
    );

    await page.locator('[data-test="totp-code"]').fill('000000');
    await page.locator('[data-test="verify-totp"]').click();
    await expect(page.locator('[data-test="login-error"]')).toHaveText('Invalid TOTP');
    await expect(page.locator('[data-test="proceed-2"]')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
  });
});
