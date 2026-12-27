import { expect, test, type Page } from '@playwright/test';
import {
  checkoutCartTestData,
  checkoutPaginationTestData,
} from '../test-data/checkout';
import {
  expectMockEndpointCalled,
  expectNoMutationRequests,
  expectNoProhibitedApiRequests,
  expectNoUnexpectedApiRequests,
  getMockRequests,
  openMockedCatalog,
  type CheckoutMockOptions,
  type CheckoutMockState,
  type MockHttpResponse,
} from '../utils/checkoutMocks';

function catalogOptions(
  onProductsQuery: (
    criteria: Record<string, string>,
  ) => MockHttpResponse | Promise<MockHttpResponse>,
): CheckoutMockOptions {
  return {
    cartId: checkoutCartTestData.cartId,
    cart: checkoutCartTestData.discountedCart,
    catalog: { onProductsQuery },
  };
}

function productNames(page: Page) {
  return page.locator(
    'a.card[data-test^="product-"] [data-test="product-name"]',
  );
}

function catalogRecords(state: CheckoutMockState) {
  return state.records.filter(
    (record) =>
      record.method === 'QUERY' &&
      record.pathname === '/products' &&
      record.fulfilledLocally,
  );
}

async function expectCatalogSafety(state: CheckoutMockState): Promise<void> {
  await expect.poll(() => state.pendingRequests).toBe(0);
  expectNoProhibitedApiRequests(state);
  expectNoUnexpectedApiRequests(state);
  expectNoMutationRequests(state);
}

test.describe('P1 mocked product pagination', () => {
  test('PAGE-N-001 - Page request failure leaves stale page state', async ({
    page,
    context,
  }) => {
    const state = await openMockedCatalog(
      page,
      context,
      catalogOptions((criteria) => {
        if (criteria.page === '2') {
          return {
            status: 503,
            body: { message: 'Controlled page failure' },
          };
        }
        return {
          status: 200,
          body: checkoutPaginationTestData.pages.pageOne,
        };
      }),
    );

    const names = productNames(page);
    await expect(names).toHaveText([
      checkoutPaginationTestData.products.pageOneA.name,
      checkoutPaginationTestData.products.pageOneB.name,
    ]);
    const activePage = page.locator('.pagination .page-item.active button');
    const next = page.locator('[data-test="pagination-next"]');
    await expect(activePage).toHaveText('1');
    await expect(next).toBeEnabled();
    expect(
      await page
        .locator('button[aria-label^="Page-"]')
        .allTextContents()
        .then((labels) => labels.map((label) => label.trim())),
    ).toEqual(['1', '2', '3']);

    const failedResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'QUERY' &&
        new URL(response.url()).pathname === '/products' &&
        response.status() === 503,
    );
    await next.click();
    expect((await failedResponse).status()).toBe(503);

    await expect(activePage).toHaveText('2');
    await expect(names).toHaveText([
      checkoutPaginationTestData.products.pageOneA.name,
      checkoutPaginationTestData.products.pageOneB.name,
    ]);
    await expect(names).toHaveCount(2);
    await expect(
      page.getByText(checkoutPaginationTestData.products.pageTwoA.name),
    ).toHaveCount(0);
    await expect(
      page.getByText(checkoutPaginationTestData.products.pageTwoB.name),
    ).toHaveCount(0);
    await expect(page.locator('.alert-danger')).toHaveCount(0);
    await expect(page.locator('[data-test="no-results"]')).toHaveCount(0);
    await expect(next.locator('..')).not.toHaveClass(/disabled/);
    await expect(page.locator('[data-test="search-query"]')).toBeEnabled();

    const requests = catalogRecords(state);
    expect(requests.map((request) => request.body)).toEqual([
      {
        page: '1',
        between: 'price,1,100',
        is_rental: 'false',
      },
      {
        page: '2',
        between: 'price,1,100',
        is_rental: 'false',
      },
    ]);
    expect(requests.map((request) => request.responseStatus)).toEqual([200, 503]);
    expectMockEndpointCalled(state, 'QUERY', '/products', 200);
    expectMockEndpointCalled(state, 'QUERY', '/products', 503);
    expect(
      getMockRequests(state, 'QUERY', '/products').some(
        (request) => (request.body as Record<string, string>).page === '3',
      ),
    ).toBe(false);
    await expectCatalogSafety(state);
  });

  test('PAGE-P-003 - Single-page catalog hides pagination controls', async ({
    page,
    context,
  }) => {
    const state = await openMockedCatalog(
      page,
      context,
      catalogOptions(() => ({
        status: 200,
        body: checkoutPaginationTestData.pages.singlePage,
      })),
    );

    const cards = page.locator('a.card[data-test^="product-"]');
    await expect(cards).toHaveCount(1);
    await expect(productNames(page)).toHaveText(
      checkoutPaginationTestData.products.singlePageC.name,
    );
    await expect(
      cards.locator('[data-test="product-price"]'),
    ).toHaveText('$31.11');

    await expect(page.locator('app-pagination nav')).toHaveCount(0);
    await expect(page.locator('[data-test="pagination-prev"]')).toHaveCount(0);
    await expect(page.locator('[data-test="pagination-next"]')).toHaveCount(0);
    await expect(page.locator('button[aria-label^="Page-"]')).toHaveCount(0);

    const requests = catalogRecords(state);
    expect(requests).toHaveLength(1);
    const body = requests[0].body as Record<string, string>;
    expect(body).toEqual({
      page: '1',
      between: 'price,1,100',
      is_rental: 'false',
    });
    expect(requests[0].responseStatus).toBe(200);
    expectMockEndpointCalled(state, 'QUERY', '/products', 200);
    await expectCatalogSafety(state);
  });
});
