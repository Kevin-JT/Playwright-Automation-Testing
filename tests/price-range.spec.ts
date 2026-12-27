import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiOrigin } from '../utils/env';

type ProductResults = {
  data: Array<{ id: string; price: number }>;
  total: number;
};

async function openPriceRange(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  await expect(page.locator('ngx-slider [role="slider"]')).toHaveCount(2);
}

function matchesPriceRangeResponse(response: Awaited<ReturnType<Page['waitForResponse']>>, range: string): boolean {
  const request = response.request();
  if (new URL(response.url()).pathname !== '/products' || request.method() !== 'QUERY') {
    return false;
  }

  try {
    const payload = request.postDataJSON() as Record<string, unknown>;
    return Object.keys(payload).length === 3 &&
      payload.page === '0' &&
      payload.between === range &&
      payload.is_rental === 'false';
  } catch {
    return false;
  }
}

async function waitForPriceRangeResponse(page: Page, range: string) {
  return page.waitForResponse((response) => matchesPriceRangeResponse(response, range));
}

async function fetchUnfilteredCatalogue(
  request: APIRequestContext,
): Promise<{ products: ProductResults['data']; pageSize: number }> {
  // Independent expected-result source: every page of the unfiltered
  // (is_rental=false only) catalogue, in API order, de-duplicated by id.
  // PRICE-P-001 derives its expectations by filtering this list locally,
  // instead of trusting the already-filtered response it is verifying.
  const fetchPage = async (page: number): Promise<ProductResults & { per_page?: number }> => {
    const response = await request.fetch(`${apiOrigin}/products`, {
      method: 'QUERY',
      headers: { 'content-type': 'application/json' },
      data: { page: String(page), is_rental: 'false' },
    });
    expect(response.ok(), `catalogue page ${page}`).toBe(true);
    return (await response.json()) as ProductResults & { per_page?: number };
  };

  // The API pagination is 1-based (page=0 aliases page 1), so fetch
  // pages 1..pageCount.
  const firstPage = await fetchPage(1);
  const pageSize = firstPage.per_page ?? firstPage.data.length;
  const pageCount = Math.max(1, Math.ceil(firstPage.total / pageSize));
  const restPages = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_, index) => fetchPage(index + 2)),
  );

  const products: ProductResults['data'] = [];
  const seen = new Set<string>();
  for (const body of [firstPage, ...restPages]) {
    for (const product of body.data) {
      if (!seen.has(product.id)) {
        seen.add(product.id);
        products.push(product);
      }
    }
  }

  return { products, pageSize };
}

async function expectRenderedProducts(
  page: Page,
  results: ProductResults,
  minimum: number,
  maximum: number,
  expectedProducts?: { page: ProductResults['data']; total: number },
): Promise<void> {
  expect(results.total).toBeGreaterThanOrEqual(results.data.length);
  expect(results.data.every((product) =>
    product.price >= minimum && product.price <= maximum,
  )).toBe(true);

  if (expectedProducts) {
    // The filtered response must agree with the independently computed
    // expectations: same total, same first page, same order.
    expect(results.total).toBe(expectedProducts.total);
    expect(results.data.map((product) => product.id)).toEqual(
      expectedProducts.page.map((product) => product.id),
    );
  }

  const productCards = page.locator('a.card[data-test^="product-"]');
  const expectedIds = (expectedProducts ? expectedProducts.page : results.data)
    .map((product) => product.id)
    .sort();
  await expect.poll(async () =>
    (await productCards.evaluateAll((cards) =>
      cards
        .map((card) => card.getAttribute('data-test')?.replace(/^product-/, ''))
        .filter((id): id is string => Boolean(id)),
    )).sort(),
  ).toEqual(expectedIds);

  const renderedPrices = await productCards
    .locator('[data-test="product-price"]')
    .allTextContents();
  expect(renderedPrices).toHaveLength(results.data.length);
  const prices = renderedPrices.map((price) => Number(price.replace(/[^0-9.]/g, '')));
  expect(prices.every((price) => Number.isFinite(price))).toBe(true);
  expect(prices.every((price) => price >= minimum && price <= maximum)).toBe(true);
  if (expectedProducts) {
    // Rendered prices must match the catalogue prices, card by card.
    expect(prices).toEqual(expectedProducts.page.map((product) => product.price));
  }
}

