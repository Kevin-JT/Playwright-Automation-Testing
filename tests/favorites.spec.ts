import { expect, test } from '@playwright/test';
import { apiOrigin } from '../utils/env';

test.describe('P1 mocked unauthorized favorite', () => {
  test('ACC-N-006 - Unauthorized favorite', async ({ page }) => {
    const favoriteRequests: Array<{ product_id?: string }> = [];
    const blockedUnexpectedMutations: string[] = [];

    await page.route(`${apiOrigin}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());

      if (request.method() === 'POST' && url.pathname === '/favorites') {
        favoriteRequests.push(request.postDataJSON() as { product_id?: string });
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Unauthorized' }),
        });
        return;
      }

      if (request.method() === 'GET' || request.method() === 'QUERY') {
        await route.continue();
        return;
      }

      blockedUnexpectedMutations.push(`${request.method()} ${url.pathname}`);
      await route.abort();
    });

    await page.goto('/');
    const firstProductCard = page.locator('a.card[data-test^="product-"]').first();
    await expect(firstProductCard).toBeVisible();
    const productTestId = await firstProductCard.getAttribute('data-test');
    expect(productTestId).toMatch(/^product-.+/);
    const productId = productTestId!.slice('product-'.length);

    await firstProductCard.click();
    await expect(page).toHaveURL(/\/product\/[^/]+$/);
    expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(`/product/${productId}`);
    await expect(page.locator('[data-test="product-name"]')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();

    const favoriteResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === '/favorites' && response.request().method() === 'POST';
    });
    await page.locator('[data-test="add-to-favorites"]').click();
    const favoriteResponse = await favoriteResponsePromise;
    expect(favoriteResponse.status()).toBe(401);

    const unauthorizedToast = page
      .getByRole('alert')
      .filter({ hasText: 'Unauthorized, can not add product to your favorite list.' });
    await expect(unauthorizedToast).toBeVisible();
    await expect(unauthorizedToast).toHaveText(
      'Unauthorized, can not add product to your favorite list.',
    );

    expect(favoriteRequests).toEqual([{ product_id: productId }]);
    expect(blockedUnexpectedMutations).toHaveLength(0);
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
    expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(`/product/${productId}`);
  });
});
