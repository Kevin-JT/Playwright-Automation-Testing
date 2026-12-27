import { expect, test } from '@playwright/test';

test.describe('P2 public navigation and pages', () => {
  test('NAV-P-001 - Browse public navigation while unauthenticated', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('[data-test="nav-home"]')).toBeVisible();
    await expect(page.locator('[data-test="nav-sign-in"]')).toBeVisible();
    await expect(page.locator('[data-test="nav-contact"]')).toBeVisible();

    await page.locator('[data-test="nav-categories"]').click();
    await expect(page.locator('[data-test="nav-hand-tools"]')).toBeVisible();
    await expect(page.locator('[data-test="nav-power-tools"]')).toBeVisible();

    await page.locator('[data-test="nav-contact"]').click();
    await expect(page).toHaveURL(/\/contact$/);
  });

  test('NAV-P-004 - Switch supported language', async ({ page }) => {
    await page.goto('/');

    // Verify English is the default
    await expect(page.locator('[data-test="nav-home"]')).toHaveText('Home');

    const languages = ['de', 'el', 'en', 'es', 'fr', 'nl', 'tr'];

    // Open language dropdown once
    await page.locator('[data-test="language-select"]').click();
    await expect(page.locator('[data-test="lang-tr"]')).toBeVisible();

    for (const lang of languages) {
      // Select the language
      await page.locator(`[data-test="lang-${lang}"]`).click();
      // The assertions below auto-wait for the transloco update.
      // Verify the language control shows the selected language
      await expect(page.locator('[data-test="language-select"]')).toContainText(lang.toUpperCase());
      // Verify the home navigation text matches the expected translation
      const expectedHomeText: string = {
        de: 'Start',
        el: 'Αρχική',
        en: 'Home',
        es: 'Inicio',
        fr: 'Accueil',
        nl: 'Home',
        tr: 'Anasayfa',
      }[lang]!;
      await expect(page.locator('[data-test="nav-home"]')).toHaveText(expectedHomeText);
      // Re-open dropdown for next selection
      await page.locator('[data-test="language-select"]').click();
      await expect(page.locator('[data-test="lang-tr"]')).toBeVisible();
    }
  });

  test('NAV-P-005 - Open privacy policy', async ({ page }) => {
    await page.goto('/privacy');

    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.locator('h1')).not.toBeEmpty();
    await expect(page.locator('body')).toContainText('Effective Date');
  });
});
