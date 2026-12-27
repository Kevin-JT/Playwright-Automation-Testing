import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  checkoutCartTestData,
  checkoutPaymentTestData,
} from '../../../test-data/checkout';
import {
  openGuestPaymentStep,
  type CheckoutMockOptions,
} from '../../../utils/checkoutMocks';
import {
  expectNoBlockedMutations,
  fulfillJson,
  installFailClosedGuard,
  mockCurrentUser,
  mockJwt,
  mockUserProfile,
  seedAuthToken,
} from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Canonical Order 16 order/invoice scenarios. ORD-P-001 exercises the real
// two-stage finish flow with a bank-transfer payment; ORD-P-002 / ORD-N-001
// exercise the authenticated invoice-detail PDF polling/download contract.
// All payment, invoice, and cart-clearing requests are intercepted locally.

const mockInvoice = {
  id: 'inv-1',
  invoice_number: 'INV-ORDER16-1',
  billing_street: '10 Mock Avenue',
  billing_city: 'Mock City',
  billing_state: 'Mock State',
  billing_country: 'US',
  billing_postal_code: '12345',
  invoice_date: '2026-01-15',
  created_at: '2026-01-15T00:00:00.000Z',
  subtotal: 20,
  total: 18,
  status: 'COMPLETED',
  status_message: '',
  additional_discount_percentage: 10,
  additional_discount_amount: 2,
  eco_discount_percentage: 0,
  eco_discount_amount: 0,
  payment: { payment_method: 'cash-on-delivery', payment_details: {} },
  invoicelines: [
    {
      id: 1,
      product_id: 'prod-1',
      product_name: 'Mock Order Product',
      quantity: 1,
      unit_price: 20,
      discount_percentage: 0,
      discounted_price: 20,
    },
  ],
};

function paymentOptions(): CheckoutMockOptions {
  return {
    cartId: checkoutCartTestData.cartId,
    cart: checkoutCartTestData.discountedCart,
  };
}

test.describe('P0 advanced order scenarios', () => {
  test('ORD-P-001 | Complete checkout', async ({ page, context }) => {
    await openGuestPaymentStep(page, context, paymentOptions());

    const invoiceBodies: unknown[] = [];
    let cartDeleted = false;
    await page.route(`${apiOrigin}/payment/check`, async (route) => {
      await fulfillJson(route, 200, { message: 'Payment validated.' });
    });
    await page.route(`${apiOrigin}/invoices/guest`, async (route) => {
      invoiceBodies.push(route.request().postDataJSON());
      await fulfillJson(route, 200, { invoice_number: 'INV-ORDER16-ORD' });
    });
    await page.route(
      `${apiOrigin}/carts/${checkoutCartTestData.cartId}`,
      async (route) => {
        if (route.request().method() === 'DELETE') {
          cartDeleted = true;
          await fulfillJson(route, 200, { success: true });
          return;
        }
        await route.continue();
      },
    );

    await page.locator('[data-test="payment-method"]').selectOption('bank-transfer');
    const bank = checkoutPaymentTestData.bankTransfer.valid;
    await page.locator('[data-test="bank_name"]').fill(bank.bankName);
    await page.locator('[data-test="account_name"]').fill(bank.accountName);
    await page.locator('[data-test="account_number"]').fill(bank.accountNumber);

    await page.locator('[data-test="finish"]').click();
    await expect(page.locator('[data-test="payment-success-message"]')).toBeVisible();
    await page.locator('[data-test="finish"]').click();

    await expect(page.locator('#order-confirmation')).toContainText('INV-ORDER16-ORD');
    expect(invoiceBodies).toHaveLength(1);
    expect(invoiceBodies[0]).toMatchObject({
      payment_method: 'bank-transfer',
      payment_details: {
        bank_name: bank.bankName,
        account_name: bank.accountName,
        account_number: bank.accountNumber,
      },
      cart_id: checkoutCartTestData.cartId,
    });
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('cart_id')))
      .toBeNull();
    expect(cartDeleted).toBe(true);
  });

  test('ORD-P-002 | Download ready invoice', async ({ page, context }) => {
    const blocked = await installFailClosedGuard(page);
    const userToken = mockJwt('user');
    await seedAuthToken(context, userToken);
    await mockCurrentUser(page, mockUserProfile, userToken);
    await page.route(`${apiOrigin}/invoices/inv-1`, async (route) => {
      await fulfillJson(route, 200, mockInvoice);
    });
    await page.route(
      `${apiOrigin}/invoices/INV-ORDER16-1/download-pdf-status`,
      async (route) => {
        await fulfillJson(route, 200, { status: 'COMPLETED' });
      },
    );
    await page.route(
      `${apiOrigin}/invoices/INV-ORDER16-1/download-pdf`,
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/pdf',
          headers: {
            'content-disposition': 'attachment; filename="INV-ORDER16-1.pdf"',
          },
          body: '%PDF-1.4 order16-synthetic-invoice',
        });
      },
    );

    await page.goto('/account/invoices/inv-1');
    await expect(page.locator('[data-test="invoice-number"]')).toHaveValue('INV-ORDER16-1');
    await expect(page.locator('[data-test="download-invoice"]')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-test="download-invoice"]').click();
    const download = await downloadPromise;
    // The component builds a Blob from the response and downloads it as
    // 'invoice.pdf' when its Content-Disposition filename parse yields
    // nothing (observed with the locally fulfilled PDF response).
    expect(download.suggestedFilename()).toBe('invoice.pdf');
    const path = await download.path();
    expect(path).toBeTruthy();
    expect(readFileSync(path as string, 'utf8')).toContain('%PDF-1.4');
    expectNoBlockedMutations(blocked);
  });

  test('ORD-N-001 | PDF generation failure', async ({ page, context }) => {
    const blocked = await installFailClosedGuard(page);
    const userToken = mockJwt('user');
    await seedAuthToken(context, userToken);
    await mockCurrentUser(page, mockUserProfile, userToken);
    await page.route(`${apiOrigin}/invoices/inv-1`, async (route) => {
      await fulfillJson(route, 200, mockInvoice);
    });
    await page.route(
      `${apiOrigin}/invoices/INV-ORDER16-1/download-pdf-status`,
      async (route) => {
        await fulfillJson(route, 200, { status: 'COMPLETED' });
      },
    );
    await page.route(
      `${apiOrigin}/invoices/INV-ORDER16-1/download-pdf`,
      async (route) => {
        await fulfillJson(route, 500, { message: 'PDF generation failed' });
      },
    );

    await page.goto('/account/invoices/inv-1');
    await expect(page.locator('[data-test="download-invoice"]')).toBeEnabled();
    await page.locator('[data-test="download-invoice"]').click();

    await expect(page.getByText('Document not created. Try again later.')).toBeVisible();
    // The page remains usable: the download control stays enabled for retry.
    await expect(page.locator('[data-test="download-invoice"]')).toBeEnabled();
    expectNoBlockedMutations(blocked);
  });
});
