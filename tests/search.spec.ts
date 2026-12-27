import { expect, test, type Page } from '@playwright/test';
import { searchTestData } from '../test-data/search';

async function openHomepageAndPrepareSearch(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('[data-test="search-query"]')).toBeVisible();
  await expect(page.locator('[data-test="search-submit"]')).toBeVisible();
}

async function submitInvalidSearch(page: Page, value: string): Promise<void> {
  const searchInput = page.locator('[data-test="search-query"]');
  const searchForm = page.locator('form').filter({ has: searchInput });
  const searchRequests: string[] = [];

  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/products/search') {
      searchRequests.push(request.url());
    }
  });

  await searchInput.fill(value);
  await expect(searchInput).toHaveClass(/ng-invalid/);
  await expect(searchForm).toHaveClass(/ng-invalid/);
  await page.locator('[data-test="search-submit"]').click();

  await expect(searchInput).toHaveValue(value);
  await expect(searchInput).toHaveClass(/ng-invalid/);
  await expect(searchForm).toHaveClass(/ng-invalid/);
  await expect(searchForm).toHaveClass(/ng-submitted/);
  await expect(page.locator('[data-test="search-caption"]')).toHaveCount(0);
  expect(searchRequests).toHaveLength(0);
}

test.describe('P1 public product search', () => {
  test('SRCH-P-001 - Search with minimum length', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);

    expect(searchTestData.minimumLengthResult).toHaveLength(3);
    await page.locator('[data-test="search-query"]').fill(searchTestData.minimumLengthResult);
    await page.locator('[data-test="search-submit"]').click();

    await expect(page.locator('[data-test="search-caption"]')).toContainText('Searched for');
    await expect(page.locator('[data-test="search-term"]')).toHaveText(searchTestData.minimumLengthResult);
    await expect(page.locator('[data-test="search-result-count"]')).toBeVisible();

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    await expect.poll(async () => {
      const names = await productCards.locator('[data-test="product-name"]').allTextContents();
      return names.some((name) => name.toLowerCase().includes(searchTestData.minimumLengthResult.toLowerCase()));
    }).toBe(true);
  });

  test('SRCH-P-002 - Search with maximum length', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);

    await page.locator('[data-test="search-query"]').fill(searchTestData.fortyCharacters);
    await page.locator('[data-test="search-submit"]').click();

    await expect(page.locator('[data-test="search-caption"]')).toBeVisible();
    await expect(page.locator('[data-test="search-term"]')).toHaveText(searchTestData.fortyCharacters);
    await expect(page.locator('[data-test="search-result-count"]')).toBeVisible();
  });

  test('SRCH-P-003 - Reset search', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);

    await page.locator('[data-test="search-query"]').fill(searchTestData.knownResult);
    await page.locator('[data-test="search-submit"]').click();
    await expect(page.locator('[data-test="search-caption"]')).toBeVisible();

    await page.locator('[data-test="search-reset"]').click();
    await expect(page.locator('[data-test="search-caption"]')).toBeHidden();
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  });

  test('SRCH-N-001 - Search below minimum length', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);
    await submitInvalidSearch(page, searchTestData.belowMinimum);
  });

  test('SRCH-N-002 - Search above maximum length', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);
    await submitInvalidSearch(page, searchTestData.aboveMaximum);
  });

  test('SRCH-N-003 - Empty search', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);
    await submitInvalidSearch(page, '');
  });

  test('SRCH-N-004 - No matching result', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();

    const searchResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      if (url.pathname !== '/products/search' || response.request().method() !== 'QUERY') {
        return false;
      }

      try {
        return response.request().postDataJSON().q === searchTestData.noResult;
      } catch {
        return false;
      }
    });
    await page.locator('[data-test="search-query"]').fill(searchTestData.noResult);
    await page.locator('[data-test="search-submit"]').click();
    const searchResponse = await searchResponsePromise;
    await searchResponse.finished();
    expect(searchResponse.ok()).toBe(true);

    const results = await searchResponse.json() as {
      data: Array<{ id: string }>;
      total: number;
    };
    expect(results.data).toHaveLength(0);
    expect(results.total).toBe(0);

    await expect(page.locator('[data-test="search-term"]')).toHaveText(searchTestData.noResult);
    await expect(page.locator('[data-test="no-results"]')).toBeVisible();
    await expect(page.locator('[data-test="search-result-count"]')).toContainText('0');
  });

  test('SRCH-N-005 - Clear stale results when the search request fails', async ({ page }) => {
    await openHomepageAndPrepareSearch(page);
    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    await page.route(/\/products\/search$/, (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Service unavailable' }),
      }),
    );

    const searchResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products/search') &&
        response.request().method() === 'QUERY',
    );
    await page.locator('[data-test="search-query"]').fill(searchTestData.knownResult);
    await page.locator('[data-test="search-submit"]').click();
    const searchResponse = await searchResponsePromise;

    expect(searchResponse.status()).toBe(503);
    await expect(page.locator('[data-test="search-caption"]')).toContainText('Searched for');
    await expect(page.locator('[data-test="search-term"]')).toHaveText(searchTestData.knownResult);
    await expect(page.locator('[data-test="search-result-count"]')).toContainText('0');
    await expect(page.locator('[data-test="no-results"]')).toBeVisible();
    await expect(productCards).toHaveCount(0);
    await expect(page.locator('[data-test="search-query"]')).toBeEnabled();
  });
});
