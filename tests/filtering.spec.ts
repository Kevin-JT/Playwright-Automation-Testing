import { expect, test } from '@playwright/test';

test.describe('P1 public product filtering', () => {
  test('FILT-P-007 - Enable eco-friendly-only filter', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    const initialNames = (await productCards
      .locator('[data-test="product-name"]')
      .allTextContents())
      .map((name) => name.trim());

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes('/products') &&
        response.request().method() === 'QUERY',
      { timeout: 10_000 },
    );

    await page.locator('[data-test="eco-friendly-filter"]').check();
    const response = await responsePromise;
    await response.finished();
    expect(response.ok()).toBe(true);

    await expect.poll(async () =>
      (await productCards
        .locator('[data-test="product-name"]')
        .allTextContents())
        .map((name) => name.trim())
        .join('|'),
    ).not.toBe(initialNames.join('|'));

    await expect(productCards.first()).toBeVisible();
    const cardCount = await productCards.count();
    const ecoBadgeCount = await page.locator('[data-test="eco-badge"]').count();
    expect(ecoBadgeCount).toBe(cardCount);
  });
});
