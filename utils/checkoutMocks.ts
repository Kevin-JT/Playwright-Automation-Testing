import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';
import { checkoutAddressTestData, checkoutGuestTestData } from '../test-data/checkout';
import { apiOrigin } from './env';

export interface MockHttpResponse {
  status: number;
  body: unknown;
}

export interface MockCheckoutCartProduct {
  id: string;
  name: string;
  price: number;
  is_rental?: boolean;
  co2_rating?: string;
  category?: { id: string | number; name: string };
  brand?: { id: string | number; name: string };
}

export interface MockCheckoutCartItem {
  id?: number;
  product_id?: string;
  quantity: number;
  product: MockCheckoutCartProduct;
  discount_percentage?: number;
  discounted_price?: number;
}

export interface MockCheckoutCart {
  id?: string;
  cart_items: MockCheckoutCartItem[];
  additional_discount_percentage?: number;
}

export type CheckoutMockEndpointKind =
  | 'cart'
  | 'cart-item-removal'
  | 'auth'
  | 'postcode-lookup'
  | 'catalog'
  | 'prohibited-payment'
  | 'prohibited-invoice'
  | 'prohibited-cart-deletion'
  | 'unexpected';

export type MockQueryValues = Record<string, string | string[]>;

export interface CheckoutApiRequestRecord {
  method: string;
  pathname: string;
  queryString: string;
  query: MockQueryValues;
  body: unknown;
  kind: CheckoutMockEndpointKind;
  fulfilledLocally: boolean;
  aborted: boolean;
  responseStatus: number | null;
  handlerError?: string;
}

export interface CheckoutMockState {
  records: CheckoutApiRequestRecord[];
  unexpectedRequests: CheckoutApiRequestRecord[];
  prohibitedRequests: CheckoutApiRequestRecord[];
  cart: MockCheckoutCart;
  pendingRequests: number;
  releasePendingRequests: () => Promise<void>;
}

export interface MockCatalogOptions {
  onProductsQuery: (
    criteria: Record<string, string>,
    record: CheckoutApiRequestRecord,
  ) => MockHttpResponse | Promise<MockHttpResponse>;
  brands?: unknown[];
  categories?: unknown[];
  productSpecNames?: unknown[];
}

export interface CheckoutMockOptions {
  cartId: string;
  cart: MockCheckoutCart;
  cartRetrievalResponse?: MockHttpResponse;
  postcodeLookup?: (
    query: MockQueryValues,
  ) => MockHttpResponse | Promise<MockHttpResponse>;
  duplicateRemoval?: boolean;
  catalog?: MockCatalogOptions;
}

function normalizeMockCart(cart: MockCheckoutCart): MockCheckoutCart {
  const clone = JSON.parse(JSON.stringify(cart)) as MockCheckoutCart;
  if (!clone || !Array.isArray(clone.cart_items)) {
    throw new Error('Mock checkout cart fixture must define a cart_items array.');
  }

  const seenProductIds = new Set<string>();
  for (const [index, item] of clone.cart_items.entries()) {
    if (!item || typeof item !== 'object' || !item.product || typeof item.product !== 'object') {
      throw new Error(`Mock checkout cart item ${index} must include a product.`);
    }

    const nestedId =
      item.product.id === undefined || item.product.id === null || item.product.id === ''
        ? undefined
        : String(item.product.id);
    const flatId =
      item.product_id === undefined || item.product_id === null || item.product_id === ''
        ? undefined
        : String(item.product_id);

    if (nestedId !== undefined && flatId !== undefined && nestedId !== flatId) {
      throw new Error(
        `Mock checkout cart item ${index} has mismatched product.id and product_id identifiers.`,
      );
    }

    const productId = nestedId ?? flatId;
    if (productId === undefined) {
      throw new Error(`Mock checkout cart item ${index} is missing a product identifier.`);
    }
    if (seenProductIds.has(productId)) {
      throw new Error(`Mock checkout cart fixture has duplicate product identifier ${productId}.`);
    }

    seenProductIds.add(productId);
    item.product.id = productId;
    item.product_id = productId;
  }

  return clone;
}

function cartItemProductId(item: MockCheckoutCartItem): string {
  const productId = item.product_id ?? item.product.id;
  return String(productId);
}

