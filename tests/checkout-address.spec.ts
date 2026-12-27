import { expect, test, type Page } from '@playwright/test';
import {
  checkoutAddressTestData,
  checkoutCartTestData,
} from '../test-data/checkout';
import {
  expectNoMutationRequests,
  expectNoPendingApiRequests,
  expectNoProhibitedApiRequests,
  expectNoUnexpectedApiRequests,
  fillGuestAddressCoreFields,
  openGuestAddressStep,
  type CheckoutMockOptions,
  type CheckoutMockState,
  type MockHttpResponse,
} from '../utils/checkoutMocks';

function addressOptions(
  overrides: Partial<CheckoutMockOptions> = {},
): CheckoutMockOptions {
  return {
    cartId: checkoutCartTestData.cartId,
    cart: checkoutCartTestData.discountedCart,
    ...overrides,
  };
}

function lookupAttempts(state: CheckoutMockState) {
  return state.records.filter(
    (record) => record.kind === 'postcode-lookup',
  );
}

async function expectLookupRequests(
  state: CheckoutMockState,
  expected: Array<{
    country?: string;
    postcode: string;
    houseNumber: string;
    status: number;
  }>,
): Promise<void> {
  await expect
    .poll(() => {
      const attempts = lookupAttempts(state);
      return (
        attempts.length === expected.length &&
        attempts.every(
          (attempt, index) =>
            attempt.fulfilledLocally &&
            attempt.responseStatus === expected[index].status,
        )
      );
    })
    .toBe(true);
  await expect.poll(() => state.pendingRequests).toBe(0);

  const attempts = lookupAttempts(state);
  expect(attempts).toHaveLength(expected.length);
  attempts.forEach((request, index) => {
    const target = expected[index];
    expect(request.method).toBe('GET');
    expect(request.pathname).toBe('/postcode-lookup');
    expect(request.fulfilledLocally).toBe(true);
    expect(request.responseStatus).toBe(target.status);
    expect(request.query).toEqual({
      country: target.country ?? checkoutAddressTestData.validAddress.country,
      postcode: target.postcode,
      house_number: target.houseNumber,
    });
  });
}

async function expectAddressFields(
  page: Page,
  values: {
    street: string;
    city: string;
    state: string;
  },
): Promise<void> {
  await expect(page.locator('[data-test="street"]')).toHaveValue(values.street);
  await expect(page.locator('[data-test="city"]')).toHaveValue(values.city);
  await expect(page.locator('[data-test="state"]')).toHaveValue(values.state);
}

function expectAddressSafety(state: CheckoutMockState): void {
  expectNoProhibitedApiRequests(state);
  expectNoUnexpectedApiRequests(state);
  expectNoMutationRequests(state);
  expectNoPendingApiRequests(state);
}

