import { expect, test, type Page } from '@playwright/test';

async function visibleProductNames(page: Page): Promise<string[]> {
  return (await page
    .locator('a.card[data-test^="product-"] [data-test="product-name"]')
    .allTextContents())
    .map((name) => name.trim());
}

test.describe('P1 public product pagination', () => {
  test('PAGE-P-001 - Navigate to next and previous pages', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();
    const firstPageNames = await visibleProductNames(page);

    const nextResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/products') &&
        response.request().method() === 'QUERY',
      { timeout: 10_000 },
    );
    await page.locator('[data-test="pagination-next"]').click();
    const nextCatalogResponse = await nextResponse;
    await nextCatalogResponse.finished();
    expect(nextCatalogResponse.ok()).toBe(true);

    await expect.poll(async () => (await visibleProductNames(page)).join('|'))
      .not.toBe(firstPageNames.join('|'));

    const secondPageNames = await visibleProductNames(page);
    expect(secondPageNames).not.toEqual(firstPageNames);

    const previousResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/products') &&
        response.request().method() === 'QUERY',
      { timeout: 10_000 },
    );
    await page.locator('[data-test="pagination-prev"]').click();
    const previousCatalogResponse = await previousResponse;
    await previousCatalogResponse.finished();
    expect(previousCatalogResponse.ok()).toBe(true);

    await expect.poll(async () => (await visibleProductNames(page)).join('|'))
      .toBe(firstPageNames.join('|'));
  });

  test('PAGE-P-002 - Navigate to the last page boundary', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();

    const pageButtons = page.locator('button[aria-label^="Page-"]');
    await expect(pageButtons.first()).toBeVisible();
    const lastPageButton = pageButtons.last();

    const lastPageResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/products') &&
        response.request().method() === 'QUERY',
      { timeout: 10_000 },
    );
    await lastPageButton.click();
    const lastCatalogResponse = await lastPageResponse;
    await lastCatalogResponse.finished();
    expect(lastCatalogResponse.ok()).toBe(true);

    await expect.poll(async () =>
      page
        .locator('[data-test="pagination-next"]')
        .evaluate((button) =>
          button.closest('li')?.classList.contains('disabled') ?? false,
        ),
    ).toBe(true);

    await expect.poll(async () =>
      page
        .locator('[data-test="pagination-prev"]')
        .evaluate((button) =>
          button.closest('li')?.classList.contains('disabled') ?? false,
        ),
    ).toBe(false);
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  });
});
