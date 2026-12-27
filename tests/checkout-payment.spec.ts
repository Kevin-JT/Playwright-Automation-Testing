import { expect, test, type Page } from '@playwright/test';
import {
  checkoutCartTestData,
  checkoutPaymentTestData,
  checkoutAddressTestData,
} from '../test-data/checkout';
import {
  checkoutGuestTestData,
} from '../test-data/checkout';
import {
  expectNoCartDeletionRequests,
  expectNoInvoiceEndpointRequests,
  expectNoMutationRequests,
  expectNoPaymentEndpointRequests,
  expectNoProhibitedApiRequests,
  expectNoUnexpectedApiRequests,
  expectNoPendingApiRequests,
  getMockRequests,
  openGuestPaymentStep,
  type CheckoutMockOptions,
} from '../utils/checkoutMocks';

const { expectedErrors, methods } = checkoutPaymentTestData;

function paymentOptions(
  overrides: Partial<CheckoutMockOptions> = {},
): CheckoutMockOptions {
  return {
    cartId: checkoutCartTestData.cartId,
    cart: checkoutCartTestData.discountedCart,
    ...overrides,
  };
}

test.describe('P0 mocked checkout payment validation', () => {
  test('PAY-P-002 - Valid bank transfer details', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());

    await page.locator('[data-test="payment-method"]').selectOption(methods.bankTransfer);
    const bank = checkoutPaymentTestData.bankTransfer.valid;

    await page.locator('[data-test="bank_name"]').fill(bank.bankName);
    await page.locator('[data-test="account_name"]').fill(bank.accountName);
    await page.locator('[data-test="account_number"]').fill(bank.accountNumber);

    expect(page.locator('[data-test="bank_name"]')).toHaveClass(/ng-valid/);
    expect(page.locator('[data-test="account_name"]')).toHaveClass(/ng-valid/);
    expect(page.locator('[data-test="account_number"]')).toHaveClass(/ng-valid/);
    expect(page.locator('app-payment .alert-danger')).toHaveCount(0);
    expect(page.locator('[data-test="finish"]')).toBeEnabled();
    expect(
      getMockRequests(state, 'GET', `/carts/${checkoutCartTestData.cartId}`).length,
    ).toBeGreaterThanOrEqual(2);
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-P-003 - Valid gift card shape', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());

    await page.locator('[data-test="payment-method"]').selectOption(methods.giftCard);
    const gift = checkoutPaymentTestData.giftCard.valid;
    await page.locator('[data-test="gift_card_number"]').fill(gift.cardNumber);
    await page.locator('[data-test="validation_code"]').fill(gift.validationCode);

    expect(page.locator('[data-test="gift_card_number"]')).toHaveValue(gift.cardNumber);
    expect(page.locator('[data-test="validation_code"]')).toHaveValue(gift.validationCode);
    expect(page.locator('[data-test="gift_card_number"]')).toHaveAttribute('maxlength', '16');
    expect(page.locator('[data-test="validation_code"]')).toHaveAttribute('maxlength', '4');
    expect(page.locator('[data-test="gift_card_number"]')).toHaveClass(/ng-valid/);
    expect(page.locator('[data-test="validation_code"]')).toHaveClass(/ng-valid/);
    expect(page.locator('app-payment .alert-danger')).toHaveCount(0);
    expect(page.locator('[data-test="finish"]')).toBeEnabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-P-004 - Valid credit card shape', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());

    await page.locator('[data-test="payment-method"]').selectOption(methods.creditCard);
    const card = checkoutPaymentTestData.creditCard.valid;
    await page.locator('[data-test="credit_card_number"]').fill(card.cardNumber);
    await page.locator('[data-test="expiration_date"]').fill(card.futureExpiration);
    await page.locator('[data-test="cvv"]').fill(card.cvv);
    await page.locator('[data-test="card_holder_name"]').fill(card.cardHolder);

    for (const selector of [
      'credit_card_number',
      'expiration_date',
      'cvv',
      'card_holder_name',
    ]) {
      expect(page.locator(`[data-test="${selector}"]`)).toHaveClass(/ng-valid/);
    }
    expect(page.locator('app-payment .alert-danger')).toHaveCount(0);
    expect(page.locator('[data-test="finish"]')).toBeEnabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-P-005 - Valid BNPL installment choice', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());

    await page.locator('[data-test="payment-method"]').selectOption(methods.buyNowPayLater);
    const installments = page.locator('[data-test="monthly_installments"]');
    await expect(installments).toBeVisible();
    expect(
      await installments
        .locator('option')
        .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)),
    ).toEqual(['', '3', '6', '9', '12']);

    for (const value of ['3', '6', '9', '12']) {
      await installments.selectOption(value);
      await expect(installments).toHaveValue(value);
      expect(installments).toHaveClass(/ng-valid/);
      expect(page.locator('app-payment .alert-danger')).toHaveCount(0);
      await expect(page.locator('[data-test="finish"]')).toBeEnabled();
    }
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-P-006 - Current-month expiration accepted', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const currentExpiration = `${month}/${now.getFullYear()}`;

    await page.locator('[data-test="payment-method"]').selectOption(methods.creditCard);
    const card = checkoutPaymentTestData.creditCard.valid;
    await page.locator('[data-test="credit_card_number"]').fill(card.cardNumber);
    await page.locator('[data-test="expiration_date"]').fill(currentExpiration);
    await page.locator('[data-test="cvv"]').fill(card.cvv);
    await page.locator('[data-test="card_holder_name"]').fill(card.cardHolder);

    expect(page.locator('[data-test="expiration_date"]')).toHaveValue(currentExpiration);
    expect(page.locator('[data-test="expiration_date"]')).toHaveClass(/ng-valid/);
    for (const selector of ['credit_card_number', 'cvv', 'card_holder_name']) {
      expect(page.locator(`[data-test="${selector}"]`)).toHaveClass(/ng-valid/);
    }
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-N-001 - No payment method selected', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    const paymentMethod = page.locator('[data-test="payment-method"]');
    const finish = page.locator('[data-test="finish"]');

    expect(paymentMethod).toHaveValue('');
    expect(paymentMethod).toHaveClass(/ng-invalid/);
    expect(finish).toBeDisabled();
    expect(page.locator('app-payment .alert-danger')).toHaveCount(0);

    await paymentMethod.focus();
    await page.keyboard.press('Tab');
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.paymentMethodRequired }),
    ).toBeVisible();
    expect(paymentMethod).toHaveValue('');
    expect(finish).toBeDisabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-N-002 - Invalid bank fields', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    await page.locator('[data-test="payment-method"]').selectOption(methods.bankTransfer);
    const invalid = checkoutPaymentTestData.bankTransfer.invalid;

    await page.locator('[data-test="bank_name"]').fill(invalid.bankName);
    expect(page.locator('[data-test="bank_name"]')).toHaveClass(/ng-invalid/);
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.bankName }),
    ).toBeVisible();

    await page.locator('[data-test="account_name"]').fill(invalid.accountName);
    expect(page.locator('[data-test="account_name"]')).toHaveClass(/ng-invalid/);
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.accountName }),
    ).toBeVisible();

    await page.locator('[data-test="account_number"]').fill(invalid.accountNumber);
    expect(page.locator('[data-test="account_number"]')).toHaveClass(/ng-invalid/);
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.accountNumber }),
    ).toBeVisible();

    expect(page.locator('app-payment .alert-danger')).toHaveCount(3);
    expect(page.locator('[data-test="finish"]')).toBeDisabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-N-003 - Gift card boundary lengths and maxlength truncation', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    await page.locator('[data-test="payment-method"]').selectOption(methods.giftCard);
    const giftNumber = page.locator('[data-test="gift_card_number"]');
    const validationCode = page.locator('[data-test="validation_code"]');
    const invalid = checkoutPaymentTestData.giftCard.invalid;
    const overlong = checkoutPaymentTestData.giftCard.overlong;
    const valid = checkoutPaymentTestData.giftCard.valid;

    await page.locator('[data-test="gift_card_number"]').fill(invalid.cardNumber);
    await page.locator('[data-test="validation_code"]').fill(invalid.validationCode);
    expect(giftNumber).toHaveClass(/ng-invalid/);
    expect(validationCode).toHaveClass(/ng-invalid/);
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.giftCardNumber }),
    ).toBeVisible();
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.validationCode }),
    ).toBeVisible();
    expect(page.locator('app-payment .alert-danger')).toHaveCount(2);
    expect(page.locator('[data-test="finish"]')).toBeDisabled();

    await giftNumber.fill(overlong.cardNumber);
    await validationCode.fill(overlong.validationCode);
    expect(giftNumber).toHaveValue(valid.cardNumber);
    expect(validationCode).toHaveValue(valid.validationCode);
    expect(giftNumber).toHaveClass(/ng-valid/);
    expect(validationCode).toHaveClass(/ng-valid/);

    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-N-004 - Invalid card format', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    await page.locator('[data-test="payment-method"]').selectOption(methods.creditCard);
    const invalid = checkoutPaymentTestData.creditCard.invalid;

    await page.locator('[data-test="credit_card_number"]').fill(invalid.cardNumber);
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.cardNumber }),
    ).toBeVisible();
    expect(page.locator('[data-test="credit_card_number"]')).toHaveClass(/ng-invalid/);

    await page.locator('[data-test="expiration_date"]').fill(invalid.malformedExpiration);
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.cardDateFormat }),
    ).toBeVisible();
    expect(page.locator('[data-test="expiration_date"]')).toHaveClass(/ng-invalid/);

    await page.locator('[data-test="cvv"]').fill(invalid.cvv);
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.cardCvv }),
    ).toBeVisible();
    expect(page.locator('[data-test="cvv"]')).toHaveClass(/ng-invalid/);

    await page.locator('[data-test="card_holder_name"]').fill(invalid.cardHolder);
    expect(page.locator('[data-test="card_holder_name"]')).toHaveClass(/ng-invalid/);

    const alerts = page.locator('app-payment .alert-danger');
    expect(alerts).toHaveCount(4);
    expect(alerts.nth(3)).toHaveText('');
    expect(page.locator('[data-test="finish"]')).toBeDisabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-N-005 - Past expiration month rejected', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    await page.locator('[data-test="payment-method"]').selectOption(methods.creditCard);
    const card = checkoutPaymentTestData.creditCard.valid;
    const expiredExpiration = checkoutPaymentTestData.creditCard.expiredExpiration;

    await page.locator('[data-test="credit_card_number"]').fill(card.cardNumber);
    await page.locator('[data-test="expiration_date"]').fill(expiredExpiration);
    await page.locator('[data-test="cvv"]').fill(card.cvv);
    await page.locator('[data-test="card_holder_name"]').fill(card.cardHolder);

    expect(page.locator('[data-test="expiration_date"]')).toHaveClass(/ng-invalid/);
    for (const selector of ['credit_card_number', 'cvv', 'card_holder_name']) {
      expect(page.locator(`[data-test="${selector}"]`)).toHaveClass(/ng-valid/);
    }
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.cardDatePast }),
    ).toBeVisible();
    expect(page.locator('app-payment .alert-danger')).toHaveCount(1);
    expect(page.locator('[data-test="finish"]')).toBeDisabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-N-006 - No BNPL installment selected', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    await page.locator('[data-test="payment-method"]').selectOption(methods.buyNowPayLater);
    const installments = page.locator('[data-test="monthly_installments"]');
    const finish = page.locator('[data-test="finish"]');

    expect(installments).toHaveValue('');
    expect(installments).toHaveClass(/ng-invalid/);
    expect(finish).toBeDisabled();
    expect(page.locator('app-payment .alert-danger')).toHaveCount(0);

    await installments.focus();
    await page.keyboard.press('Tab');
    expect(
      page.locator('app-payment .alert-danger').filter({ hasText: expectedErrors.bnplRequired }),
    ).toBeVisible();
    expect(installments).toHaveValue('');
    expect(finish).toBeDisabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });

  test('PAY-N-009 - Empty credit card fields leave form valid', async ({
    page,
    context,
  }) => {
    const state = await openGuestPaymentStep(page, context, paymentOptions());
    await page.locator('[data-test="payment-method"]').selectOption(methods.creditCard);

    for (const selector of [
      'credit_card_number',
      'expiration_date',
      'cvv',
      'card_holder_name',
    ]) {
      const input = page.locator(`[data-test="${selector}"]`);
      expect(input).toHaveValue('');
      expect(input).toHaveClass(/ng-valid/);
    }
    expect(page.locator('app-payment form')).toHaveClass(/ng-valid/);
    expect(page.locator('app-payment .alert-danger')).toHaveCount(0);
    expect(page.locator('[data-test="finish"]')).toBeEnabled();
    expectNoProhibitedApiRequests(state);
    expectNoUnexpectedApiRequests(state);
    expectNoPendingApiRequests(state);
  });
});