function parseQueryParams(searchParams: URLSearchParams): MockQueryValues {
  const grouped = new Map<string, string[]>();
  for (const [key, value] of searchParams) {
    const existing = grouped.get(key);
    if (existing) {
      existing.push(value);
    } else {
      grouped.set(key, [value]);
    }
  }

  return Object.fromEntries(
    Array.from(grouped, ([key, values]) => [
      key,
      values.length === 1 ? values[0] : values,
    ]),
  );
}

function tryParseCriteria(body: unknown): Record<string, string> | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }

  const entries: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') {
      entries.push([key, value]);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      entries.push([key, String(value)]);
    } else if (typeof value === 'boolean') {
      entries.push([key, String(value)]);
    } else {
      return null;
    }
  }

  return Object.fromEntries(entries);
}

function readRequestBody(request: {
  postData(): string | null;
  postDataJSON(): unknown;
}): unknown {
  const rawBody = request.postData();
  if (!rawBody) {
    return null;
  }

  try {
    return request.postDataJSON();
  } catch {
    return rawBody;
  }
}

function formatRecords(records: CheckoutApiRequestRecord[]): string {
  return JSON.stringify(
    records.map((record) => ({
      method: record.method,
      pathname: record.pathname,
      query: record.query,
      kind: record.kind,
      status: record.responseStatus,
      aborted: record.aborted,
      handlerError: record.handlerError,
    })),
  );
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function fulfillJson(
  route: Route,
  record: CheckoutApiRequestRecord,
  response: MockHttpResponse,
): Promise<void> {
  record.fulfilledLocally = true;
  record.responseStatus = response.status;
  try {
    await route.fulfill({
      status: response.status,
      contentType: 'application/json',
      body: JSON.stringify(response.body),
    });
  } catch (error) {
    record.fulfilledLocally = false;
    record.responseStatus = null;
    throw error;
  }
}

async function abortRequest(
  route: Route,
  record: CheckoutApiRequestRecord,
): Promise<void> {
  record.aborted = true;
  try {
    await route.abort();
  } catch (error) {
    record.aborted = false;
    throw error;
  }
}

async function tryAbortRequest(
  route: Route,
  record: CheckoutApiRequestRecord,
): Promise<void> {
  if (record.fulfilledLocally || record.aborted) {
    return;
  }

  try {
    await abortRequest(route, record);
  } catch {
    // The page may already be closing; pending accounting still completes in finally.
    record.aborted = false;
  }
}

function recordHandlerFailure(
  state: CheckoutMockState,
  record: CheckoutApiRequestRecord,
  error: unknown,
): void {
  record.handlerError = describeError(error);
  if (!state.unexpectedRequests.includes(record)) {
    state.unexpectedRequests.push(record);
  }
}

type MockCallbackOutcome<T> =
  | { status: 'resolved'; value: T }
  | { status: 'failed'; error: unknown }
  | { status: 'page-closed' };

async function runMockCallback<T>(
  callback: () => T | Promise<T>,
  pageClosed: Promise<void>,
): Promise<MockCallbackOutcome<T>> {
  const callbackOutcome = Promise.resolve()
    .then(callback)
    .then(
      (value): MockCallbackOutcome<T> => ({ status: 'resolved', value }),
      (error): MockCallbackOutcome<T> => ({ status: 'failed', error }),
    );

  return Promise.race([
    callbackOutcome,
    pageClosed.then((): MockCallbackOutcome<T> => ({ status: 'page-closed' })),
  ]);
}

type DuplicateGateDecision = 'proceed' | 'abort';

interface HeldDuplicateDeleteGate {
  kind: 'held';
  promise: Promise<DuplicateGateDecision>;
  resolve: (decision: DuplicateGateDecision) => void;
  completion: Promise<void>;
  resolveCompletion: () => void;
}

type DuplicateDeleteGate =
  | HeldDuplicateDeleteGate
  | { kind: 'completed' };

function isPaymentEndpointPath(pathname: string): boolean {
  return pathname.startsWith('/payment');
}

function isInvoiceEndpointPath(pathname: string): boolean {
  return pathname.startsWith('/invoices');
}

export async function installCheckoutApiMocks(
  page: Page,
  context: BrowserContext,
  options: CheckoutMockOptions,
): Promise<CheckoutMockState> {
  const duplicateDeleteGates = new Map<string, DuplicateDeleteGate>();
  const releaseHeldDuplicateDeletes = async (): Promise<void> => {
    const heldGates: HeldDuplicateDeleteGate[] = [];
    for (const [productId, gate] of Array.from(duplicateDeleteGates)) {
      if (gate.kind === 'held') {
        duplicateDeleteGates.set(productId, { kind: 'completed' });
        heldGates.push(gate);
      }
    }

    for (const gate of heldGates) {
      gate.resolve('abort');
    }
    await Promise.allSettled(heldGates.map((gate) => gate.completion));
  };

  let resolvePageClosed!: () => void;
  const pageClosed = new Promise<void>((resolve) => {
    resolvePageClosed = resolve;
  });
  page.once('close', () => {
    resolvePageClosed();
    void releaseHeldDuplicateDeletes();
  });

  const state: CheckoutMockState = {
    records: [],
    unexpectedRequests: [],
    prohibitedRequests: [],
    cart: normalizeMockCart(options.cart),
    pendingRequests: 0,
    releasePendingRequests: releaseHeldDuplicateDeletes,
  };

  const escapedCartId = options.cartId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const itemDeletePattern = new RegExp(
    `^/carts/${escapedCartId}/product/([^/]+)$`,
  );
  const escapedApiOrigin = apiOrigin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const apiOriginPattern = new RegExp(`^${escapedApiOrigin}(?:[/?#]|$)`);

  await context.addInitScript((cartId) => {
    sessionStorage.setItem('cart_id', cartId);
    sessionStorage.removeItem('guestCheckout');
  }, options.cartId);

  await page.route(apiOriginPattern, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const record: CheckoutApiRequestRecord = {
      method: request.method(),
      pathname: url.pathname,
      queryString: url.search,
      query: parseQueryParams(url.searchParams),
      body: readRequestBody(request),
      kind: 'unexpected',
      fulfilledLocally: false,
      aborted: false,
      responseStatus: null,
    };
    state.records.push(record);
    state.pendingRequests += 1;

    try {
      if (isPaymentEndpointPath(url.pathname)) {
        record.kind = 'prohibited-payment';
        state.prohibitedRequests.push(record);
        await abortRequest(route, record);
        return;
      }

      if (isInvoiceEndpointPath(url.pathname)) {
        record.kind = 'prohibited-invoice';
        state.prohibitedRequests.push(record);
        await abortRequest(route, record);
        return;
      }

      if (record.method === 'GET' && url.pathname === '/users/me') {
        record.kind = 'auth';
        await fulfillJson(route, record, {
          status: 401,
          body: { message: 'Unauthorized' },
        });
        return;
      }

      if (record.method === 'GET' && url.pathname === `/carts/${options.cartId}`) {
        record.kind = 'cart';
        if (options.cartRetrievalResponse) {
          await fulfillJson(route, record, options.cartRetrievalResponse);
          return;
        }

        await fulfillJson(route, record, { status: 200, body: state.cart });
        return;
      }

      if (
        record.method === 'PUT' &&
        url.pathname === `/carts/${options.cartId}/product/quantity`
      ) {
        record.kind = 'cart';
        const payload = tryParseCriteria(record.body);
        if (!payload) {
          record.kind = 'unexpected';
          state.unexpectedRequests.push(record);
          await abortRequest(route, record);
          return;
        }

        const productId = payload.product_id;
        const rawQuantity = payload.quantity;
        const quantity =
          rawQuantity === undefined || rawQuantity.trim() === ''
            ? Number.NaN
            : Number(rawQuantity);
        const matchingItems = state.cart.cart_items.filter(
          (cartItem) =>
            productId !== undefined &&
            cartItemProductId(cartItem) === productId,
        );

        if (matchingItems.length === 0 || !Number.isFinite(quantity)) {
          await fulfillJson(route, record, {
            status: 404,
            body: { message: 'Mock cart item not found' },
          });
          return;
        }

        for (const item of matchingItems) {
          item.quantity = quantity;
        }
        await fulfillJson(route, record, { status: 200, body: { success: true } });
        return;
      }

      if (record.method === 'DELETE' && url.pathname === `/carts/${options.cartId}`) {
        record.kind = 'prohibited-cart-deletion';
        state.prohibitedRequests.push(record);
        await abortRequest(route, record);
        return;
      }

      const itemDeleteMatch =
        record.method === 'DELETE' ? url.pathname.match(itemDeletePattern) : null;
      if (itemDeleteMatch) {
        record.kind = 'cart-item-removal';
        let productId: string;
        try {
          productId = decodeURIComponent(itemDeleteMatch[1]);
        } catch {
          record.kind = 'unexpected';
          state.unexpectedRequests.push(record);
          await abortRequest(route, record);
          return;
        }

        const itemExists = state.cart.cart_items.some(
          (cartItem) => cartItemProductId(cartItem) === productId,
        );

        if (options.duplicateRemoval) {
          const existingGate = duplicateDeleteGates.get(productId);
          if (existingGate?.kind === 'held') {
            duplicateDeleteGates.set(productId, { kind: 'completed' });
            existingGate.resolve('proceed');
            await fulfillJson(route, record, {
              status: 404,
              body: { message: 'Cart item already removed' },
            });
            return;
          }

          if (existingGate?.kind === 'completed') {
            await fulfillJson(route, record, {
              status: 404,
              body: { message: 'Cart item already removed' },
            });
            return;
          }

          let resolveGate!: (decision: DuplicateGateDecision) => void;
          const gatePromise = new Promise<DuplicateGateDecision>((resolve) => {
            resolveGate = resolve;
          });
          let resolveCompletion!: () => void;
          const completion = new Promise<void>((resolve) => {
            resolveCompletion = resolve;
          });
          duplicateDeleteGates.set(productId, {
            kind: 'held',
            promise: gatePromise,
            resolve: resolveGate,
            completion,
            resolveCompletion,
          });

          try {
            const decision = await gatePromise;
            if (decision === 'abort' || page.isClosed()) {
              await tryAbortRequest(route, record);
              return;
            }

            duplicateDeleteGates.set(productId, { kind: 'completed' });
            if (!itemExists) {
              await fulfillJson(route, record, {
                status: 404,
                body: { message: 'Mock cart item not found' },
              });
              return;
            }

            state.cart.cart_items = state.cart.cart_items.filter(
              (cartItem) => cartItemProductId(cartItem) !== productId,
            );
            await fulfillJson(route, record, { status: 200, body: { success: true } });
            return;
          } finally {
            resolveCompletion();
          }
        }

        if (!itemExists) {
          await fulfillJson(route, record, {
            status: 404,
            body: { message: 'Mock cart item not found' },
          });
          return;
        }

        state.cart.cart_items = state.cart.cart_items.filter(
          (cartItem) => cartItemProductId(cartItem) !== productId,
        );
        await fulfillJson(route, record, { status: 200, body: { success: true } });
        return;
      }

      if (record.method === 'GET' && url.pathname === '/postcode-lookup') {
        record.kind = 'postcode-lookup';
        if (!options.postcodeLookup) {
          state.unexpectedRequests.push(record);
          await abortRequest(route, record);
          return;
        }

        const lookupCallback = options.postcodeLookup;
        const outcome = await runMockCallback(
          () => lookupCallback(record.query),
          pageClosed,
        );
        if (outcome.status === 'page-closed') {
          await tryAbortRequest(route, record);
          return;
        }
        if (outcome.status === 'failed') {
          recordHandlerFailure(state, record, outcome.error);
          await tryAbortRequest(route, record);
          return;
        }

        await fulfillJson(route, record, outcome.value);
        return;
      }

      if (options.catalog) {
        if (record.method === 'QUERY' && url.pathname === '/products') {
          const criteria = tryParseCriteria(record.body);
          if (!criteria) {
            record.kind = 'unexpected';
            state.unexpectedRequests.push(record);
            await abortRequest(route, record);
            return;
          }

          record.kind = 'catalog';
          const catalog = options.catalog;
          const outcome = await runMockCallback(
            () => catalog.onProductsQuery(criteria, record),
            pageClosed,
          );
          if (outcome.status === 'page-closed') {
            await tryAbortRequest(route, record);
            return;
          }
          if (outcome.status === 'failed') {
            recordHandlerFailure(state, record, outcome.error);
            await tryAbortRequest(route, record);
            return;
          }

          await fulfillJson(route, record, outcome.value);
          return;
        }

        if (record.method === 'GET' && url.pathname === '/brands') {
          record.kind = 'catalog';
          await fulfillJson(route, record, {
            status: 200,
            body: options.catalog.brands ?? [],
          });
          return;
        }

        if (record.method === 'GET' && url.pathname === '/categories/tree') {
          record.kind = 'catalog';
          await fulfillJson(route, record, {
            status: 200,
            body: options.catalog.categories ?? [],
          });
          return;
        }

        if (record.method === 'GET' && url.pathname === '/product-specs/names') {
          record.kind = 'catalog';
          await fulfillJson(route, record, {
            status: 200,
            body: options.catalog.productSpecNames ?? [],
          });
          return;
        }
      }

      state.unexpectedRequests.push(record);
      await abortRequest(route, record);
    } catch (error) {
      recordHandlerFailure(state, record, error);
      await tryAbortRequest(route, record);
    } finally {
      state.pendingRequests -= 1;
    }
  });

  // The application sends optional analytics collection to this unrelated path.
  await page.route(/\/g\/collect/, (route) => route.abort());

  return state;
}

