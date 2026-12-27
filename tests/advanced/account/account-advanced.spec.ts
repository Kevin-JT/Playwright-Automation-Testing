import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  expectNoBlockedMutations,
  fulfillJson,
  installFailClosedGuard,
  mockCurrentUser,
  mockJwt,
  mockUserProfile,
  seedAuthToken,
  type BlockedMutation,
} from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Order 16 canonical ACC-* implementations (mocked frontend state; no real
// account or backend mutation). Official status remains TEST_ENV_REQUIRED
// where persistent backend storage would need verification.

const userToken = mockJwt('user');

const mockInvoice = {
  id: 'inv-1',
  invoice_number: 'INV-ORDER16-1',
  billing_street: '10 Mock Avenue',
  billing_city: 'Mock City',
  billing_state: 'Mock State',
  billing_country: 'US',
  billing_postal_code: '12345',
  invoice_date: '2026-01-15',
  created_at: '2026-01-15T00:00:00.000Z',
  subtotal: 20,
  total: 18,
  status: 'COMPLETED',
  status_message: '',
  additional_discount_percentage: 10,
  additional_discount_amount: 2,
  eco_discount_percentage: 0,
  eco_discount_amount: 0,
  payment: { payment_method: 'cash-on-delivery', payment_details: {} },
  invoicelines: [
    {
      id: 1,
      product_id: 'prod-1',
      product_name: 'Mock Account Product',
      quantity: 1,
      unit_price: 20,
     discount_percentage: 0,
      discounted_price: 20,
    },
  ],
};

const mockMessage = {
  id: 11,
  name: 'Mock User',
  email: 'advanced-order16@example.com',
  subject: 'Order16 question',
  message: 'Hello support, this is a synthetic message body.',
  status: 'NEW',
  created_at: '2026-01-15',
  user: { first_name: 'Mock', last_name: 'User' },
  replies: [
    {
      message: 'Synthetic support reply',
      created_at: '2026-01-16',
      user: { first_name: 'Support', last_name: 'Agent' },
    },
  ],
};

async function seedUser(
  page: Page,
  context: BrowserContext,
): Promise<BlockedMutation[]> {
  const blocked = await installFailClosedGuard(page);
  await seedAuthToken(context, userToken);
  await mockCurrentUser(page, mockUserProfile, userToken);
  return blocked;
}

async function openProfile(
  page: Page,
  context: BrowserContext,
): Promise<BlockedMutation[]> {
  const blocked = await seedUser(page, context);
  await page.route('**/totp/setup', async (route) => {
    await fulfillJson(route, 200, {
      qrCodeUrl: 'advanced-order16-qr-data',
      secret: 'ADVANCEDORDER16SECRET',
    });
  });
  await page.goto('/account/profile');
  await expect(page.locator('[data-test="first-name"]')).toHaveValue('Mock');
  return blocked;
}

const mockFavorite = (id: string, name: string) => ({
  id,
  product: {
    id: `prod-${id}`,
    name,
    description: `Synthetic ${name} description`,
    price: 10,
    product_image: { file_name: 'pliers01.avif' },
  },
});

test.describe('P0 advanced account scenarios', () => {
  test('ACC-P-001 | Open account overview', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    await page.goto('/account');
    await expect(page.locator('[data-test="page-title"]')).toBeVisible();
    for (const testId of ['nav-favorites', 'nav-profile', 'nav-invoices', 'nav-messages']) {
      await expect(page.locator(`[data-test="${testId}"]`)).toBeVisible();
    }
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-002 | Update valid profile', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/users/1`, async (route) => {
      if (route.request().method() === 'PUT') {
        bodies.push(route.request().postDataJSON());
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await route.continue();
    });

    await page.locator('[data-test="first-name"]').fill('Advanced');
    await page.locator('[data-test="phone"]').fill('+1 555 0100');
    await page.locator('[data-test="update-profile-submit"]').click();

    await expect(page.locator('.alert-success').first()).toBeVisible();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ first_name: 'Advanced', phone: '+1 555 0100' });
    expectNoBlockedMutations(blocked);
  });

  test('ACC-N-001 | Missing/invalid profile fields', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    const putBodies: unknown[] = [];
    await page.route(`${apiOrigin}/users/1`, async (route) => {
      if (route.request().method() === 'PUT') {
        putBodies.push(route.request().postDataJSON());
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await route.continue();
    });

    await page.locator('[data-test="first-name"]').fill('');
    await page.locator('[data-test="update-profile-submit"]').click();
    await expect(page.locator('.alert-danger').first()).toContainText(
      'Please correct the highlighted fields before saving.',
    );
    await expect(page.locator('[data-test="first-name"]')).toHaveClass(/is-invalid/);

    await page.locator('[data-test="first-name"]').fill('Mock');
    await page.locator('[data-test="phone"]').fill('abc!');
    await page.locator('[data-test="update-profile-submit"]').click();
    await expect(page.locator('.alert-danger').first()).toContainText(
      'Please enter a valid phone number',
    );
    await expect(page.locator('[data-test="phone"]')).toHaveClass(/is-invalid/);
    expect(putBodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-003 | Change valid password', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/users/change-password`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 200, { success: true });
    });

    await page.locator('[data-test="current-password"]').fill('Password1!');
    await page.locator('[data-test="new-password"]').fill('NewPass123!');
    await page.locator('[data-test="new-password-confirm"]').fill('NewPass123!');
    await page.locator('[data-test="change-password-submit"]').click();

    await expect(page.locator('.alert-success').first()).toBeVisible();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({
      current_password: 'Password1!',
      new_password: 'NewPass123!',
      new_password_confirmation: 'NewPass123!',
    });
    expectNoBlockedMutations(blocked);
  });

  test('ACC-N-002 | Weak/mismatched password', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/users/change-password`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 400, {
        message: 'New password confirmation does not match.',
      });
    });

    await page.locator('[data-test="current-password"]').fill('Password1!');
    await page.locator('[data-test="new-password"]').fill('NewPass123!');
    await page.locator('[data-test="new-password-confirm"]').fill('OtherPass123!');
    await page.locator('[data-test="change-password-submit"]').click();

    // The profile component posts without an invalid-form guard; the API
    // validation error is surfaced and no success state appears.
    await expect(page.locator('.alert-danger').first()).toContainText(
      'New password confirmation does not match.',
    );
    await expect(page.locator('.alert-success')).toHaveCount(0);
    expect(bodies).toHaveLength(1);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-N-003 | Wrong current password', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    await page.route(`${apiOrigin}/users/change-password`, async (route) => {
      await fulfillJson(route, 400, { message: 'Current password is incorrect.' });
    });

    await page.locator('[data-test="current-password"]').fill('WrongPass123!');
    await page.locator('[data-test="new-password"]').fill('NewPass123!');
    await page.locator('[data-test="new-password-confirm"]').fill('NewPass123!');
    await page.locator('[data-test="change-password-submit"]').click();

    await expect(page.locator('.alert-danger').first()).toContainText(
      'Current password is incorrect.',
    );
    await expect(page.locator('.alert-success')).toHaveCount(0);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-004 | Generate setup details', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    await expect(page.locator('[data-test="totp-secret"]')).toContainText(
      'ADVANCEDORDER16SECRET',
    );
    await expect(page.locator('[data-test="totp-code"]')).toBeVisible();
    await expect(page.locator('[data-test="verify-totp"]')).toBeVisible();
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-005 | Verify valid code', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/totp/verify`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 200, { success: true });
    });

    await page.locator('[data-test="totp-code"]').fill('123456');
    await page.locator('[data-test="verify-totp"]').click();

    await expect(page.locator('[data-test="totp-success"]')).toContainText(
      'TOTP verified and enabled successfully.',
    );
    expect(bodies).toEqual([{ totp: '123456' }]);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-N-004 | Invalid code', async ({ page, context }) => {
    const blocked = await openProfile(page, context);
    await page.route(`${apiOrigin}/totp/verify`, async (route) => {
      await fulfillJson(route, 401, { message: 'Unauthorized' });
    });

    await page.locator('[data-test="totp-code"]').fill('000000');
    await page.locator('[data-test="verify-totp"]').click();

    await expect(page.locator('[data-test="totp-error"]')).toContainText(
      'Invalid TOTP code. Please try again.',
    );
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-007 | Empty favorites', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    await page.route(`${apiOrigin}/favorites`, async (route) => {
      await fulfillJson(route, 200, []);
    });
    await page.goto('/account/favorites');
    await expect(page.locator('[data-test="page-title"]')).toBeVisible();
    await expect(page.locator('[data-test^="favorite-"]')).toHaveCount(0);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-006 | Remove favorite', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    const favorites = [
      mockFavorite('fav-1', 'Mock Favorite One'),
      mockFavorite('fav-2', 'Mock Favorite Two'),
    ];
    const deleted: string[] = [];
    await page.route(`${apiOrigin}/favorites`, async (route) => {
      await fulfillJson(route, 200, favorites);
    });
    await page.route(`${apiOrigin}/favorites/fav-1`, async (route) => {
      deleted.push(route.request().method());
      favorites.splice(0, 1);
      await fulfillJson(route, 200, { success: true });
    });

    await page.goto('/account/favorites');
    await expect(page.locator('[data-test="product-name"]').first()).toHaveText(
      'Mock Favorite One',
    );
    await page.locator('[data-test="favorite-fav-1"] [data-test="delete"]').click();

    await expect(page.locator('[data-test="product-name"]')).toHaveText(['Mock Favorite Two']);
    expect(deleted).toEqual(['DELETE']);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-008 | Add favorite', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/favorites`, async (route) => {
      if (route.request().method() === 'POST') {
        bodies.push(route.request().postDataJSON());
        await fulfillJson(route, 201, { id: 'fav-new' });
        return;
      }
      await fulfillJson(route, 200, [mockFavorite('fav-new', 'Mock Favorite One')]);
    });

    await page.goto('/');
    const firstCard = page.locator('a.card[data-test^="product-"]').first();
    const href = await firstCard.getAttribute('href');
    expect(href).toBeTruthy();
    await firstCard.click();
    await expect(page.locator('[data-test="add-to-favorites"]')).toBeVisible();
    await page.locator('[data-test="add-to-favorites"]').click();

    await expect(page.locator('.toast-success').first()).toBeVisible();
    expect(bodies).toHaveLength(1);

    await page.goto('/account/favorites');
    await expect(page.locator('[data-test="product-name"]').first()).toBeVisible();
    expectNoBlockedMutations(blocked);
  });

  test('ACC-N-005 | Duplicate favorite', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    await page.route(`${apiOrigin}/favorites`, async (route) => {
      if (route.request().method() === 'POST') {
        await fulfillJson(route, 400, { message: 'Duplicate Entry' });
        return;
      }
      await fulfillJson(route, 200, [mockFavorite('fav-1', 'Mock Favorite One')]);
    });

    await page.goto('/');
    await page.locator('a.card[data-test^="product-"]').first().click();
    await page.locator('[data-test="add-to-favorites"]').click();

    await expect(page.locator('.toast-error').first()).toBeVisible();
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-009 | View invoices', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    const second = { ...mockInvoice, id: 'inv-2', invoice_number: 'INV-ORDER16-2' };
    await page.route(`${apiOrigin}/invoices*`, async (route) => {
      await fulfillJson(route, 200, {
        data: [mockInvoice, second],
        total: 2,
        current_page: 1,
        last_page: 1,
        per_page: 9,
        from: 1,
        to: 2,
      });
    });
    await page.goto('/account/invoices');
    await expect(page.getByText('INV-ORDER16-1')).toBeVisible();
    await expect(page.getByText('INV-ORDER16-2')).toBeVisible();
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-010 | Empty invoice list', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    await page.route(`${apiOrigin}/invoices*`, async (route) => {
      await fulfillJson(route, 200, {
        data: [],
        total: 0,
        current_page: 1,
        last_page: 1,
        per_page: 9,
        from: 0,
        to: 0,
      });
    });
    await page.goto('/account/invoices');
    await expect(page.locator('[data-test="page-title"]')).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(0);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-011 | Open valid invoice', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    await page.route(`${apiOrigin}/invoices/inv-1`, async (route) => {
      await fulfillJson(route, 200, mockInvoice);
    });
    await page.route(`${apiOrigin}/invoices/INV-ORDER16-1/download-pdf-status`, async (route) => {
      await fulfillJson(route, 200, { status: 'COMPLETED' });
    });

    await page.goto('/account/invoices/inv-1');
    await expect(page.locator('[data-test="invoice-number"]')).toHaveValue('INV-ORDER16-1');
    await expect(page.locator('[data-test="download-invoice"]')).toBeEnabled();
    expectNoBlockedMutations(blocked);
  });

  test('ACC-N-007 | Open another user invoice', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    await page.route(`${apiOrigin}/invoices/inv-other`, async (route) => {
      await fulfillJson(route, 403, { message: 'Forbidden' });
    });
    await page.route(`${apiOrigin}/invoices/*/download-pdf-status`, async (route) => {
      await fulfillJson(route, 403, { message: 'Forbidden' });
    });

    await page.goto('/account/invoices/inv-other');
    // The detail component has no rendered error state for a failed
    // invoice fetch: with a 403 the invoice form (including the invoice
    // number field and download control) is never rendered at all.
    await expect(page.locator('[data-test="invoice-number"]')).toHaveCount(0);
    await expect(page.locator('[data-test="download-invoice"]')).toHaveCount(0);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-012 | View message list', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    await page.route(`${apiOrigin}/messages*`, async (route) => {
      await fulfillJson(route, 200, {
        data: [mockMessage],
        total: 1,
        current_page: 1,
        last_page: 1,
        per_page: 9,
        from: 1,
        to: 1,
      });
    });
    await page.goto('/account/messages');
    await expect(page.getByText('Order16 question')).toBeVisible();
    await expect(page.locator('.badge').first()).toContainText('NEW');
    expectNoBlockedMutations(blocked);
  });

  test('ACC-P-013 | Reply to message', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    const detail = structuredClone(mockMessage);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/messages/11`, async (route) => {
      await fulfillJson(route, 200, detail);
    });
    await page.route(`${apiOrigin}/messages/11/reply`, async (route) => {
      const body = route.request().postDataJSON() as { message: string };
      bodies.push(body);
      detail.replies.push({
        message: body.message,
        created_at: '2026-01-17',
        user: { first_name: 'Mock', last_name: 'User' },
      });
      await fulfillJson(route, 200, detail);
    });

    await page.goto('/account/messages/11');
    await expect(page.getByText('Hello support, this is a synthetic message body.')).toBeVisible();
    await page.locator('[data-test="message"]').fill('Synthetic reply from Order 16.');
    await page.locator('[data-test="reply-submit"]').click();

    await expect(page.getByText('Synthetic reply from Order 16.')).toBeVisible();
    expect(bodies).toEqual([{ message: 'Synthetic reply from Order 16.' }]);
    expectNoBlockedMutations(blocked);
  });

  test('ACC-N-008 | Empty/invalid reply', async ({ page, context }) => {
    const blocked = await seedUser(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/messages/11`, async (route) => {
      await fulfillJson(route, 200, mockMessage);
    });
    await page.route(`${apiOrigin}/messages/11/reply`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 400, { message: ['Reply message is required.'] });
    });

    await page.goto('/account/messages/11');
    await page.locator('[data-test="reply-submit"]').click();

    // The form has no validators, so the empty reply reaches the mocked
    // API and is rejected there; the rendered reply list is unchanged.
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toEqual({ message: '' });
    await expect(page.getByText('Synthetic support reply')).toBeVisible();
    await expect(page.locator('[data-test="message"]')).toHaveValue('');
    expectNoBlockedMutations(blocked);
  });
});
