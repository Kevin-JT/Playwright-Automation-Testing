import { expect, test, type Page } from '@playwright/test';
import {
  checkoutCartTestData,
  checkoutPaginationTestData,
} from '../test-data/checkout';
import {
  expectMockEndpointCalled,
  expectNoMutationRequests,
  expectNoPendingApiRequests,
  expectNoProhibitedApiRequests,
  expectNoUnexpectedApiRequests,
  getMockRequests,
  openCheckoutCart,
  type CheckoutMockOptions,
} from '../utils/checkoutMocks';

const cartPath = `/carts/${checkoutCartTestData.cartId}`;

function cartOptions(
  overrides: Partial<CheckoutMockOptions> = {},
): CheckoutMockOptions {
  return {
    cartId: checkoutCartTestData.cartId,
    cart: checkoutCartTestData.discountedCart,
    ...overrides,
  };
}

function cartRow(page: Page, title: string) {
  return page.locator('table tbody tr').filter({ hasText: title });
}

async function expectCartLoaded(page: Page): Promise<void> {
  await expect(page.getByText('Mock Eco Plier -10%')).toBeVisible();
}

async function expectTotals(
  page: Page,
  expected: {
    subtotal?: string;
    discount?: string;
    ecoDiscount?: string;
    total?: string;
  },
): Promise<void> {
  // Summary cells carry dedicated data-test ids. Using them avoids strict-mode
  // collisions with identical amounts in line-item cells (e.g. $100.00 is both
  // the qty-5 line price and the cart subtotal). Rows the app omits when the
  // amount is zero (discount / eco discount) are asserted absent, not as text.
  if (expected.subtotal) {
    await expect(page.locator('[data-test="cart-subtotal"]')).toHaveText(
      expected.subtotal,
    );
  } else {
    await expect(page.locator('[data-test="cart-subtotal"]')).toHaveCount(0);
  }

  if (expected.discount) {
    await expect(page.locator('[data-test="cart-discount"]')).toHaveText(
      expected.discount,
    );
  } else {
    await expect(page.locator('[data-test="cart-discount"]')).toHaveCount(0);
  }

  if (expected.ecoDiscount) {
    await expect(page.locator('[data-test="cart-eco-discount"]')).toHaveText(
      expected.ecoDiscount,
    );
  } else {
    await expect(page.locator('[data-test="cart-eco-discount"]')).toHaveCount(0);
  }

  if (expected.total) {
    await expect(page.locator('[data-test="cart-total"]')).toHaveText(expected.total);
  } else {
    await expect(page.locator('[data-test="cart-total"]')).toHaveCount(0);
  }
}

async function expectCartSafety(
  state: Awaited<ReturnType<typeof openCheckoutCart>>,
): Promise<void> {
  await expect.poll(() => state.pendingRequests).toBe(0);
  expectNoProhibitedApiRequests(state);
  expectNoUnexpectedApiRequests(state);
  expectNoPendingApiRequests(state);
}

