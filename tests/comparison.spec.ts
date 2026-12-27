import { expect, test, type Page } from '@playwright/test';
import { apiOrigin } from '../utils/env';

async function selectProductsForComparison(
  page: Page,
  productCount: number,
): Promise<string[]> {
  await page.goto('/');

  const productCards = page.locator('a.card[data-test^="product-"]');
  await expect(productCards.first()).toBeVisible();

  expect(await productCards.count()).toBeGreaterThanOrEqual(productCount);

  const selectedNames: string[] = [];
  for (let index = 0; index < productCount; index += 1) {
    const card = productCards.nth(index);
    const name = (await card.locator('[data-test="product-name"]').textContent())?.trim();
    expect(name).toBeTruthy();

    await card.locator('[data-test="compare-btn"]').click();
    selectedNames.push(name as string);
  }

  await expect(page.locator('[data-test="comparison-bar"]')).toBeVisible();
  await page.locator('[data-test="compare-link"]').click();
  await expect(page.locator('[data-test="comparison-table"]')).toBeVisible();

  return selectedNames;
}

test.describe('P2 public product comparison', () => {
  test('COMP-P-001 - Add and compare products', async ({ page }) => {
    const selectedNames = await selectProductsForComparison(page, 2);

    const table = page.locator('[data-test="comparison-table"]');
    await expect(table).toBeVisible();

    const tableNames = await table
      .locator('[data-test="product-name"]')
      .allTextContents();
    for (const selectedName of selectedNames) {
      expect(tableNames.map((name) => name.trim())).toContain(selectedName);
    }

    const prices = await table.locator('[data-test="compare-price"]').allTextContents();
    expect(prices).toHaveLength(2);
    for (const price of prices) {
      expect(price.trim()).toMatch(/^\$\d+\.\d{2}$/);
    }

    for (const field of ['compare-brand', 'compare-category', 'compare-stock']) {
      const values = await table.locator(`[data-test="${field}"]`).allTextContents();
      expect(values).toHaveLength(2);
      for (const value of values) {
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }

    await expect(table.locator('[data-test="compare-co2"]')).toHaveCount(2);
    await expect(table.locator('[data-test="compare-eco"]')).toHaveCount(2);
    await expect(table.locator('[data-test="compare-spec"]').first()).toBeVisible();
  });

  test('COMP-P-002 - Show differing specifications', async ({ page }) => {
    // Deterministic comparison data: the comparison page loads products
    // via GraphQL (POST /graphql, aliased product fragments). Fulfil it
    // locally with two fixtures whose Weight specs differ (1.5 vs 2.5 kg)
    // so the differing-specification path is always exercised instead of
    // depending on whichever live products happen to differ.
    await page.route(`${apiOrigin}/graphql`, async (route) => {
      const body = route.request().postDataJSON() as { query?: string };
      const ids = Array.from(
        String(body.query ?? '').matchAll(/product\(id:\s*"([^"]+)"/g),
        (match) => match[1],
      );
      const fixtureFor = (index: number) => ({
        id: ids[index],
        name: index === 0 ? 'Mock Compare Alpha' : 'Mock Compare Beta',
        description: 'Synthetic comparison product',
        price: index === 0 ? 10 : 20,
        in_stock: true,
        is_rental: false,
        co2_rating: 'A',
        is_eco_friendly: true,
        brand: { id: 'brand-1', name: 'Mock Brand' },
        category: { id: 'cat-1', name: 'Mock Category' },
        product_image: { file_name: 'pliers01.avif', by_name: '', by_url: '' },
        specs: [
          {
            id: `spec-${index}-weight`,
            spec_name: 'Weight',
            spec_value: index === 0 ? '1.5' : '2.5',
            spec_unit: 'kg',
          },
          {
            id: `spec-${index}-color`,
            spec_name: 'Color',
            spec_value: 'Red',
            spec_unit: null,
          },
        ],
      });
      const data = Object.fromEntries(ids.map((_, index) => [`p${index}`, fixtureFor(index)]));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data }),
      });
    });

    await selectProductsForComparison(page, 2);

    const table = page.locator('[data-test="comparison-table"]');
    await expect(table).toBeVisible();
    await expect(table.locator('[data-test="product-name"]')).toHaveCount(2);

    const showDifferences = page.locator('[data-test="show-differences"]');
    await expect(showDifferences).toBeVisible();
    await showDifferences.check();

    await expect.poll(async () => {
      const visibleRows = table.locator('tbody tr').filter({
        has: page.locator('[data-test="compare-spec"]'),
      });
      const rowCount = await visibleRows.count();
      if (rowCount === 0) {
        return false;
      }

      const rowsHaveDifferences = await visibleRows.evaluateAll((rows) =>
        rows.every((row) => {
          const values = Array.from(row.querySelectorAll('[data-test="compare-spec"]'))
            .map((element) => element.textContent?.trim() ?? '');
          return values.length >= 2 && new Set(values).size > 1;
        }),
      );
      return rowsHaveDifferences;
    }).toBe(true);
  });

  test('COMP-P-003 - Remove one product', async ({ page }) => {
    const selectedNames = await selectProductsForComparison(page, 2);

    const table = page.locator('[data-test="comparison-table"]');
    await expect(table.locator('[data-test="product-name"]')).toHaveCount(2);

    const removedName = selectedNames[0];
    await table.locator('[data-test="remove-product"]').first().click();

    await expect(table.locator('[data-test="product-name"]')).toHaveCount(1);
    await expect(table.locator('[data-test="product-name"]')).not.toContainText(
      removedName,
    );
    await expect(table.locator('[data-test="product-name"]')).toContainText(
      selectedNames[1],
    );
    await expect(table.locator('[data-test="compare-price"]')).toHaveCount(1);
    await expect(table.locator('[data-test="compare-brand"]')).toHaveCount(1);
    await expect(table.locator('[data-test="compare-category"]')).toHaveCount(1);
    await expect(table.locator('[data-test="compare-stock"]')).toHaveCount(1);
  });

  test('COMP-P-004 - Clear all compared products', async ({ page }) => {
    await selectProductsForComparison(page, 2);

    await page.locator('[data-test="clear-comparison"]').click();
    await expect(page.locator('[data-test="comparison-empty"]')).toBeVisible();
    await expect(page.locator('[data-test="comparison-empty"] a')).toHaveAttribute(
      'href',
      '/',
    );
  });

  test('COMP-N-001 - Open comparison with empty session', async ({ page }) => {
    await page.goto('/comparison');

    await expect(page.locator('[data-test="comparison-empty"]')).toBeVisible();
    await expect(page.locator('[data-test="comparison-empty"] a')).toHaveAttribute(
      'href',
      '/',
    );
  });
});