export async function openCheckoutCart(
  page: Page,
  context: BrowserContext,
  options: CheckoutMockOptions,
): Promise<CheckoutMockState> {
  const state = await installCheckoutApiMocks(page, context, options);
  await page.goto('/checkout');
  return state;
}

export async function openMockedCatalog(
  page: Page,
  context: BrowserContext,
  options: CheckoutMockOptions,
): Promise<CheckoutMockState> {
  const state = await installCheckoutApiMocks(page, context, options);
  await page.goto('/');
  return state;
}

export async function fillGuestAddressCoreFields(
  page: Page,
  values: {
    country: string;
    postalCode: string;
    houseNumber: string;
  },
): Promise<void> {
  await page.locator('[data-test="country"]').selectOption(values.country);
  await page.evaluate(
    ({ postalCode, houseNumber }) => {
      const valuesToSet: Array<[string, string]> = [
        ['postal_code', postalCode],
        ['house_number', houseNumber],
      ];
      for (const [testId, value] of valuesToSet) {
        const input = document.querySelector<HTMLInputElement>(
          `[data-test="${testId}"]`,
        );
        if (!input) {
          throw new Error(`Missing address input ${testId}`);
        }
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
    { postalCode: values.postalCode, houseNumber: values.houseNumber },
  );
  await expect(page.locator('[data-test="postal_code"]')).toHaveValue(
    values.postalCode,
  );
  await expect(page.locator('[data-test="house_number"]')).toHaveValue(
    values.houseNumber,
  );
}

export async function openGuestAddressStep(
  page: Page,
  context: BrowserContext,
  options: CheckoutMockOptions,
): Promise<CheckoutMockState> {
  const state = await openCheckoutCart(page, context, options);

  await expect(page.locator('[data-test="proceed-1"]')).toBeVisible();
  await page.locator('[data-test="proceed-1"]').click();
  await expect(page.locator('a[href="#guest-tab"]')).toBeVisible();
  await page.locator('a[href="#guest-tab"]').click();
  await expect(page.locator('[data-test="guest-email"]')).toBeVisible();
  await page.locator('[data-test="guest-email"]').fill(checkoutGuestTestData.guest.email);
  await page
    .locator('[data-test="guest-first-name"]')
    .fill(checkoutGuestTestData.guest.firstName);
  await page
    .locator('[data-test="guest-last-name"]')
    .fill(checkoutGuestTestData.guest.lastName);
  await page.locator('[data-test="guest-submit"]').click();

  const proceedAsGuest = page.locator('[data-test="proceed-2-guest"]');
  await expect(proceedAsGuest).toBeVisible();
  await expect(proceedAsGuest).toBeEnabled();
  await proceedAsGuest.click();
  await expect(page.locator('[data-test="country"]')).toBeVisible();
  return state;
}

export async function openGuestPaymentStep(
  page: Page,
  context: BrowserContext,
  options: CheckoutMockOptions,
  address = checkoutAddressTestData.validAddress,
): Promise<CheckoutMockState> {
  const paymentOptions: CheckoutMockOptions = {
    ...options,
    postcodeLookup:
      options.postcodeLookup ??
      (() => ({
        status: 200,
        body: checkoutAddressTestData.lookupSuccess,
      })),
  };
  const state = await openGuestAddressStep(page, context, paymentOptions);

  await fillGuestAddressCoreFields(page, address);
  await expect
    .poll(() => {
      const lookups = state.records.filter(
        (record) => record.kind === 'postcode-lookup',
      );
      return (
        lookups.length === 2 &&
        lookups.every(
          (record) => record.fulfilledLocally && record.responseStatus === 200,
        )
      );
    })
    .toBe(true);
  await expect.poll(() => state.pendingRequests).toBe(0);
  await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
  await expect(page.locator('[data-test="postcode-lookup-error"]')).toHaveCount(0);

  await page.locator('[data-test="street"]').fill(address.street);
  await page.locator('[data-test="city"]').fill(address.city);
  await page.locator('[data-test="state"]').fill(address.state);

  const proceedToPayment = page.locator('[data-test="proceed-3"]');
  await expect(proceedToPayment).toBeEnabled();

  await proceedToPayment.click();
  await expect(page.locator('[data-test="payment-method"]')).toBeVisible();
  return state;
}

export function getMockRequests(
  state: CheckoutMockState,
  method: string,
  pathname: string,
): CheckoutApiRequestRecord[] {
  return state.records.filter(
    (record) =>
      record.method === method &&
      record.pathname === pathname &&
      record.fulfilledLocally,
  );
}

export function expectMockEndpointCalled(
  state: CheckoutMockState,
  method: string,
  pathname: string,
  expectedStatus?: number,
): void {
  const matching = getMockRequests(state, method, pathname);
  expect(
    matching.length,
    `Expected mocked ${method} ${pathname}; recorded: ${formatRecords(state.records)}`,
  ).toBeGreaterThan(0);

  if (expectedStatus !== undefined) {
    expect(
      matching.some((record) => record.responseStatus === expectedStatus),
      `Expected mocked ${method} ${pathname} status ${expectedStatus}; recorded: ${formatRecords(matching)}`,
    ).toBe(true);
  }
}

export function expectNoUnexpectedApiRequests(state: CheckoutMockState): void {
  expect(
    state.unexpectedRequests,
    `Unexpected API requests: ${formatRecords(state.unexpectedRequests)}`,
  ).toHaveLength(0);
}

export function expectNoProhibitedApiRequests(state: CheckoutMockState): void {
  expect(
    state.prohibitedRequests,
    `Prohibited API requests: ${formatRecords(state.prohibitedRequests)}`,
  ).toHaveLength(0);
}

export function expectNoPaymentEndpointRequests(state: CheckoutMockState): void {
  const paymentRequests = state.records.filter((record) =>
    isPaymentEndpointPath(record.pathname),
  );
  expect(
    paymentRequests,
    `Payment endpoint requests: ${formatRecords(paymentRequests)}`,
  ).toHaveLength(0);
}

export function expectNoInvoiceEndpointRequests(state: CheckoutMockState): void {
  const invoiceRequests = state.records.filter((record) =>
    isInvoiceEndpointPath(record.pathname),
  );
  expect(
    invoiceRequests,
    `Invoice endpoint requests: ${formatRecords(invoiceRequests)}`,
  ).toHaveLength(0);
}

export function expectNoCartDeletionRequests(state: CheckoutMockState): void {
  const deletionRequests = state.records.filter(
    (record) =>
      record.method === 'DELETE' && /^\/carts\/[^/]+$/.test(record.pathname),
  );
  expect(
    deletionRequests,
    `Cart deletion requests: ${formatRecords(deletionRequests)}`,
  ).toHaveLength(0);
}

export function expectNoMutationRequests(state: CheckoutMockState): void {
  const mutationRequests = state.records.filter(
    (record) => !['GET', 'HEAD', 'OPTIONS', 'QUERY'].includes(record.method),
  );
  expect(
    mutationRequests,
    `Mutation requests: ${formatRecords(mutationRequests)}`,
  ).toHaveLength(0);
}

export function expectNoPendingApiRequests(state: CheckoutMockState): void {
  expect(state.pendingRequests, 'Pending mocked API requests').toBe(0);
}
