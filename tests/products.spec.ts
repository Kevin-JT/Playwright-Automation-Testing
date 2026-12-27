import { expect, test, type Page } from '@playwright/test';
import { productQuantityTestData } from '../test-data/products';

async function openFirstInStockProduct(page: Page): Promise<void> {
  await page.goto('/');

  const productCards = page.locator('a.card[data-test^="product-"]');
  await expect(productCards.first()).toBeVisible();

  for (let index = 0; index < await productCards.count(); index += 1) {
    const card = productCards.nth(index);
    if (await card.locator('[data-test="out-of-stock"]').count() === 0) {
      await card.click();
      await expect(page).toHaveURL(/\/product\/[^/]+$/);
      await expect(page.locator('[data-test="product-name"]')).toBeVisible();
      return;
    }
  }

  throw new Error('No in-stock product was available on the live homepage.');
}

test.describe('P0 live-safe product detail', () => {
  test('PROD-P-001 - Open valid product', async ({ page }) => {
    await openFirstInStockProduct(page);

    await expect(page.locator('[data-test="product-description"]')).not.toBeEmpty();
    await expect(page.locator('[data-test="unit-price"]')).toBeVisible();
  });

  test('PROD-P-002 - Increase and decrease quantity within boundaries', async ({ page }) => {
    await openFirstInStockProduct(page);

    const quantity = page.locator('[data-test="quantity"]');
    await expect(quantity).toBeVisible();

    await quantity.fill('2');
    await page.locator('[data-test="decrease-quantity"]').click();
    await expect(quantity).toHaveValue(productQuantityTestData.minimum.toString());

    await quantity.fill('98');
    await page.locator('[data-test="increase-quantity"]').click();
    await expect(quantity).toHaveValue(productQuantityTestData.maximum.toString());
  });

  test('PROD-N-002 - Quantity below minimum normalizes to one', async ({ page }) => {
    await openFirstInStockProduct(page);

    const quantity = page.locator('[data-test="quantity"]');
    await quantity.fill(productQuantityTestData.belowMinimum.toString());
    await expect(quantity).toHaveValue(productQuantityTestData.minimum.toString());
  });

  test('PROD-N-003 - Quantity above maximum normalizes to ninety-nine', async ({ page }) => {
    await openFirstInStockProduct(page);

    const quantity = page.locator('[data-test="quantity"]');
    await quantity.fill(productQuantityTestData.aboveMaximum.toString());
    await expect(quantity).toHaveValue(productQuantityTestData.maximum.toString());
  });

  test('PROD-N-004 - Out-of-stock product cannot be added to cart', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();

    let outOfStockCardFound = false;
    for (let index = 0; index < await productCards.count(); index += 1) {
      const card = productCards.nth(index);
      if (await card.locator('[data-test="out-of-stock"]').count() > 0) {
        await card.click();
        outOfStockCardFound = true;
        break;
      }
    }

    if (!outOfStockCardFound) {
      throw new Error('No out-of-stock product was available on the live homepage.');
    }

    await expect(page.locator('[data-test="out-of-stock"]')).toBeVisible();
    await expect(page.locator('[data-test="add-to-cart"]')).toBeDisabled();
  });

  test('PROD-P-004 - Open related product', async ({ page }) => {
    await openFirstInStockProduct(page);

    const relatedProductLinks = page.locator('.row a.card');
    await expect(relatedProductLinks.first()).toBeVisible();

    await relatedProductLinks.first().click();
    await expect(page).toHaveURL(/\/product\/[^/]+$/);
    await expect(page.locator('[data-test="product-name"]')).toBeVisible();
  });

  test('PROD-N-001 - Handle an invalid product ID', async ({ page }) => {
    const productResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === '/products/not-a-real-id' &&
        response.request().method() === 'GET';
    });

    await page.goto('/product/not-a-real-id');
    const productResponse = await productResponsePromise;

    expect(productResponse.status()).toBe(404);
    await expect(page).toHaveURL(/\/product\/not-a-real-id$/);
    await expect(page.locator('[data-test="product-name"]')).toHaveCount(0);
    await expect(page.locator('[data-test="quantity"]')).toHaveCount(0);
    await expect(page.locator('[data-test="nav-home"]')).toBeVisible();
  });
});
