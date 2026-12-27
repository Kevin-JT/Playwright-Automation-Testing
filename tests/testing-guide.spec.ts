import { expect, test } from '@playwright/test';

test.describe('P2 public testing guide', () => {
  test('NAV-P-007 - Open testing guide', async ({ page }) => {
    await page.goto('/');

    const testingGuideButton = page.getByRole('button', { name: 'Testing Guide' });
    await expect(testingGuideButton).toBeVisible();
    await testingGuideButton.click();

    await expect(page.locator('#testing-split-screen')).toBeVisible();
    await expect(page.locator('#testing-split-screen')).toContainText(
      'View the Documentation',
    );
  });
});