test.describe('P1 public product price range', () => {
  test('PRICE-P-001 - Apply a valid price range', async ({ page, request }) => {
    await openPriceRange(page);

    // The overview subscribes to every slider QUERY without cancellation,
    // so rapid keyboard steps race: in the failing trace the
    // price,8,100 response completed after price,10,100 and overwrote
    // the grid with a stale page (including the $9.17 product). At each
    // stage below, wait for all in-flight product QUERYs to settle, then
    // re-issue the final range with two single steps so the rendered
    // grid deterministically reflects it. Expectations are computed
    // from the unfiltered catalogue fetched independently of the
    // filtered responses.
    let productsQueriesInFlight = 0;
    const isProductsQuery = (target: { url(): string; method(): string }): boolean => {
      try {
        return new URL(target.url()).pathname === '/products' && target.method() === 'QUERY';
      } catch {
        return false;
      }
    };
    page.on('request', (target) => {
      if (isProductsQuery(target)) productsQueriesInFlight += 1;
    });
    page.on('response', (target) => {
      if (isProductsQuery(target.request())) productsQueriesInFlight -= 1;
    });
    page.on('requestfailed', (target) => {
      if (isProductsQuery(target)) productsQueriesInFlight -= 1;
    });

    const catalogue = await fetchUnfilteredCatalogue(request);
    const expectedFor = (minimum: number, maximum: number) => {
      const filtered = catalogue.products.filter(
        (product) => product.price >= minimum && product.price <= maximum,
      );
      return { page: filtered.slice(0, catalogue.pageSize), total: filtered.length };
    };

    const handles = page.locator('ngx-slider [role="slider"]');
    const minimumHandle = handles.nth(0);
    const maximumHandle = handles.nth(1);
    await expect(minimumHandle).toHaveAttribute('aria-valuemin', '0');
    await expect(minimumHandle).toHaveAttribute('aria-valuemax', '200');
    await expect(maximumHandle).toHaveAttribute('aria-valuemin', '0');
    await expect(maximumHandle).toHaveAttribute('aria-valuemax', '200');

    const minimumResponsePromise = waitForPriceRangeResponse(page, 'price,10,100');
    await minimumHandle.focus();
    await page.keyboard.press('Home');
    for (let value = 0; value < 10; value += 1) {
      await page.keyboard.press('ArrowRight');
    }
    const firstMinimumResponse = await minimumResponsePromise;
    await firstMinimumResponse.finished();
    expect(firstMinimumResponse.ok()).toBe(true);

    // Same settle-and-reissue as the maximum stage below: wait for every
    // racing intermediate QUERY to land, then step 10 -> 11 -> 10 singly
    // so the final rendered page deterministically reflects price,10,100.
    await expect.poll(() => productsQueriesInFlight).toBe(0);

    const minStepPromise = waitForPriceRangeResponse(page, 'price,11,100');
    await page.keyboard.press('ArrowRight');
    const minStepResponse = await minStepPromise;
    await minStepResponse.finished();
    expect(minStepResponse.ok()).toBe(true);

    const minimumResponsePromise2 = waitForPriceRangeResponse(page, 'price,10,100');
    await page.keyboard.press('ArrowLeft');
    const minimumResponse = await minimumResponsePromise2;
    await minimumResponse.finished();
    expect(minimumResponse.ok()).toBe(true);
    await expect(minimumHandle).toHaveAttribute('aria-valuenow', '10');
    await expect(maximumHandle).toHaveAttribute('aria-valuenow', '100');
    const minimumResults: ProductResults = await minimumResponse.json();
    await expectRenderedProducts(page, minimumResults, 10, 100, expectedFor(10, 100));

    const finalResponsePromise = waitForPriceRangeResponse(page, 'price,10,50');
    await maximumHandle.focus();
    for (let value = 0; value < 50; value += 1) {
      await page.keyboard.press('ArrowLeft');
    }
    const firstFinalResponse = await finalResponsePromise;
    await firstFinalResponse.finished();
    expect(firstFinalResponse.ok()).toBe(true);
    await expect(minimumHandle).toHaveAttribute('aria-valuenow', '10');
    await expect(maximumHandle).toHaveAttribute('aria-valuenow', '50');

    // Let every racing intermediate QUERY land, then re-issue the final
    // range with two single steps so the rendered grid deterministically
    // reflects price,10,50 (verified against the independent catalogue).
    await expect.poll(() => productsQueriesInFlight).toBe(0);

    const stepResponsePromise = waitForPriceRangeResponse(page, 'price,10,51');
    await page.keyboard.press('ArrowRight');
    const stepResponse = await stepResponsePromise;
    await stepResponse.finished();
    expect(stepResponse.ok()).toBe(true);

    const finalResponsePromise2 = waitForPriceRangeResponse(page, 'price,10,50');
    await page.keyboard.press('ArrowLeft');
    const finalResponse = await finalResponsePromise2;
    await finalResponse.finished();
    expect(finalResponse.ok()).toBe(true);
    await expect(minimumHandle).toHaveAttribute('aria-valuenow', '10');
    await expect(maximumHandle).toHaveAttribute('aria-valuenow', '50');

    const finalResults: ProductResults = await finalResponse.json();
    await expectRenderedProducts(page, finalResults, 10, 50, expectedFor(10, 50));
  });

  test('PRICE-P-002 - Apply the 0 to 200 boundary range', async ({ page }) => {
    await openPriceRange(page);

    const handles = page.locator('ngx-slider [role="slider"]');
    const minimumHandle = handles.nth(0);
    const maximumHandle = handles.nth(1);

    const minimumResponsePromise = waitForPriceRangeResponse(page, 'price,0,100');
    await minimumHandle.focus();
    await page.keyboard.press('Home');
    const minimumResponse = await minimumResponsePromise;
    await minimumResponse.finished();
    expect(minimumResponse.ok()).toBe(true);
    await expect(minimumHandle).toHaveAttribute('aria-valuenow', '0');
    await expect(maximumHandle).toHaveAttribute('aria-valuenow', '100');

    const finalResponsePromise = waitForPriceRangeResponse(page, 'price,0,200');
    await maximumHandle.focus();
    await page.keyboard.press('End');
    const finalResponse = await finalResponsePromise;
    await finalResponse.finished();
    expect(finalResponse.ok()).toBe(true);
    await expect(minimumHandle).toHaveAttribute('aria-valuenow', '0');
    await expect(maximumHandle).toHaveAttribute('aria-valuenow', '200');

    const finalResults: ProductResults = await finalResponse.json();
    await expectRenderedProducts(page, finalResults, 0, 200);
  });

  test('PRICE-N-001 - Apply equal price limits at both boundaries', async ({ page }) => {
    await openPriceRange(page);

    const handles = page.locator('ngx-slider [role="slider"]');
    const minimumHandle = handles.nth(0);
    const maximumHandle = handles.nth(1);

    async function applyHandleKey(
      handle: typeof minimumHandle,
      key: 'Home' | 'End',
      expectedRange: string,
    ): Promise<{
      data: Array<{ id: string; price: number }>;
      total: number;
    }> {
      const responsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        if (url.pathname !== '/products' || response.request().method() !== 'QUERY') {
          return false;
        }

        try {
          return response.request().postDataJSON().between === expectedRange;
        } catch {
          return false;
        }
      });

      await handle.focus();
      await page.keyboard.press(key);
      const response = await responsePromise;
      await response.finished();
      expect(response.ok()).toBe(true);

      return response.json();
    }

    async function expectRenderedResults(
      result: { data: Array<{ id: string; price: number }>; total: number },
      expectedPrice: number,
    ): Promise<void> {
      expect(result.total).toBeGreaterThanOrEqual(result.data.length);
      expect(result.data.every((product) => product.price === expectedPrice)).toBe(true);

      const productCards = page.locator('a.card[data-test^="product-"]');
      await expect(productCards).toHaveCount(result.data.length);
      const renderedIds = await productCards.evaluateAll((cards) =>
        cards
          .map((card) => card.getAttribute('data-test')?.replace(/^product-/, ''))
          .filter((id): id is string => Boolean(id)),
      );
      expect(new Set(renderedIds)).toEqual(new Set(result.data.map((product) => product.id)));

      if (result.data.length === 0) {
        await expect(page.locator('[data-test="no-results"]')).toBeVisible();
      } else {
        await expect(productCards.first()).toBeVisible();
      }
    }

    const lowerBoundaryStep = await applyHandleKey(
      minimumHandle,
      'Home',
      'price,0,100',
    );
    expect(lowerBoundaryStep.data.every((product) => product.price >= 0 && product.price <= 100))
      .toBe(true);

    const zeroRange = await applyHandleKey(maximumHandle, 'Home', 'price,0,0');
    await expect(minimumHandle).toHaveAttribute('aria-valuenow', '0');
    await expect(maximumHandle).toHaveAttribute('aria-valuenow', '0');
    await expectRenderedResults(zeroRange, 0);

    const fullRangeStep = await applyHandleKey(maximumHandle, 'End', 'price,0,200');
    expect(fullRangeStep.data.every((product) => product.price >= 0 && product.price <= 200))
      .toBe(true);

    const upperBoundary = await applyHandleKey(minimumHandle, 'End', 'price,200,200');
    await expect(minimumHandle).toHaveAttribute('aria-valuenow', '200');
    await expect(maximumHandle).toHaveAttribute('aria-valuenow', '200');
    await expectRenderedResults(upperBoundary, 200);
  });
});
