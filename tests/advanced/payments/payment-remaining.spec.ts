import { expect, test, type Page } from '@playwright/test';
import {
  checkoutCartTestData,
  checkoutPaymentTestData,
} from '../../../test-data/checkout';
import {
  openGuestPaymentStep,
  type CheckoutMockOptions,
} from '../../../utils/checkoutMocks';
import { fulfillJson } from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Canonical Order 16 payment scenarios. The component flow is two-stage:
// first Finish click calls POST /payment/check and only flips internal
// state (showing payment-success-message / payment-error-message); a
// second Finish click then creates the invoice. All endpoints are
// intercepted locally after the checkout-mock handler is installed, so
// no real payment or invoice request can escape.

function paymentOptions(): CheckoutMockOptions {
  return {
    cartId: checkoutCartTestData.cartId,
    cart: checkoutCartTestData.discountedCart,
  };
}

interface PaymentMockCapture {
  checkBodies: unknown[];
  invoiceBodies: unknown[];
  cartDeleteBodies: unknown[];
}

async function registerPaymentMocks(
  page: Page,
  capture: PaymentMockCapture,
  options: {
    checkStatus: number;
    checkBody: unknown;
    invoiceStatus?: number;
    invoiceBody?: unknown;
  },
): Promise<void> {
  await page.route(`${apiOrigin}/payment/check`, async (route) => {
    capture.checkBodies.push(route.request().postDataJSON());
    await fulfillJson(route, options.checkStatus, options.checkBody);
  });
  await page.route(`${apiOrigin}/invoices/guest`, async (route) => {
    capture.invoiceBodies.push(route.request().postDataJSON());
    await fulfillJson(route, options.invoiceStatus ?? 200, options.invoiceBody ?? {
      invoice_number: 'INV-ORDER16-PAY',
    });
  });
  await page.route(
    `${apiOrigin}/carts/${checkoutCartTestData.cartId}`,
    async (route) => {
      if (route.request().method() === 'DELETE') {
        capture.cartDeleteBodies.push(route.request().postDataJSON());
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await route.continue();
    },
  );
}

test.describe('P0 advanced payment scenarios', () => {
  test('PAY-P-001 | Cash on delivery', async ({ page, context }) => {
    const capture: PaymentMockCapture = { checkBodies: [], invoiceBodies: [], cartDeleteBodies: [] };
    await openGuestPaymentStep(page, context, paymentOptions());
    await registerPaymentMocks(page, capture, {
      checkStatus: 200,
      checkBody: { message: 'Payment validated.' },
    });

    await page.locator('[data-test="payment-method"]').selectOption('cash-on-delivery');
    await expect(page.locator('[data-test="finish"]')).toBeEnabled();

    await page.locator('[data-test="finish"]').click();
    await expect(page.locator('[data-test="payment-success-message"]')).toHaveText(
      'Payment validated.',
    );
    expect(capture.checkBodies).toEqual([
      { payment_method: 'cash-on-delivery', payment_details: {} },
    ]);

    await page.locator('[data-test="finish"]').click();
    await expect(page.locator('#order-confirmation')).toContainText('INV-ORDER16-PAY');
    expect(capture.invoiceBodies).toHaveLength(1);
    expect(capture.invoiceBodies[0]).toMatchObject({
      payment_method: 'cash-on-delivery',
      cart_id: checkoutCartTestData.cartId,
    });
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('cart_id')))
      .toBeNull();
  });

  test('PAY-N-007 | Payment endpoint rejects', async ({ page, context }) => {
    const capture: PaymentMockCapture = { checkBodies: [], invoiceBodies: [], cartDeleteBodies: [] };
    await openGuestPaymentStep(page, context, paymentOptions());
    await registerPaymentMocks(page, capture, {
      checkStatus: 400,
      checkBody: { error: 'Card declined by mock issuer.' },
    });

    await page.locator('[data-test="payment-method"]').selectOption('credit-card');
    const card = checkoutPaymentTestData.creditCard.valid;
    await page.locator('[data-test="credit_card_number"]').fill(card.cardNumber);
    await page.locator('[data-test="expiration_date"]').fill(card.futureExpiration);
    await page.locator('[data-test="cvv"]').fill(card.cvv);
    await page.locator('[data-test="card_holder_name"]').fill(card.cardHolder);

    await page.locator('[data-test="finish"]').click();
    await expect(page.locator('[data-test="payment-error-message"]')).toHaveText(
      'Card declined by mock issuer.',
    );
    await expect(page.locator('#order-confirmation')).toHaveCount(0);
    expect(capture.invoiceBodies).toHaveLength(0);
    expect(capture.checkBodies).toHaveLength(1);
  });

  test('PAY-N-008 | Invoice API failure after payment', async ({ page, context }) => {
    const capture: PaymentMockCapture = { checkBodies: [], invoiceBodies: [], cartDeleteBodies: [] };
    await openGuestPaymentStep(page, context, paymentOptions());
    await registerPaymentMocks(page, capture, {
      checkStatus: 200,
      checkBody: { message: 'Payment validated.' },
      invoiceStatus: 500,
      invoiceBody: { message: 'Invoice service unavailable' },
    });

    await page.locator('[data-test="payment-method"]').selectOption('cash-on-delivery');
    await page.locator('[data-test="finish"]').click();
    await expect(page.locator('[data-test="payment-success-message"]')).toHaveText(
      'Payment validated.',
    );

    await page.locator('[data-test="finish"]').click();
    await expect.poll(() => capture.invoiceBodies.length).toBe(1);
    // The component swallows the invoice error silently: no confirmation
    // is shown and the payment form remains usable.
    await expect(page.locator('#order-confirmation')).toHaveCount(0);
    await expect(page.locator('[data-test="payment-method"]')).toBeVisible();
    expect(capture.cartDeleteBodies).toHaveLength(0);
  });
});
