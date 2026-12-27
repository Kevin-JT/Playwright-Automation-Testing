import { expect, test } from '@playwright/test';

test.describe('P0 mocked product catalog failure', () => {
  test('PRD-N-001 - Keep catalog empty when the catalog request fails', async ({ page }) => {
    await page.route(/\/products$/, (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Service unavailable' }),
      }),
    );

    const catalogResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY',
    );
    await page.goto('/');
    const catalogResponse = await catalogResponsePromise;

    expect(catalogResponse.status()).toBe(503);
    await expect(page.locator('a.card[data-test^="product-"]')).toHaveCount(0);
    await expect(page.locator('.skeleton').first()).toBeVisible();
    await expect(page.locator('[data-test="search-query"]')).toBeEnabled();
  });
});
