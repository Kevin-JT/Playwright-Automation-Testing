import { expect, test } from '@playwright/test';

test.describe('P2 public footer destinations', () => {
  test('NAV-P-006 - Open footer course destination', async ({ page, context }) => {
    await page.goto('/');

    const footerExplore = page.locator('[data-test="footer-explore"]');
    await expect(footerExplore).toBeVisible();

    const coursesLink = footerExplore.locator('[data-test="footer-learn-courses"]');
    await expect(coursesLink).toBeVisible();
    await expect(coursesLink).toHaveAttribute('target', '_blank');
    await expect(coursesLink).toHaveAttribute('rel', 'noopener');
    await expect(coursesLink).toHaveAttribute('href', 'https://onlinecourses.testsmith.io');

    const spectorLink = footerExplore.locator('[data-test="footer-learn-spector"]');
    await expect(spectorLink).toHaveAttribute('href', 'https://api-spector.dev');
    await expect(spectorLink).toHaveAttribute('target', '_blank');
    await expect(spectorLink).toHaveAttribute('rel', 'noopener');

    const githubLink = footerExplore.locator('[data-test="footer-learn-github"]');
    await expect(githubLink).toHaveAttribute(
      'href',
      'https://github.com/testsmith-io/practice-software-testing',
    );
    await expect(githubLink).toHaveAttribute('target', '_blank');
    await expect(githubLink).toHaveAttribute('rel', 'noopener');

    const popupPromise = context.waitForEvent('page', { timeout: 15_000 });
    await coursesLink.click();
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded');

    expect(popup.url()).toContain('onlinecourses.testsmith.io');
    await popup.close();
  });
});
