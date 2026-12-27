import { expect, test } from '@playwright/test';

test.describe('P0 live-safe navigation', () => {
  test('PRD-P-001 - Load product catalog', async ({ page }) => {
    await page.goto('/');

    const productCards = page.locator('a.card[data-test^="product-"]');
    await expect(productCards.first()).toBeVisible();
    await expect(productCards).not.toHaveCount(0);

    const firstCard = productCards.first();
    await expect(firstCard.locator('[data-test="product-name"]')).not.toBeEmpty();
    await expect(firstCard.locator('[data-test="product-price"]')).toBeVisible();
  });
});

test.describe('P1 navigation mock validation', () => {
  test('Legacy supplementary - Navigate to categories page', async ({ page }) => {
    await page.goto('/');

    // Navigate to categories
    await page.locator('[data-test="nav-categories"]').click();
    await page.waitForSelector('[data-test="nav-hand-tools"]', { timeout: 5_000 });

    // Verify category links are visible
    await expect(page.locator('[data-test="nav-power-tools"]')).toBeVisible();
    
    // Go back home
    await page.goto('/');
  });

  test('Legacy supplementary - Navigate to contact page', async ({ page }) => {
    await page.goto('/');

    // Navigate to contact page
    await page.locator('[data-test="nav-contact"]').click();
    await page.waitForURL(/\/contact/, { timeout: 10_000 });

    // Verify we're on the contact page
    await expect(page).toHaveURL(/\/contact/);
  });
});
