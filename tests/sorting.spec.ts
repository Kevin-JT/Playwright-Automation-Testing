import { expect, test, type Page } from '@playwright/test';
import { catalogTestData } from '../test-data/catalog';

async function selectSortAndWait(page: Page, value: string): Promise<void> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/products') &&
      response.request().method() === 'QUERY',
    { timeout: 10_000 },
  );
  await page.locator('[data-test="sort"]').selectOption(value);
  const response = await responsePromise;
  await response.finished();
  expect(response.ok()).toBe(true);
  await expect(page.locator('div.container[data-test="sorting_completed"]').first()).toBeVisible();
  await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
}

async function visibleProductNames(page: Page): Promise<string[]> {
  return (await page
    .locator('a.card[data-test^="product-"] [data-test="product-name"]')
    .allTextContents())
    .map((name) => name.trim());
}

test.describe('P1 public product sorting', () => {
  test('SORT-P-001 - Sort products by name ascending and descending', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    await selectSortAndWait(page, catalogTestData.sorting.nameAsc);
    const ascendingNames = await visibleProductNames(page);
    const ascendingSorted = [...ascendingNames].sort((left, right) =>
      left.localeCompare(right),
    );
    expect(ascendingNames).toEqual(ascendingSorted);

    await selectSortAndWait(page, catalogTestData.sorting.nameDesc);
    const descendingNames = await visibleProductNames(page);
    const descendingSorted = [...descendingNames].sort((left, right) =>
      right.localeCompare(left),
    );
    expect(descendingNames).toEqual(descendingSorted);
  });

  test('SORT-P-002 - Sort products by price ascending and descending', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    await selectSortAndWait(page, catalogTestData.sorting.priceAsc);
    const ascendingPrices = await page
      .locator('a.card[data-test^="product-"] [data-test="product-price"]')
      .allTextContents();
    expect(ascendingPrices.length).toBeGreaterThan(0);
    const ascendingValues = ascendingPrices.map((price) =>
      Number(price.replace(/[^0-9.]/g, '')),
    );
    expect(ascendingValues.every((price) => Number.isFinite(price))).toBe(true);
    expect(ascendingValues).toEqual([...ascendingValues].sort((left, right) => left - right));

    await selectSortAndWait(page, catalogTestData.sorting.priceDesc);
    const descendingPrices = await page
      .locator('a.card[data-test^="product-"] [data-test="product-price"]')
      .allTextContents();
    expect(descendingPrices.length).toBeGreaterThan(0);
    const descendingValues = descendingPrices.map((price) =>
      Number(price.replace(/[^0-9.]/g, '')),
    );
    expect(descendingValues.every((price) => Number.isFinite(price))).toBe(true);
    expect(descendingValues).toEqual([...descendingValues].sort((left, right) => right - left));
  });

  test('SORT-N-001 - Reset sort to default listing', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    const initialNames = await visibleProductNames(page);

    await selectSortAndWait(page, catalogTestData.sorting.nameDesc);
    await expect(page.locator('[data-test="sort"]')).toHaveValue(
      catalogTestData.sorting.nameDesc,
    );
    const sortedNames = await visibleProductNames(page);
    const descendingSorted = [...sortedNames].sort((left, right) =>
      right.localeCompare(left),
    );
    expect(sortedNames).toEqual(descendingSorted);

    await selectSortAndWait(page, '');
    await expect(page.locator('[data-test="sort"]')).toHaveValue('');
    const resetNames = await visibleProductNames(page);
    expect(resetNames).toEqual(initialNames);
  });

  test('SORT-P-003 - Sort products by CO2 rating ascending and descending', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    const sort = page.locator('[data-test="sort"]');
    await expect(sort.locator(`option[value="${catalogTestData.sorting.co2Asc}"]`)).toBeAttached();
    await expect(sort.locator(`option[value="${catalogTestData.sorting.co2Desc}"]`)).toBeAttached();

    for (const [value, ascending] of [
      [catalogTestData.sorting.co2Asc, true],
      [catalogTestData.sorting.co2Desc, false],
    ] as const) {
      const responsePromise = page.waitForResponse(
        (response) =>
          response.url().includes('/products') &&
          response.request().method() === 'QUERY',
        { timeout: 10_000 },
      );

      await sort.selectOption(value);
      const response = await responsePromise;
      await response.finished();
      expect(response.ok()).toBe(true);
      await expect(sort).toHaveValue(value);

      const cardCount = await productCards.count();
      expect(cardCount).toBeGreaterThan(0);

      // Collect CO2 ratings from badge elements; products without a badge contribute undefined
      const ratings = await productCards.evaluateAll((cards) => {
        return cards.map((card) => {
          const badge = card.querySelector('.co2-letter.active');
          return badge ? badge.textContent?.trim() : undefined;
        });
      });

      // Only ratings that are defined should be validated and sorted; undefined values are excluded
      const validRatings = ratings.filter((r): r is string => r !== undefined);
      expect(validRatings.length).toBeGreaterThan(0);

      // All defined ratings must be valid CO2 grades
      expect(validRatings.every((rating) => ['A', 'B', 'C', 'D', 'E'].includes(rating))).toBe(true);

      // Sort only the defined ratings and compare order
      const ranks: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5 };
      const rankValues = validRatings.map((rating) => ranks[rating]);

      const sortedValues = ascending
        ? [...rankValues].sort((left, right) => left - right)
        : [...rankValues].sort((left, right) => right - left);

      expect(rankValues).toEqual(sortedValues);
    }
  });
});
