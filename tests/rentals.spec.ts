import { expect, test, type Page } from '@playwright/test';

async function openFirstRentalDetail(page: Page): Promise<void> {
  await page.goto('/rentals');

  await expect(page.locator('[data-test="page-title"]')).not.toBeEmpty();

  const rentalCards = page.locator('[data-test^="product-"]');
  await expect(rentalCards.first()).toBeVisible();
  expect(await rentalCards.count()).toBeGreaterThan(0);

  await rentalCards.first().click();
  await expect(page).toHaveURL(/\/product\/[^/]+$/);
  await expect(page.locator('[data-test="product-name"]')).toBeVisible();
}

function parseDisplayedPrice(text: string): number {
  const normalized = text.trim();
  if (!normalized) {
    throw new Error('Rental price text was empty.');
  }

  const currencyValue = normalized.replace(/[$\s]/g, '');
  const validCommaFormat = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
  const validPlainFormat = /^\d+(?:\.\d+)?$/;
  if (
    (currencyValue.includes(',') && !validCommaFormat.test(currencyValue)) ||
    (!currencyValue.includes(',') && !validPlainFormat.test(currencyValue))
  ) {
    throw new Error(`Rental price text did not contain a valid numeric price: ${normalized}`);
  }

  const parsed = Number(currencyValue.replace(/,/g, ''));
  if (!Number.isFinite(parsed)) {
    throw new Error(`Rental price text was not finite: ${normalized}`);
  }
  return parsed;
}

test.describe('P2 public rental products', () => {
  test('RENT-P-001 - Browse rental products', async ({ page }) => {
    await page.goto('/rentals');

    await expect(page.locator('[data-test="page-title"]')).not.toBeEmpty();

    const rentalCards = page.locator('[data-test^="product-"]');
    await expect(rentalCards.first()).toBeVisible();
    expect(await rentalCards.count()).toBeGreaterThan(0);

    const firstCard = rentalCards.first();
    const cardName = (await firstCard.locator('h5').textContent())?.trim();
    const cardDescription = (await firstCard.locator('.card-text').textContent())?.trim();
    expect(cardName?.length).toBeGreaterThan(0);
    expect(cardDescription?.length).toBeGreaterThan(0);

    await firstCard.click();
    await expect(page).toHaveURL(/\/product\/[^/]+$/);
    await expect(page.locator('[data-test="product-name"]')).toHaveText(
      cardName as string,
    );

    await expect(page.locator('[data-test="product-description"]')).not.toBeEmpty();
    const unitPrice = (await page.locator('[data-test="unit-price"]').textContent())?.trim();
    expect(unitPrice?.length).toBeGreaterThan(0);
  });

  test('RENT-P-002 - Change rental duration', async ({ page }) => {
    await openFirstRentalDetail(page);

    const duration = page.locator('#duration');
    const totalPrice = page.locator('#total-price');
    await expect(duration).toHaveText('1');
    await expect(totalPrice).not.toBeEmpty();

    const hourlyPriceText = await page
      .locator('[data-test="offer-price"]')
      .count()
      .then(async (offerCount) => {
        if (offerCount > 0) {
          return (await page.locator('[data-test="offer-price"]').textContent())?.trim() ?? '';
        }
        return (await page.locator('[data-test="unit-price"]').textContent())?.trim() ?? '';
      });
    const hourlyPrice = parseDisplayedPrice(hourlyPriceText);
    expect(parseDisplayedPrice(await totalPrice.textContent() ?? '')).toBe(
      Number((hourlyPrice * 1).toFixed(2)),
    );

    const slider = page.locator('[role="slider"]');
    await expect(slider).toBeVisible();
    await expect(slider).toHaveAttribute('aria-valuemin', '1');
    await expect(slider).toHaveAttribute('aria-valuemax', '10');
    await expect(slider).toHaveAttribute('aria-valuenow', '1');

    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(duration).toHaveText('2');
    await expect(slider).toHaveAttribute('aria-valuenow', '2');
    expect(parseDisplayedPrice(await totalPrice.textContent() ?? '')).toBe(
      Number((hourlyPrice * 2).toFixed(2)),
    );

    await slider.focus();
    for (let step = 2; step < 10; step += 1) {
      await page.keyboard.press('ArrowRight');
    }
    await expect(duration).toHaveText('10');
    await expect(slider).toHaveAttribute('aria-valuenow', '10');
    expect(parseDisplayedPrice(await totalPrice.textContent() ?? '')).toBe(
      Number((hourlyPrice * 10).toFixed(2)),
    );
  });
});
