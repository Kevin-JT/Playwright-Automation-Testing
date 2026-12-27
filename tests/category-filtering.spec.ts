import { expect, test } from '@playwright/test';

test.describe('P1 public category filtering and navigation', () => {
  test('FILT-P-004 - Select a public category', async ({ page }) => {
    await page.goto('/');

    const categories = page.locator('input[name="category_id"]');
    await expect(categories.first()).toBeVisible();

    const hierarchy = await categories.evaluateAll((inputs) => {
      for (const input of inputs) {
        const container = input.closest('.checkbox');
        const descendants = Array.from(
          container?.querySelector(':scope > ul')?.querySelectorAll('input[name="category_id"]') ?? [],
        ).map((descendant) => (descendant as HTMLInputElement).value);
        if (descendants.length > 0) {
          return { parentId: (input as HTMLInputElement).value, descendantIds: descendants };
        }
      }
      return null;
    });
    expect(hierarchy).not.toBeNull();
    const { parentId, descendantIds } = hierarchy!;
    const expectedCategoryIds = [parentId, ...descendantIds];
    const parentCategory = page.locator(`input[name="category_id"][value="${parentId}"]`);

    const responsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        (() => {
          const categoryValue = response.request().postDataJSON()?.by_category;
          if (typeof categoryValue !== 'string') {
            return false;
          }
          const requestIds = categoryValue.split(',');
          return requestIds.length === expectedCategoryIds.length &&
            expectedCategoryIds.every((id) => requestIds.includes(id));
        })(),
      { timeout: 10_000 },
    );
    await parentCategory.check();
    const response = await responsePromise;
    await response.finished();
    expect(response.ok()).toBe(true);

    await expect(parentCategory).toBeChecked();
    for (const descendantId of descendantIds) {
      await expect(page.locator(`input[name="category_id"][value="${descendantId}"]`))
        .toBeChecked();
    }

    const checkedIds = await page
      .locator('input[name="category_id"]:checked')
      .evaluateAll((elements) =>
        elements.map((element) => (element as HTMLInputElement).value),
      );
    const body = await response.json() as {
      data?: Array<{ category?: { id?: string } }>;
    };
    expect(body.data?.length ?? 0).toBeGreaterThan(0);
    expect(new Set(checkedIds)).toEqual(new Set(expectedCategoryIds));
    const returnedCategoryIds = (body.data ?? []).map((product) => product.category?.id);
    expect(returnedCategoryIds.every((id) => id && descendantIds.includes(id))).toBe(true);
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  });

  test('FILT-P-005 - Select a second public category', async ({ page }) => {
    await page.goto('/');

    const categories = page.locator('input[name="category_id"]');
    await expect(categories.first()).toBeVisible();
    const hierarchy = await categories.evaluateAll((inputs) => {
      for (const input of inputs) {
        const container = input.closest('.checkbox');
        const child = container
          ?.querySelector(':scope > ul input[name="category_id"]') as HTMLInputElement | null;
        if (child) {
          return {
            parentId: (input as HTMLInputElement).value,
            childId: child.value,
          };
        }
      }
      return null;
    });
    expect(hierarchy).not.toBeNull();
    const { parentId, childId } = hierarchy!;
    const parentCategory = page.locator(`input[name="category_id"][value="${parentId}"]`);
    const childCategory = page.locator(`input[name="category_id"][value="${childId}"]`);

    const responsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        response.request().postDataJSON()?.by_category === childId,
      { timeout: 10_000 },
    );
    await childCategory.check();
    const response = await responsePromise;
    await response.finished();
    expect(response.ok()).toBe(true);

    await expect(childCategory).toBeChecked();
    await expect(parentCategory).not.toBeChecked();

    const body = await response.json() as {
      data?: Array<{ category?: { id?: string } }>;
    };
    expect(body.data?.length ?? 0).toBeGreaterThan(0);
    expect(body.data?.every((product) => product.category?.id === childId)).toBe(true);
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  });

  test('FILT-P-006 - Open named category route', async ({ page }) => {
    await page.goto('/');
    const categoryInputs = page.locator('input[name="category_id"]');
    await expect(categoryInputs.first()).toBeVisible();

    const handTools = await categoryInputs.evaluateAll((inputs) => {
      const input = inputs.find((element) =>
        element.closest('label')?.textContent?.trim() === 'Hand Tools',
      );
      if (!input) {
        return null;
      }
      const descendants = Array.from(
        input.closest('.checkbox')
          ?.querySelector(':scope > ul')
          ?.querySelectorAll('input[name="category_id"]') ?? [],
      ).map((descendant) => (descendant as HTMLInputElement).value);
      return {
        id: (input as HTMLInputElement).value,
        descendantIds: descendants,
      };
    });
    expect(handTools).not.toBeNull();
    const { descendantIds } = handTools!;
    expect(descendantIds.length).toBeGreaterThan(0);

    const responsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        response.request().postDataJSON()?.by_category_slug === 'hand-tools',
      { timeout: 10_000 },
    );
    await page.goto('/category/hand-tools');
    const response = await responsePromise;
    await response.finished();
    expect(response.ok()).toBe(true);

    await expect(page).toHaveURL(/\/category\/hand-tools$/);
    await expect(page.locator('[data-test="page-title"]')).toContainText('Hand Tools');
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();

    const names = await page
      .locator('a.card[data-test^="product-"] [data-test="product-name"]')
      .allTextContents();
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((name) => name.trim().length > 0)).toBe(true);

    const body = await response.json() as {
      data?: Array<{ category?: { id?: string; name?: string } }>;
    };
    expect(body.data?.length ?? 0).toBeGreaterThan(0);
    expect(body.data?.every((product) =>
      product.category?.id
        ? descendantIds.includes(product.category.id)
        : false,
    )).toBe(true);
  });

  test('FILT-N-001 - Show the empty state for an unknown category slug', async ({ page }) => {
    const slug = 'unknown-category-order9';
    const productResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      if (url.pathname !== '/products' || response.request().method() !== 'QUERY') {
        return false;
      }

      try {
        return response.request().postDataJSON().by_category_slug === slug;
      } catch {
        return false;
      }
    });
    const categoriesResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      if (url.pathname !== '/categories/tree' || response.request().method() !== 'QUERY') {
        return false;
      }

      try {
        return response.request().postDataJSON().by_category_slug === slug;
      } catch {
        return false;
      }
    });

    await page.goto(`/category/${slug}`);
    const [productResponse, categoriesResponse] = await Promise.all([
      productResponsePromise,
      categoriesResponsePromise,
    ]);
    await Promise.all([productResponse.finished(), categoriesResponse.finished()]);

    expect(productResponse.ok()).toBe(true);
    expect(categoriesResponse.ok()).toBe(true);
    const productResults = await productResponse.json() as {
      data: Array<{ id: string }>;
      total: number;
    };
    const categories = await categoriesResponse.json() as unknown[];
    expect(productResults.data).toHaveLength(0);
    expect(productResults.total).toBe(0);
    expect(categories).toHaveLength(0);

    await expect(page).toHaveURL(new RegExp(`/category/${slug}$`));
    await expect(page.locator('[data-test="page-title"]'))
      .toContainText('Unknown Category-order9');
    await expect(page.locator('[data-test="category-empty"]')).toBeVisible();
    await expect(page.locator('a.card[data-test^="product-"]')).toHaveCount(0);
  });
});
