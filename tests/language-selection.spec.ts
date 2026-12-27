import { expect, test } from '@playwright/test';
import { languageTestData } from '../test-data/auth';

test.describe('P2 live-safe language fallback and persistence', () => {
  test('NAV-N-002 - Unsupported language code', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (error) => pageErrors.push(error));

    await page.addInitScript((language) => {
      localStorage.setItem('language', language);
    }, languageTestData.unsupported);

    await page.goto('/');
    await expect(page.locator('[data-test="language-select"]')).toContainText('EN');
    await expect(page.locator('[data-test="nav-home"]')).toHaveText('Home');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await page.evaluate(() => localStorage.getItem('language'))).toBe(
      languageTestData.unsupported,
    );
    expect(pageErrors).toHaveLength(0);
  });

  test('NAV-P-008 - Restore persisted supported language', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (error) => pageErrors.push(error));

    await page.goto('/');

    const languageSelect = page.locator('[data-test="language-select"]');
    await expect(languageSelect).toContainText('EN');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await languageSelect.click();
    await page.locator(`[data-test="lang-${languageTestData.supported}"]`).click();

    await expect(languageSelect).toContainText('DE');
    await expect(page.locator('html')).toHaveAttribute('lang', languageTestData.supported);
    await expect(page.locator('[data-test="nav-home"]')).toHaveText('Start');
    await expect(page.locator('[data-test="nav-sign-in"]')).toHaveText('Einloggen');
    expect(await page.evaluate(() => localStorage.getItem('language'))).toBe(
      languageTestData.supported,
    );

    await page.reload();

    await expect(languageSelect).toContainText('DE');
    await expect(page.locator('html')).toHaveAttribute('lang', languageTestData.supported);
    await expect(page.locator('[data-test="nav-home"]')).toHaveText('Start');
    await expect(page.locator('[data-test="nav-sign-in"]')).toHaveText('Einloggen');
    expect(await page.evaluate(() => localStorage.getItem('language'))).toBe(
      languageTestData.supported,
    );
    expect(pageErrors).toHaveLength(0);
  });
});
