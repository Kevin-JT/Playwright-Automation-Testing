import { expect, test } from '@playwright/test';
import {
  expectNoBlockedMutations,
  fulfillJson,
  installFailClosedGuard,
} from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Canonical PROD-P-003 (official: add in-stock product to cart, quantity 2).
// Not ADD-P-001 (logged-in address, covered in checkout-advanced.spec.ts).

test.describe('P1 advanced product scenarios', () => {
  test('PROD-P-003 | Add an in-stock product to cart', async ({ page, context }) => {
    const blocked = await installFailClosedGuard(page);
    const cartId = 'order16-product-cart';
    await context.addInitScript((value) => {
      sessionStorage.setItem('cart_id', value);
    }, cartId);

    const addBodies: unknown[] = [];
    await page.route(`${apiOrigin}/carts/${cartId}`, async (route) => {
      if (route.request().method() === 'POST') {
        addBodies.push(route.request().postDataJSON());
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await fulfillJson(route, 200, { id: cartId, cart_items: [] });
    });

    await page.goto('/');
    await expect(page.locator('[data-test="add-to-cart"]')).toHaveCount(0);

    // Official precondition is an in-stock product; the first live
    // catalogue card may be out of stock, so walk cards until the
    // detail page offers an enabled quantity control.
    const cards = page.locator('a.card[data-test^="product-"]');
    await expect(cards.first()).toBeVisible();
    let productId: string | undefined;
    for (let index = 0; index < (await cards.count()); index += 1) {
      const card = cards.nth(index);
      const href = await card.getAttribute('href');
      expect(href).toBeTruthy();
      await card.click();
      await expect(page.locator('[data-test="product-name"]')).toBeVisible();
      if (await page.locator('[data-test="out-of-stock"]').isVisible()) {
        await page.goto('/');
        continue;
      }
      productId = href?.split('/').pop();
      break;
    }
    expect(productId).toBeTruthy();

    await expect(page.locator('[data-test="quantity"]')).toHaveValue('1');
    await page.locator('[data-test="increase-quantity"]').click();
    await expect(page.locator('[data-test="quantity"]')).toHaveValue('2');
    await page.locator('[data-test="add-to-cart"]').click();

    await expect(page.locator('.toast-success').first()).toBeVisible();
    expect(addBodies).toEqual([{ product_id: productId, quantity: 2 }]);
    await expect(page.locator('[data-test="cart-quantity"]')).toHaveText('2');
    expectNoBlockedMutations(blocked);
  });
});