test.describe('P0 mocked checkout guest address', () => {
  test('ADD-P-002 - Valid guest address', async ({ page, context }) => {
    const state = await openGuestAddressStep(
      page,
      context,
      addressOptions({
        postcodeLookup: () => ({
          status: 200,
          body: checkoutAddressTestData.lookupSuccess,
        }),
      }),
    );

    const address = checkoutAddressTestData.validAddress;
    const expectedLookup = {
      postcode: address.postalCode,
      houseNumber: address.houseNumber,
      status: 200,
    };
    await fillGuestAddressCoreFields(page, address);
    await expectLookupRequests(state, [expectedLookup, expectedLookup]);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expect(page.locator('[data-test="postcode-lookup-error"]')).toHaveCount(0);
    await expectAddressFields(page, address);

    for (const field of [
      'country',
      'postal_code',
      'house_number',
      'street',
      'city',
      'state',
    ]) {
      await expect(page.locator(`[data-test="${field}"]`)).toHaveClass(/ng-valid/);
    }
    await expect(page.locator('[data-test="proceed-3"]')).toBeEnabled();
    expectAddressSafety(state);
  });

  test('ADD-P-003 - Postcode lookup success', async ({ page, context }) => {
    let resolveLookup!: (response: MockHttpResponse) => void;
    let lookupResolved = false;
    const lookupResponse = new Promise<MockHttpResponse>((resolve) => {
      resolveLookup = resolve;
    });
    const resolveLookupOnce = (response: MockHttpResponse): void => {
      if (!lookupResolved) {
        lookupResolved = true;
        resolveLookup(response);
      }
    };
    let state: CheckoutMockState | undefined;
    try {
      state = await openGuestAddressStep(
        page,
        context,
        addressOptions({ postcodeLookup: () => lookupResponse }),
      );

      const address = checkoutAddressTestData.validAddress;
      const expectedLookup = {
        postcode: address.postalCode,
        houseNumber: address.houseNumber,
        status: 200,
      };
      await fillGuestAddressCoreFields(page, address);

      await expect(
        page.locator('[data-test="postcode-lookup-loading"]'),
      ).toBeVisible();
      await expect(page.locator('[data-test="proceed-3"]')).toBeDisabled();
      await expect(page.locator('[data-test="street"]')).toHaveValue('');
      await expect
        .poll(() => lookupAttempts(state!).length)
        .toBe(2);
      expect(
        lookupAttempts(state!).every((request) => !request.fulfilledLocally),
      ).toBe(true);

      resolveLookupOnce({
        status: 200,
        body: checkoutAddressTestData.lookupSuccess,
      });

      await expectLookupRequests(state, [expectedLookup, expectedLookup]);
      await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
      await expect(page.locator('[data-test="postcode-lookup-error"]')).toHaveCount(0);
      await expectAddressFields(page, address);
      await expect(page.locator('[data-test="street"]')).toHaveClass(/ng-valid/);
      await expect(page.locator('[data-test="city"]')).toHaveClass(/ng-valid/);
      await expect(page.locator('[data-test="state"]')).toHaveClass(/ng-valid/);
      await expect(page.locator('[data-test="proceed-3"]')).toBeEnabled();
      expectAddressSafety(state);
    } finally {
      resolveLookupOnce({
        status: 503,
        body: { message: 'Deferred mock lookup released during cleanup' },
      });
      if (state) {
        await state.releasePendingRequests();
        await expect.poll(() => state!.pendingRequests).toBe(0);
      }
    }
  });

  test('ADD-P-004 - Postcode lookup error recovers after correction', async ({
    page,
    context,
  }) => {
    const invalidPostcode = '00000';
    const state = await openGuestAddressStep(
      page,
      context,
      addressOptions({
        postcodeLookup: (query) =>
          query.postcode === invalidPostcode
            ? {
                status: checkoutAddressTestData.lookupFailure.status,
                body: checkoutAddressTestData.lookupFailure.body,
              }
            : {
                status: 200,
                body: checkoutAddressTestData.lookupSuccess,
              },
      }),
    );

    const address = checkoutAddressTestData.validAddress;
    const invalidLookup = {
      postcode: invalidPostcode,
      houseNumber: address.houseNumber,
      status: checkoutAddressTestData.lookupFailure.status,
    };
    const validLookup = {
      postcode: address.postalCode,
      houseNumber: address.houseNumber,
      status: 200,
    };
    const lookupError = page.locator('[data-test="postcode-lookup-error"]');

    await fillGuestAddressCoreFields(page, {
      country: address.country,
      postalCode: invalidPostcode,
      houseNumber: address.houseNumber,
    });

    await expect(lookupError).toBeVisible();
    await expect(lookupError).toHaveText(
      checkoutAddressTestData.lookupFailure.body.message,
    );
    await expectLookupRequests(state, [invalidLookup, invalidLookup]);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expect(page.locator('[data-test="street"]')).toHaveValue('');
    await expect(page.locator('[data-test="city"]')).toHaveValue('');
    await expect(page.locator('[data-test="state"]')).toHaveValue('');
    await expect(page.locator('[data-test="proceed-3"]')).toBeDisabled();

    await page.locator('[data-test="postal_code"]').fill(address.postalCode);

    await expectLookupRequests(state, [
      invalidLookup,
      invalidLookup,
      validLookup,
    ]);
    await expect(lookupError).toHaveCount(0);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expectAddressFields(page, address);
    await expect(page.locator('[data-test="proceed-3"]')).toBeEnabled();
    expectAddressSafety(state);
  });

  test('ADD-N-001 - Required address fields empty', async ({ page, context }) => {
    const state = await openGuestAddressStep(page, context, addressOptions());

    const country = page.locator('[data-test="country"]');
    await expect(country).toHaveValue('');
    await expect(page.locator('[data-test="postal_code"]')).toHaveValue('');
    await expect(page.locator('[data-test="house_number"]')).toHaveValue('');
    await expect(page.locator('[data-test="street"]')).toHaveValue('');
    await expect(page.locator('[data-test="city"]')).toHaveValue('');
    await expect(page.locator('[data-test="state"]')).toHaveValue('');

    for (const field of [
      'country',
      'postal_code',
      'house_number',
      'street',
      'city',
      'state',
    ]) {
      await expect(page.locator(`[data-test="${field}"]`)).toHaveClass(/ng-invalid/);
    }
    await expect(page.locator('[data-test="proceed-3"]')).toBeDisabled();

    await expect(page.locator('app-address .is-invalid')).toHaveCount(0);
    await expect(
      page.locator(
        'app-address .invalid-feedback, app-address .text-danger, app-address .alert-danger',
      ),
    ).toHaveCount(0);
    await expectLookupRequests(state, []);
    expectAddressSafety(state);
  });

  test('ADD-N-002 - Address field boundary maximum', async ({
    page,
    context,
  }) => {
    const { boundary } = checkoutAddressTestData;
    const state = await openGuestAddressStep(
      page,
      context,
      addressOptions({
        postcodeLookup: () => ({
          status: 200,
          body: boundary.lookupSuccess,
        }),
      }),
    );

    const country = page.locator('[data-test="country"]');
    expect(await country.evaluate((element) => element.tagName)).toBe('SELECT');

    const maxLookup = {
      country: boundary.max.country,
      postcode: boundary.max.postalCode,
      houseNumber: boundary.max.houseNumber,
      status: 200,
    };
    await fillGuestAddressCoreFields(page, {
      country: boundary.max.country,
      postalCode: boundary.max.postalCode,
      houseNumber: boundary.max.houseNumber,
    });
    await expectLookupRequests(state, [maxLookup, maxLookup]);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expect(page.locator('[data-test="postcode-lookup-error"]')).toHaveCount(0);
    await expectAddressFields(page, boundary.max);

    for (const field of [
      'country',
      'postal_code',
      'house_number',
      'street',
      'city',
      'state',
    ]) {
      await expect(page.locator(`[data-test="${field}"]`)).toHaveClass(/ng-valid/);
    }
    const proceed = page.locator('[data-test="proceed-3"]');
    await expect(proceed).toBeEnabled();

    for (const overlongField of [
      { selector: 'street', value: boundary.over.street },
      { selector: 'city', value: boundary.over.city },
      { selector: 'state', value: boundary.over.state },
    ]) {
      const input = page.locator(`[data-test="${overlongField.selector}"]`);
      expect(await input.getAttribute('maxlength')).toBeNull();

      await input.fill(overlongField.value);
      await expect(input).toHaveValue(overlongField.value);
      await expect(input).toHaveClass(/ng-invalid/);
      await expect(proceed).toBeDisabled();

      const restoredValue = boundary.max[
        overlongField.selector as 'street' | 'city' | 'state'
      ];
      await input.fill(restoredValue);
      await expect(input).toHaveValue(restoredValue);
      await expect(input).toHaveClass(/ng-valid/);
      await expect(proceed).toBeEnabled();
      expect(lookupAttempts(state)).toHaveLength(2);
      await expect.poll(() => state.pendingRequests).toBe(0);
    }

    const postalCodeInput = page.locator('[data-test="postal_code"]');
    expect(await postalCodeInput.getAttribute('maxlength')).toBeNull();
    await postalCodeInput.fill(boundary.over.postalCode);
    await expect(postalCodeInput).toHaveValue(boundary.over.postalCode);
    await expect(postalCodeInput).toHaveClass(/ng-invalid/);
    await expect(proceed).toBeDisabled();
    await expectLookupRequests(state, [
      maxLookup,
      maxLookup,
      {
        ...maxLookup,
        postcode: boundary.over.postalCode,
      },
    ]);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expect(postalCodeInput).toHaveValue(boundary.over.postalCode);
    await expect(postalCodeInput).toHaveClass(/ng-invalid/);
    await expect(proceed).toBeDisabled();

    await postalCodeInput.fill(boundary.max.postalCode);
    await expect(postalCodeInput).toHaveValue(boundary.max.postalCode);
    await expect(postalCodeInput).toHaveClass(/ng-valid/);
    await expect(proceed).toBeEnabled();
    await expectLookupRequests(state, [
      maxLookup,
      maxLookup,
      {
        ...maxLookup,
        postcode: boundary.over.postalCode,
      },
      {
        ...maxLookup,
        postcode: boundary.max.postalCode,
      },
    ]);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expect(postalCodeInput).toHaveValue(boundary.max.postalCode);
    await expect(postalCodeInput).toHaveClass(/ng-valid/);
    await expect(proceed).toBeEnabled();

    const houseNumberInput = page.locator('[data-test="house_number"]');
    expect(await houseNumberInput.getAttribute('maxlength')).toBeNull();
    await houseNumberInput.fill(boundary.over.houseNumber);
    await expect(houseNumberInput).toHaveValue(boundary.over.houseNumber);
    await expect(houseNumberInput).toHaveClass(/ng-invalid/);
    await expect(proceed).toBeDisabled();
    await expectLookupRequests(state, [
      maxLookup,
      maxLookup,
      {
        ...maxLookup,
        postcode: boundary.over.postalCode,
      },
      {
        ...maxLookup,
        postcode: boundary.max.postalCode,
      },
      {
        ...maxLookup,
        houseNumber: boundary.over.houseNumber,
      },
    ]);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expect(houseNumberInput).toHaveValue(boundary.over.houseNumber);
    await expect(houseNumberInput).toHaveClass(/ng-invalid/);
    await expect(proceed).toBeDisabled();

    await expect(country).toHaveValue(boundary.max.country);
    await expect(country).toHaveClass(/ng-valid/);
    await expect.poll(() => state.pendingRequests).toBe(0);
    expectAddressSafety(state);
  });

  test('ADD-N-003 - Postcode lookup failure', async ({ page, context }) => {
    const state = await openGuestAddressStep(
      page,
      context,
      addressOptions({
        postcodeLookup: () => ({
          status: checkoutAddressTestData.lookupFailure.status,
          body: checkoutAddressTestData.lookupFailure.body,
        }),
      }),
    );

    const address = checkoutAddressTestData.validAddress;
    const invalidPostcode = '99999';
    const failedLookup = {
      postcode: invalidPostcode,
      houseNumber: address.houseNumber,
      status: checkoutAddressTestData.lookupFailure.status,
    };
    await fillGuestAddressCoreFields(page, {
      country: address.country,
      postalCode: invalidPostcode,
      houseNumber: address.houseNumber,
    });

    const lookupError = page.locator('[data-test="postcode-lookup-error"]');
    await expect(lookupError).toBeVisible();
    await expect(lookupError).toHaveText(
      checkoutAddressTestData.lookupFailure.body.message,
    );
    await expectLookupRequests(state, [failedLookup, failedLookup]);
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    await expect(page.locator('[data-test="street"]')).toHaveValue('');
    await expect(page.locator('[data-test="city"]')).toHaveValue('');
    await expect(page.locator('[data-test="state"]')).toHaveValue('');
    await expect(page.locator('[data-test="proceed-3"]')).toBeDisabled();

    await page
      .locator('[data-test="street"]')
      .fill(address.street);
    await page
      .locator('[data-test="city"]')
      .fill(address.city);
    await page
      .locator('[data-test="state"]')
      .fill(address.state);

    await expect(page.locator('[data-test="street"]')).toHaveClass(/ng-valid/);
    await expect(page.locator('[data-test="city"]')).toHaveClass(/ng-valid/);
    await expect(page.locator('[data-test="state"]')).toHaveClass(/ng-valid/);
    await expect(page.locator('[data-test="proceed-3"]')).toBeEnabled();
    await expect(lookupError).toBeVisible();

    expect(lookupAttempts(state)).toHaveLength(2);
    await expect.poll(() => state.pendingRequests).toBe(0);
    expectAddressSafety(state);
  });
});
