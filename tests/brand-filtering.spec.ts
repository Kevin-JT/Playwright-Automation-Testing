import { expect, test } from '@playwright/test';

function hasSamePayload(
  actual: Record<string, unknown>,
  expected: Record<string, unknown>,
): boolean {
  const expectedKeys = Object.keys(expected);
  return Object.keys(actual).length === expectedKeys.length &&
    expectedKeys.every((key) => actual[key] === expected[key]);
}

function hasSamePayloadExceptPage(
  actual: Record<string, unknown>,
  expected: Record<string, unknown>,
): boolean {
  const { page: actualPage, ...actualFilters } = actual;
  const { page: expectedPage, ...expectedFilters } = expected;
  return actualPage !== undefined &&
    expectedPage !== undefined &&
    hasSamePayload(actualFilters, expectedFilters);
}

test.describe('P1 public brand filtering', () => {
  test('FILT-P-001 - Select one brand', async ({ page }) => {
    await page.goto('/');

    const brands = page.locator('input[name="brand_id"]');
    await expect(brands.first()).toBeVisible();
    const selectedBrand = brands.first();
    const brandId = await selectedBrand.getAttribute('value');
    expect(brandId).toBeTruthy();

    const responsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        response.request().postDataJSON()?.by_brand === brandId,
      { timeout: 10_000 },
    );
    await selectedBrand.check();
    await expect(selectedBrand).toBeChecked();
    const response = await responsePromise;
    await response.finished();
    expect(response.ok()).toBe(true);

    const body = await response.json() as {
      data?: Array<{ brand?: { id?: string } }>;
    };
    expect(body.data?.length ?? 0).toBeGreaterThan(0);
    expect(body.data?.every((product) => product.brand?.id === brandId)).toBe(true);
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  });

  test('FILT-P-002 - Combine two brands', async ({ page }) => {
    await page.goto('/');

    const brands = page.locator('input[name="brand_id"]');
    await expect(brands.first()).toBeVisible();
    expect(await brands.count()).toBeGreaterThanOrEqual(2);

    const firstBrandId = await brands.nth(0).getAttribute('value');
    const secondBrandId = await brands.nth(1).getAttribute('value');
    expect(firstBrandId).toBeTruthy();
    expect(secondBrandId).toBeTruthy();
    const selectedIds = new Set([firstBrandId as string, secondBrandId as string]);

    const firstResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        response.request().postDataJSON()?.by_brand === firstBrandId,
      { timeout: 10_000 },
    );
    await brands.nth(0).check();
    const firstResponse = await firstResponsePromise;
    await firstResponse.finished();
    expect(firstResponse.ok()).toBe(true);

    const secondResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        (
          response.request().postDataJSON()?.by_brand
            ?.split(',')
            .every((id: string) => selectedIds.has(id)) ?? false
        ) &&
        selectedIds.size === new Set(
          (response.request().postDataJSON()?.by_brand ?? '').split(','),
        ).size,
      { timeout: 10_000 },
    );
    await brands.nth(1).check();
    const secondResponse = await secondResponsePromise;
    await secondResponse.finished();
    expect(secondResponse.ok()).toBe(true);

    const body = await secondResponse.json() as {
      data?: Array<{ brand?: { id?: string } }>;
    };
    expect(body.data?.length ?? 0).toBeGreaterThan(0);
    const representedIds = new Set(
      (body.data ?? [])
        .map((product) => product.brand?.id)
        .filter((id): id is string => typeof id === 'string'),
    );
    expect(representedIds.size).toBeGreaterThanOrEqual(2);
    expect(Array.from(representedIds).every((id) => selectedIds.has(id))).toBe(true);
    expect(Array.from(selectedIds).every((id) => representedIds.has(id))).toBe(true);
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  });

  test('FILT-P-003 - Clear one brand filter', async ({ page }) => {
    const initialResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        (() => {
          const payload = response.request().postDataJSON() ?? {};
          return !('by_brand' in payload) &&
            !('by_category' in payload) &&
            !('by_category_slug' in payload);
        })(),
      { timeout: 10_000 },
    );
    await page.goto('/');
    const initialResponse = await initialResponsePromise;
    await initialResponse.finished();
    expect(initialResponse.ok()).toBe(true);
    const initialPayload = initialResponse.request().postDataJSON() as Record<string, unknown>;
    const initialBody = await initialResponse.json() as {
      data?: Array<{ id?: string; brand?: { id?: string } }>;
    };
    const initialProductIds = new Set(
      (initialBody.data ?? [])
        .map((product) => product.id)
        .filter((id): id is string => typeof id === 'string'),
    );
    const initialBrandIds = new Set(
      (initialBody.data ?? [])
        .map((product) => product.brand?.id)
        .filter((id): id is string => typeof id === 'string'),
    );
    expect(initialProductIds.size).toBeGreaterThan(0);
    expect(initialBrandIds.size).toBeGreaterThan(0);

    const brands = page.locator('input[name="brand_id"]');
    await expect(brands.first()).toBeVisible();
    const selectedBrandId = await brands.first().getAttribute('value');
    expect(selectedBrandId).toBeTruthy();

    const filteredResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        response.request().postDataJSON()?.by_brand === selectedBrandId,
      { timeout: 10_000 },
    );
    await brands.first().check();
    await expect(brands.first()).toBeChecked();
    const filteredResponse = await filteredResponsePromise;
    await filteredResponse.finished();
    expect(filteredResponse.ok()).toBe(true);

    const resetResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/products') &&
        response.request().method() === 'QUERY' &&
        (() => {
          const payload = response.request().postDataJSON() ?? {};
          return !('by_brand' in payload) &&
            hasSamePayloadExceptPage(payload, initialPayload);
        })(),
      { timeout: 10_000 },
    );
    await brands.first().uncheck();
    await expect(brands.first()).not.toBeChecked();
    const resetResponse = await resetResponsePromise;
    await resetResponse.finished();
    expect(resetResponse.ok()).toBe(true);
    const resetPayload = resetResponse.request().postDataJSON() as Record<string, unknown>;
    expect(resetPayload).not.toHaveProperty('by_brand');
    expect(hasSamePayloadExceptPage(resetPayload, initialPayload)).toBe(true);

    const body = await resetResponse.json() as {
      data?: Array<{ id?: string; brand?: { id?: string } }>;
    };
    expect(body.data?.length ?? 0).toBeGreaterThan(0);
    const resetProductIds = new Set(
      (body.data ?? [])
        .map((product) => product.id)
        .filter((id): id is string => typeof id === 'string'),
    );
    expect(resetProductIds).toEqual(initialProductIds);
    await expect(page.locator('a.card[data-test^="product-"]').first()).toBeVisible();
  });
});