test.describe('P0 mocked shopping cart', () => {
  test('CART-P-001 - Cart renders product line items', async ({ page, context }) => {
    const state = await openCheckoutCart(page, context, cartOptions());
    await expectCartLoaded(page);

    const titles = page.locator('[data-test="product-title"]');
    await expect(titles.nth(0)).toContainText('Mock Eco Plier');
    await expect(titles.nth(1)).toHaveText('Mock Standard Hammer');

    const quantities = page.locator('[data-test="product-quantity"]');
    await expect(quantities.nth(0)).toHaveValue('2');
    await expect(quantities.nth(1)).toHaveValue('1');

    const firstRow = cartRow(page, 'Mock Eco Plier');
    await expect(firstRow.locator('[data-test="product-price"]')).toHaveText('$20.00');
    await expect(firstRow.locator('[data-test="offer-price"]').first()).toHaveText('$18');
    await expect(firstRow.locator('[data-test="line-price"]')).toHaveText('$40.00');
    await expect(firstRow.locator('[data-test="offer-price"]').nth(1)).toHaveText('$36.00');

    await expect(page.locator('[data-test="continue-shopping"]')).toBeVisible();
    await expect(page.locator('[data-test="proceed-1"]')).toBeVisible();
    expectMockEndpointCalled(state, 'GET', cartPath, 200);
    expectMockEndpointCalled(state, 'GET', '/users/me', 401);
    expect(state.records.some((record) => record.kind === 'auth')).toBe(true);
  });

  test('CART-P-002 - Quantity update', async ({ page, context }) => {
    const state = await openCheckoutCart(page, context, cartOptions());
    await expectCartLoaded(page);

    const quantity = page.locator('[data-test="product-quantity"]').first();
    const updateResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === `${cartPath}/product/quantity`,
    );
    await quantity.fill(String(checkoutCartTestData.quantity.normal));
    await quantity.blur();
    expect((await updateResponse).ok()).toBe(true);

    await expect(quantity).toHaveValue(String(checkoutCartTestData.quantity.normal));
    await expect(page.getByText('Product quantity updated.').first()).toBeVisible();
    const row = cartRow(page, 'Mock Eco Plier');
    // After qty 5: unit price $20.00, offer $18, line price 5x$20.00=$100.00,
    // discounted line price 5x$18=$90.00. ($40.00 was the pre-update qty-2 line
    // price, asserted in CART-P-008.) Scoped data-test locators avoid matching
    // the $100.00 cart subtotal.
    await expect(row.locator('[data-test="product-price"]')).toHaveText('$20.00');
    await expect(row.locator('[data-test="offer-price"]').first()).toHaveText('$18');
    await expect(row.locator('[data-test="line-price"]')).toHaveText('$100.00');
    await expect(row.locator('[data-test="offer-price"]').nth(1)).toHaveText('$90.00');
    await expectTotals(page, checkoutCartTestData.expected.quantityFive);
    // Verify the PUT request was successful and quantity was updated
    const putRequests = getMockRequests(state, 'PUT', `${cartPath}/product/quantity`);
    expect(putRequests).toHaveLength(1);
    expect(putRequests[0].responseStatus).toBe(200);
    expect(putRequests[0].body).toEqual({
      product_id: 'prod-a',
      quantity: checkoutCartTestData.quantity.normal,
    });
    expect(getMockRequests(state, 'GET', cartPath).length).toBeGreaterThanOrEqual(2);
    await expectCartSafety(state);
  });

  test('CART-P-003 - Quantity boundary minimum', async ({ page, context }) => {
    const state = await openCheckoutCart(page, context, cartOptions());
    await expectCartLoaded(page);

    const quantity = page.locator('[data-test="product-quantity"]').first();
    const updateResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === `${cartPath}/product/quantity`,
    );
    await quantity.fill(String(checkoutCartTestData.quantity.belowMinimum));
    await quantity.blur();
    expect((await updateResponse).ok()).toBe(true);

    await expect(quantity).toHaveValue(String(checkoutCartTestData.quantity.minimum));
    await expect(quantity).toHaveClass(/ng-valid/);
    await expect(page.getByText('Product quantity updated.').first()).toBeVisible();
    const row = cartRow(page, 'Mock Eco Plier');
    // At qty 1: unit $20.00, offer $18, line $20.00, discounted line $18.00.
    // Eco discount is 0 (1 of 2 items eco = 50%, not >50%) so its row is omitted.
    await expect(row.locator('[data-test="product-price"]')).toHaveText('$20.00');
    await expect(row.locator('[data-test="offer-price"]').first()).toHaveText('$18');
    await expect(row.locator('[data-test="line-price"]')).toHaveText('$20.00');
    await expect(row.locator('[data-test="offer-price"]').nth(1)).toHaveText('$18.00');
    await expectTotals(page, checkoutCartTestData.expected.quantityOne);
    // Verify cart proceeds to checkout at minimum quantity
    await expect(page.locator('[data-test="proceed-1"]')).toBeEnabled();

    const putRequests = getMockRequests(state, 'PUT', `${cartPath}/product/quantity`);
    expect(putRequests).toHaveLength(1);
    expect(putRequests[0].body).toEqual({
      product_id: 'prod-a',
      quantity: checkoutCartTestData.quantity.minimum,
    });
    expect(putRequests[0].responseStatus).toBe(200);
    await expectCartSafety(state);
  });

  test('CART-P-004 - Quantity boundary maximum', async ({ page, context }) => {
    const state = await openCheckoutCart(page, context, cartOptions());
    await expectCartLoaded(page);

    const quantity = page.locator('[data-test="product-quantity"]').first();
    const maximumResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === `${cartPath}/product/quantity`,
    );
    await quantity.fill(String(checkoutCartTestData.quantity.maximum));
    await quantity.blur();
    expect((await maximumResponse).ok()).toBe(true);

    await expect(quantity).toHaveValue(String(checkoutCartTestData.quantity.maximum));
    await expectTotals(page, checkoutCartTestData.expected.maximumQuantity);
    // 99 is within MAX_QUANTITY: no maximum warning is shown.
    await expect(
      page.getByText('You can order at most 99 of this product.'),
    ).toHaveCount(0);
    await expect(page.getByText('Product quantity updated.').first()).toBeVisible();

    const clampedResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === `${cartPath}/product/quantity`,
    );
    await quantity.fill(String(checkoutCartTestData.quantity.aboveMaximum));
    await quantity.blur();
    expect((await clampedResponse).ok()).toBe(true);

    await expect(quantity).toHaveValue(String(checkoutCartTestData.quantity.maximum));
    // 100 clamps to 99 with the maximum-quantity warning.
    await expect(
      page.getByText('You can order at most 99 of this product.'),
    ).toBeVisible();
    await expectTotals(page, checkoutCartTestData.expected.maximumQuantity);

    const putRequests = getMockRequests(state, 'PUT', `${cartPath}/product/quantity`);
    expect(putRequests).toHaveLength(2);
    expect(putRequests.map((request) => request.responseStatus)).toEqual([200, 200]);
    expect(putRequests.map((request) => request.body)).toEqual([
      {
        product_id: 'prod-a',
        quantity: checkoutCartTestData.quantity.maximum,
      },
      {
        product_id: 'prod-a',
        quantity: checkoutCartTestData.quantity.maximum,
      },
    ]);
    await expect(page.getByText('Product quantity updated.').first()).toBeVisible();
    await expectCartSafety(state);
  });

  test('CART-P-005 - Remove one item', async ({ page, context }) => {
    const state = await openCheckoutCart(page, context, cartOptions());
    await expectCartLoaded(page);

    const firstRow = cartRow(page, 'Mock Eco Plier');
    const deleteResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === `${cartPath}/product/prod-a`,
    );
    await firstRow.locator('a.btn-danger').click();
    expect((await deleteResponse).ok()).toBe(true);

    await expect(
      page.locator('[data-test="product-title"]').filter({ hasText: 'Mock Standard Hammer' }),
    ).toBeVisible();
    await expect(
      page.getByText(checkoutCartTestData.expected.removedToast).first(),
    ).toBeVisible();
    await expectTotals(page, checkoutCartTestData.expected.remainingAfterRemoval);

    expectMockEndpointCalled(
      state,
      'DELETE',
      `${cartPath}/product/prod-a`,
      200,
    );
    expect(getMockRequests(state, 'GET', cartPath).length).toBeGreaterThanOrEqual(2);
    await expectCartSafety(state);
  });

  test('CART-P-006 - Remove last item', async ({ page, context }) => {
    const state = await openCheckoutCart(
      page,
      context,
      cartOptions({ cart: checkoutCartTestData.singleItemCart }),
    );
    await expect(
      page.locator('[data-test="product-title"]').filter({ hasText: 'Mock Single Hammer' }),
    ).toBeVisible();

    const deleteResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === `${cartPath}/product/prod-c`,
    );
    await page.locator('table a.btn-danger').click();
    expect((await deleteResponse).ok()).toBe(true);

    await expect(page.getByText(checkoutCartTestData.expected.emptyCart)).toBeVisible();
    await expect(
      page.getByText(checkoutCartTestData.expected.removedToast).first(),
    ).toBeVisible();
    await expect(page.getByText('Mock Eco Plier')).toHaveCount(0);
    await expect(page.getByText('Mock Standard Hammer')).toHaveCount(0);
    await expect(page.getByText('Mock Single Hammer')).toHaveCount(0);
    await expect(page.locator('[data-test="cart-subtotal"]')).toHaveCount(0);
    await expect(page.locator('[data-test="cart-total"]')).toHaveCount(0);
    await expect(page.locator('[data-test="continue-shopping"]')).toHaveCount(0);
    await expect(page.locator('[data-test="proceed-1"]')).toHaveCount(0);

    expectMockEndpointCalled(state, 'DELETE', `${cartPath}/product/prod-c`, 200);
    expect(getMockRequests(state, 'GET', cartPath).length).toBeGreaterThanOrEqual(2);
    await expectCartSafety(state);
  });

  test('CART-P-007 - Continue shopping', async ({ page, context }) => {
    const state = await openCheckoutCart(
      page,
      context,
      cartOptions({
        catalog: {
          onProductsQuery: () => ({
            status: 200,
            body: checkoutPaginationTestData.pages.singlePage,
          }),
        },
      }),
    );
    await expectCartLoaded(page);

    await page.locator('[data-test="continue-shopping"]').click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Mock Single Page Product C')).toBeVisible();
    expectMockEndpointCalled(state, 'QUERY', '/products', 200);
    expectMockEndpointCalled(state, 'GET', '/brands', 200);
    expectMockEndpointCalled(state, 'GET', '/categories/tree', 200);
    expectMockEndpointCalled(state, 'GET', '/product-specs/names', 200);
    await expectCartSafety(state);
    expectNoMutationRequests(state);
  });

  test('CART-P-008 - Cart discount and total calculation', async ({ page, context }) => {
    const state = await openCheckoutCart(page, context, cartOptions());
    await expectCartLoaded(page);

    await expect(
      page.locator('[data-test="product-title"]').filter({ hasText: 'Mock Eco Plier' }),
    ).toBeVisible();
    const firstRow = cartRow(page, 'Mock Eco Plier');
    await expect(firstRow.locator('[data-test="product-price"]')).toHaveText('$20.00');
    await expect(firstRow.locator('[data-test="offer-price"]').first()).toHaveText('$18');
    await expect(firstRow.locator('[data-test="line-price"]')).toHaveText('$40.00');
    await expect(firstRow.locator('[data-test="offer-price"]').nth(1)).toHaveText('$36.00');
    await expect(page.getByText('Discount (10%)')).toBeVisible();
    await expect(page.getByText('Eco-Friendly Discount (5%)')).toBeVisible();
    await expectTotals(page, checkoutCartTestData.expected.discountedCart);
    expectMockEndpointCalled(state, 'GET', cartPath, 200);
    await expectCartSafety(state);
    expectNoMutationRequests(state);
  });

  test('CART-N-001 - Cart retrieval failure', async ({ page, context }) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

    const state = await openCheckoutCart(
      page,
      context,
      cartOptions({
        cartRetrievalResponse: {
          status: 503,
          body: { message: 'Cart unavailable' },
        },
      }),
    );

    await expect(page.locator('[data-test="language-select"]')).toBeVisible();
    await expect(page.locator('[data-test="nav-cart"]')).toHaveCount(0);
    await expect(page.getByText('Your cart is empty')).toHaveCount(0);
    await expect
      .poll(() => getMockRequests(state, 'GET', cartPath).some((request) => request.responseStatus === 503))
      .toBe(true);
    await expect
      .poll(() => consoleErrors.some((message) => message.includes("Cannot read properties of null ")))
      .toBe(true);

    await expect(page.getByText('Mock Eco Plier')).toHaveCount(0);
    await expect(page.locator('[data-test="cart-subtotal"]')).toHaveCount(0);
    await expect(page.locator('[data-test="cart-total"]')).toHaveCount(0);
    await expect(page.locator('[data-test="continue-shopping"]')).toHaveCount(0);
    await expect(page.locator('[data-test="proceed-1"]')).toHaveCount(0);
    expectMockEndpointCalled(state, 'GET', cartPath, 503);
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoMutationRequests(state);
    await expect.poll(() => state.pendingRequests).toBe(0);
  });

  test('CART-N-002 - Duplicate item removal failure', async ({ page, context }) => {
    const state = await openCheckoutCart(
      page,
      context,
      cartOptions({ duplicateRemoval: true }),
    );
    try {
      await expectCartLoaded(page);

      const removeLink = cartRow(page, 'Mock Eco Plier').locator('a.btn-danger');
      const itemDeletePath = `${cartPath}/product/prod-a`;
      await removeLink.click();
      await expect
        .poll(
          () => state.records.filter((record) => record.method === 'DELETE' && record.pathname === itemDeletePath).length,
        )
        .toBe(1);
      await expect
        .poll(
          () => state.records.find((record) => record.method === 'DELETE' && record.pathname === itemDeletePath)?.responseStatus ?? null,
        )
        .toBeNull();

      await removeLink.click();
      await expect.poll(() => state.records.filter((record) => record.method === 'DELETE' && record.pathname === itemDeletePath).map((record) => record.responseStatus).join(',')).toBe('200,404');
      await expect.poll(() => state.pendingRequests).toBe(0);

      await expect(
        page.locator('[data-test="product-title"]').filter({ hasText: 'Mock Standard Hammer' }),
      ).toBeVisible();
      await expect(
        page.getByText(checkoutCartTestData.expected.removedToast).first(),
      ).toBeVisible();
      await expectTotals(page, checkoutCartTestData.expected.remainingAfterRemoval);

      const deleteRequests = getMockRequests(state, 'DELETE', itemDeletePath);
      expect(deleteRequests).toHaveLength(2);
      expect(deleteRequests.map((request) => request.responseStatus)).toEqual([200, 404]);
      expect(getMockRequests(state, 'GET', cartPath).length).toBeGreaterThanOrEqual(2);
      await expectCartSafety(state);
    } finally {
      await state.releasePendingRequests();
      expectNoPendingApiRequests(state);
    }
  });
});
