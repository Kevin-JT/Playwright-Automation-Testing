import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  expectNoBlockedMutations,
  fulfillJson,
  installFailClosedGuard,
  mockAdminProfile,
  mockCurrentUser,
  mockJwt,
  mockUserProfile,
  seedAuthToken,
} from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Canonical Order 16 ADM-* implementations. Administrator state is a
// synthetic JWT only; every API mutation is intercepted by a local
// stateful mock store closure. No real admin action occurs.

async function seedAdmin(
  page: Page,
  context: BrowserContext,
): Promise<Awaited<ReturnType<typeof installFailClosedGuard>>> {
  const blocked = await installFailClosedGuard(page);
  const adminToken = mockJwt('admin', mockAdminProfile.email);
  await seedAuthToken(context, adminToken);
  await mockCurrentUser(page, mockAdminProfile, adminToken);
  return blocked;
}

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
  status: 'AWAITING_FULFILLMENT',
  status_message: '',
  payment: { payment_method: 'cash-on-delivery', payment_details: {} },
  invoicelines: [],
};

const mockAdminMessage = {
  id: 11,
  name: 'Mock User',
  email: 'advanced-order16@example.com',
  subject: 'Order16 question',
  message: 'Hello support, synthetic message.',
  status: 'NEW',
  created_at: '2026-01-15',
  user: { first_name: 'Mock', last_name: 'User' },
  replies: [],
};

test.describe('P0 advanced administration scenarios', () => {
  test('ADM-P-001 | Admin dashboard access', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    await page.route(`${apiOrigin}/reports/total-sales-of-years*`, async (route) => {
      await fulfillJson(route, 200, [{ year: 2026, total: 123.45 }]);
    });
    await page.route(`${apiOrigin}/invoices*`, async (route) => {
      await fulfillJson(route, 200, {
        data: [mockInvoice],
        total: 1,
        current_page: 1,
        last_page: 1,
        per_page: 9,
        from: 1,
        to: 1,
      });
    });

    await page.goto('/admin/dashboard');
    await expect(page.locator('[data-test="page-title"]')).toHaveText('Sales over the years');
    await expect(page.getByText('INV-ORDER16-1')).toBeVisible();
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-001 | User route denied', async ({ page, context }) => {
    const blocked = await installFailClosedGuard(page);
    const userToken = mockJwt('user');
    await seedAuthToken(context, userToken);
    await mockCurrentUser(page, mockUserProfile, userToken);

    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/auth\/login$/);
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-002 | Add/edit/delete brand', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const brands = [{ id: 'brand-1', name: 'Mock Brand', slug: 'mock-brand' }];
    const mutations: string[] = [];

    await page.route(`${apiOrigin}/brands/search`, async (route) => {
      const body = route.request().postDataJSON() as { q?: string };
      await fulfillJson(route, 200, brands.filter((b) => b.name.includes(body.q ?? '')));
    });
    await page.route(`${apiOrigin}/brands`, async (route) => {
      if (route.request().method() === 'POST') {
        mutations.push('POST');
        const body = route.request().postDataJSON() as { name: string; slug: string };
        const created = { ...body, id: 'brand-2' };
        brands.push(created);
        await fulfillJson(route, 201, created);
        return;
      }
      await fulfillJson(route, 200, brands);
    });
    await page.route(`${apiOrigin}/brands/brand-2`, async (route) => {
      const brand = brands.find((b) => b.id === 'brand-2');
      if (route.request().method() === 'PUT') {
        mutations.push('PUT');
        Object.assign(brand as object, route.request().postDataJSON());
        await fulfillJson(route, 200, brand);
        return;
      }
      if (route.request().method() === 'DELETE') {
        mutations.push('DELETE');
        brands.splice(brands.indexOf(brand as (typeof brands)[number]), 1);
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await fulfillJson(route, 200, brand);
    });
    await page.route(`${apiOrigin}/brands/brand-1`, async (route) => {
      await fulfillJson(route, 200, brands[0]);
    });

    await page.goto('/admin/brands');
    await expect(page.getByText('Mock Brand')).toBeVisible();

    await page.locator('[data-test="brand-add"]').click();
    await page.locator('[data-test="name"]').fill('Order16 Brand');
    await page.locator('[data-test="slug"]').fill('order16-brand');
    await page.locator('[data-test="brand-submit"]').click();
    await expect(page.locator('[data-test="brand-saved"]')).toBeVisible();

    await page.locator('[data-test="back"]').click();
    await expect(page.getByText('Order16 Brand')).toBeVisible();

    await page.locator('[data-test="brand-brand-2-edit"]').click();
    await page.locator('[data-test="name"]').fill('Order16 Brand Edited');
    await page.locator('[data-test="brand-submit"]').click();
    await expect(page.locator('[data-test="brand-saved"]')).toBeVisible();

    await page.locator('[data-test="back"]').click();
    await expect(page.getByText('Order16 Brand Edited')).toBeVisible();

    await page.locator('[data-test="brand-brand-2-delete"]').click();
    await expect(page.locator('.toast-success').first()).toContainText('Brand deleted.');
    await expect(page.getByText('Order16 Brand Edited')).toHaveCount(0);
    expect(mutations).toEqual(['POST', 'PUT', 'DELETE']);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-009 | Invalid/duplicate brand', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/brands`, async (route) => {
      if (route.request().method() === 'POST') {
        bodies.push(route.request().postDataJSON());
        await fulfillJson(route, 422, { message: 'The name has already been taken.' });
        return;
      }
      await fulfillJson(route, 200, [{ id: 'brand-1', name: 'Mock Brand', slug: 'mock-brand' }]);
    });

    await page.goto('/admin/brands/add');
    await page.locator('[data-test="brand-submit"]').click();
    await expect(page.locator('[data-test="name-error"]')).toBeVisible();
    await expect(page.locator('[data-test="slug-error"]')).toBeVisible();
    expect(bodies).toHaveLength(0);

    await page.locator('[data-test="name"]').fill('Mock Brand');
    await page.locator('[data-test="slug"]').fill('mock-brand');
    await page.locator('[data-test="brand-submit"]').click();
    await expect.poll(() => bodies.length).toBe(1);
    // Duplicate is prevented: no saved confirmation appears.
    await expect(page.locator('[data-test="brand-saved"]')).toHaveCount(0);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-003 | Add/edit/delete category', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const categories = [
      { id: 1, parent_id: null, name: 'Mock Category', slug: 'mock-category' },
    ];
    const mutations: string[] = [];

    await page.route(`${apiOrigin}/categories/search`, async (route) => {
      await fulfillJson(route, 200, categories);
    });
    await page.route(`${apiOrigin}/categories/tree/2`, async (route) => {
      if (route.request().method() === 'GET') {
        await fulfillJson(route, 200, categories[1]);
        return;
      }
      await route.continue();
    });
    await page.route(`${apiOrigin}/categories`, async (route) => {
      if (route.request().method() === 'POST') {
        mutations.push('POST');
        const body = route.request().postDataJSON() as { name: string; slug: string; parent_id: unknown };
        const created = { ...body, id: 2 };
        categories.push(created as (typeof categories)[number]);
        await fulfillJson(route, 201, created);
        return;
      }
      await fulfillJson(route, 200, categories);
    });
    await page.route(`${apiOrigin}/categories/2`, async (route) => {
      const category = categories[1];
      if (route.request().method() === 'PUT') {
        mutations.push('PUT');
        const body = route.request().postDataJSON() as Record<string, unknown>;
        delete body.id;
        Object.assign(category as object, body);
        await fulfillJson(route, 200, category);
        return;
      }
      if (route.request().method() === 'DELETE') {
        mutations.push('DELETE');
        categories.splice(1, 1);
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await fulfillJson(route, 200, category);
    });

    await page.goto('/admin/categories');
    await expect(page.getByText('Mock Category')).toBeVisible();

    await page.locator('[data-test="category-add"]').click();
    await page.locator('[data-test="parent-id"]').selectOption('1');
    await page.locator('[data-test="name"]').fill('Order16 Category');
    await page.locator('[data-test="slug"]').fill('order16-category');
    await page.locator('[data-test="category-submit"]').click();
    await expect(page.locator('.alert-success').first()).toBeVisible();

    await page.goto('/admin/categories');
    await expect(page.getByText('Order16 Category')).toBeVisible();

    await page.locator('[data-test="category-edit-2"]').click();
    await page.locator('[data-test="name"]').fill('Order16 Category Edited');
    await page.locator('[data-test="category-submit"]').click();
    await expect(page.locator('.alert-success').first()).toBeVisible();

    await page.goto('/admin/categories');
    await expect(page.getByText('Order16 Category Edited')).toBeVisible();
    await page.locator('[data-test="category-delete-2"]').click();
    await expect(page.getByText('Order16 Category Edited')).toHaveCount(0);
    expect(mutations).toEqual(['POST', 'PUT', 'DELETE']);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-002 | Invalid category details', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/categories`, async (route) => {
      if (route.request().method() === 'POST') {
        bodies.push(route.request().postDataJSON());
        await fulfillJson(route, 201, {});
        return;
      }
      await fulfillJson(route, 200, []);
    });

    await page.goto('/admin/categories/add');
    await page.locator('[data-test="category-submit"]').click();
    await expect(page.locator('.alert-danger').first()).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-004 | Add/edit/delete product', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const products = [
      {
        id: 'prod-1',
        name: 'Mock Product',
        description: 'Synthetic product',
        stock: 5,
        price: 10,
        brand_id: 'brand-1',
        category_id: 1,
        product_image_id: 9,
        is_rental: false,
        is_location_offer: false,
        co2_rating: 'A',
        in_stock: true,
      },
    ];
    const specs: Array<{ id: number; spec_name: string; spec_value: string; spec_unit: string }> = [];
    const mutations: string[] = [];

    const pagination = () => ({
      data: products,
      total: products.length,
      current_page: 1,
      last_page: 1,
      per_page: 9,
      from: 1,
      to: products.length,
    });
    await page.route(`${apiOrigin}/products`, async (route) => {
      if (route.request().method() === 'POST') {
        mutations.push('POST');
        const body = route.request().postDataJSON() as Record<string, unknown>;
        products.push({ ...body, id: 'prod-2', in_stock: true } as unknown as (typeof products)[number]);
        await fulfillJson(route, 201, body);
        return;
      }
      await fulfillJson(route, 200, pagination());
    });
    await page.route(`${apiOrigin}/products/search`, async (route) => {
      await fulfillJson(route, 200, pagination());
    });
    await page.route(`${apiOrigin}/products/prod-2`, async (route) => {
      const product = products.find((p) => p.id === 'prod-2');
      if (route.request().method() === 'PUT') {
        mutations.push('PUT');
        Object.assign(product as object, route.request().postDataJSON());
        await fulfillJson(route, 200, product);
        return;
      }
      if (route.request().method() === 'DELETE') {
        mutations.push('DELETE');
        products.splice(products.indexOf(product as (typeof products)[number]), 1);
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await fulfillJson(route, 200, product);
    });
    await page.route(`${apiOrigin}/products/prod-1`, async (route) => {
      await fulfillJson(route, 200, products[0]);
    });
    await page.route(`${apiOrigin}/products/prod-2/specs`, async (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() as (typeof specs)[number];
        specs.push({ ...body, id: 1 });
        await fulfillJson(route, 201, body);
        return;
      }
      await fulfillJson(route, 200, specs);
    });
    await page.route(`${apiOrigin}/brands`, async (route) => {
      await fulfillJson(route, 200, [{ id: 'brand-1', name: 'Mock Brand', slug: 'mock-brand' }]);
    });
    await page.route(`${apiOrigin}/categories`, async (route) => {
      await fulfillJson(route, 200, [{ id: 1, parent_id: null, name: 'Mock Category', slug: 'mock-category' }]);
    });
    await page.route(`${apiOrigin}/images`, async (route) => {
      await fulfillJson(route, 200, [{ id: 9, file_name: 'pliers01.avif' }]);
    });

    await page.goto('/admin/products');
    await expect(page.getByText('Mock Product')).toBeVisible();

    await page.locator('[data-test="product-add"]').click();
    await page.locator('[data-test="name"]').fill('Order16 Product');
    await page.locator('[data-test="description"]').fill('Synthetic Order16 product');
    await page.locator('[data-test="stock"]').fill('7');
    await page.locator('[data-test="price"]').fill('12.50');
    await page.locator('[data-test="brand-id"]').selectOption('brand-1');
    await page.locator('[data-test="category-id"]').selectOption('1');
    await page.locator('[data-test="product-image-id"]').selectOption('9');
    await page.locator('[data-test="product-submit"]').click();
    await expect(page.locator('.alert-success').first()).toBeVisible();

    await page.goto('/admin/products');
    await expect(page.getByText('Order16 Product')).toBeVisible();

    await page.locator('[data-test="product-edit-prod-2"]').click();
    await page.locator('[data-test="price"]').fill('15.00');
    await page.locator('[data-test="product-submit"]').click();
    await expect(page.locator('.alert-success').first()).toBeVisible();

    await page.locator('[data-test="spec-name"]').fill('Weight');
    await page.locator('[data-test="spec-value"]').fill('1.5');
    await page.locator('[data-test="spec-unit"]').fill('kg');
    await page.locator('[data-test="add-spec"]').click();
    await expect(page.getByText('Weight')).toBeVisible();

    await page.goto('/admin/products');
    await page.locator('[data-test="product-delete-prod-2"]').click();
    await expect(page.getByText('Order16 Product')).toHaveCount(0);
    expect(mutations).toEqual(['POST', 'PUT', 'DELETE']);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-003 | Invalid product fields', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/products`, async (route) => {
      if (route.request().method() === 'POST') {
        bodies.push(route.request().postDataJSON());
        await fulfillJson(route, 201, {});
        return;
      }
      await fulfillJson(route, 200, { data: [], total: 0, current_page: 1, last_page: 1, per_page: 9, from: 0, to: 0 });
    });
    await page.route(`${apiOrigin}/brands`, async (route) => {
      await fulfillJson(route, 200, []);
    });
    await page.route(`${apiOrigin}/categories`, async (route) => {
      await fulfillJson(route, 200, []);
    });
    await page.route(`${apiOrigin}/images`, async (route) => {
      await fulfillJson(route, 200, []);
    });

    await page.goto('/admin/products/add');
    await page.locator('[data-test="product-submit"]').click();
    await expect(page.locator('.alert-danger').first()).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-005 | Search and update order', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const invoice = { ...mockInvoice };
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/invoices/search`, async (route) => {
      await fulfillJson(route, 200, {
        data: [invoice],
        total: 1,
        current_page: 1,
        last_page: 1,
        per_page: 9,
        from: 1,
        to: 1,
      });
    });
    await page.route(`${apiOrigin}/invoices`, async (route) => {
      await fulfillJson(route, 200, {
        data: [invoice],
        total: 1,
        current_page: 1,
        last_page: 1,
        per_page: 9,
        from: 1,
        to: 1,
      });
    });
    await page.route(`${apiOrigin}/invoices/inv-1`, async (route) => {
      await fulfillJson(route, 200, invoice);
    });
    await page.route(`${apiOrigin}/invoices/inv-1/status`, async (route) => {
      const body = route.request().postDataJSON() as { status: string };
      bodies.push(body);
      invoice.status = body.status;
      await fulfillJson(route, 200, invoice);
    });

    await page.goto('/admin/orders');
    await page.locator('[data-test="order-search-query"]').fill('INV-ORDER16-1');
    await page.locator('[data-test="order-search-submit"]').click();
    await expect(page.getByText('INV-ORDER16-1')).toBeVisible();

    await page.locator('[data-test="order-edit-inv-1"]').click();
    await page.locator('[data-test="order-status"]').selectOption('COMPLETED');
    await page.locator('[data-test="update-status-submit"]').click();

    await expect(page.getByText('Status updated!')).toBeVisible();
    expect(bodies).toEqual([{ status: 'COMPLETED', status_message: '' }]);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-004 | Invalid order status/update', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/invoices/inv-1`, async (route) => {
      await fulfillJson(route, 200, mockInvoice);
    });
    await page.route(`${apiOrigin}/invoices/inv-1/status`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 200, mockInvoice);
    });

    await page.goto('/admin/orders/edit/inv-1');
    await page.locator('[data-test="update-status-submit"]').click();
    await expect(page.getByText('No new status selected.')).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-006 | Add/edit/delete user', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const users = [
      { id: 1, first_name: 'Mock', last_name: 'User', email: 'mock-user@example.com' },
    ];
    const mutations: string[] = [];
    const pagination = () => ({
      data: users,
      total: users.length,
      current_page: 1,
      last_page: 1,
      per_page: 9,
      from: 1,
      to: users.length,
    });

    await page.route(`${apiOrigin}/users/search*`, async (route) => {
      await fulfillJson(route, 200, pagination());
    });
    await page.route(`${apiOrigin}/users*`, async (route) => {
      if (new URL(route.request().url()).pathname !== '/users') {
        await route.fallback();
        return;
      }
      await fulfillJson(route, 200, pagination());
    });
    await page.route(`${apiOrigin}/users/register`, async (route) => {
      mutations.push('POST');
      const body = route.request().postDataJSON() as Record<string, unknown>;
      users.push({ ...body, id: 2 } as (typeof users)[number]);
      await fulfillJson(route, 201, body);
    });
    await page.route(`${apiOrigin}/users/2`, async (route) => {
      const user = users.find((u) => u.id === 2);
      if (route.request().method() === 'PUT') {
        mutations.push('PUT');
        const body = route.request().postDataJSON() as Record<string, unknown>;
        expect(body).not.toHaveProperty('password');
        Object.assign(user as object, body);
        await fulfillJson(route, 200, user);
        return;
      }
      if (route.request().method() === 'DELETE') {
        mutations.push('DELETE');
        users.splice(users.indexOf(user as (typeof users)[number]), 1);
        await fulfillJson(route, 200, { success: true });
        return;
      }
      await fulfillJson(route, 200, user);
    });
    await page.route(`${apiOrigin}/users/1`, async (route) => {
      await fulfillJson(route, 200, users[0]);
    });

    await page.goto('/admin/users');
    await expect(page.getByText('mock-user@example.com')).toBeVisible();

    await page.locator('[data-test="user-add"]').click();
    await page.locator('[data-test="first-name"]').fill('Order16');
    await page.locator('[data-test="last-name"]').fill('Person');
    await page.locator('[data-test="dob"]').fill('1990-01-01');
    await page.locator('[data-test="street"]').fill('10 Mock Avenue');
    await page.locator('[data-test="city"]').fill('Mock City');
    await page.locator('[data-test="country"]').selectOption('US');
    await page.locator('[data-test="phone"]').fill('1234567');
    await page.locator('[data-test="email"]').fill('order16-person@example.com');
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="user-submit"]').click();
    await expect(page.locator('.alert-success').first()).toBeVisible();

    await page.goto('/admin/users');
    await expect(page.getByText('order16-person@example.com')).toBeVisible();

    await page.locator('[data-test="user-edit-2"]').click();
    await page.locator('[data-test="first-name"]').fill('Edited16');
    await page.locator('[data-test="user-submit"]').click();
    await expect(page.locator('.alert-success').first()).toBeVisible();

    await page.goto('/admin/users');
    await expect(page.getByText('Edited16')).toBeVisible();
    await page.locator('[data-test="user-delete-2"]').click();
    await expect(page.getByText('order16-person@example.com')).toHaveCount(0);
    expect(mutations).toEqual(['POST', 'PUT', 'DELETE']);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-005 | Invalid/duplicate user', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/users/register`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 422, { email: ['The email has already been taken.'] });
    });

    await page.goto('/admin/users/add');
    await page.locator('[data-test="user-submit"]').click();
    await expect(page.locator('.alert-danger').first()).toBeVisible();
    expect(bodies).toHaveLength(0);

    await page.locator('[data-test="first-name"]').fill('Order16');
    await page.locator('[data-test="last-name"]').fill('Person');
    await page.locator('[data-test="dob"]').fill('1990-01-01');
    await page.locator('[data-test="street"]').fill('10 Mock Avenue');
    await page.locator('[data-test="city"]').fill('Mock City');
    await page.locator('[data-test="country"]').selectOption('US');
    await page.locator('[data-test="email"]').fill('mock-user@example.com');
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="user-submit"]').click();
    await expect.poll(() => bodies.length).toBe(1);
    await expect(page.locator('.alert-success')).toHaveCount(0);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-007 | View/reply/update message', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const message = structuredClone(mockAdminMessage);
    const statusBodies: unknown[] = [];

    await page.route(`${apiOrigin}/messages*`, async (route) => {
      await fulfillJson(route, 200, {
        data: [message],
        total: 1,
        current_page: 1,
        last_page: 1,
        per_page: 9,
        from: 1,
        to: 1,
      });
    });
    await page.route(`${apiOrigin}/messages/11`, async (route) => {
      await fulfillJson(route, 200, message);
    });
    await page.route(`${apiOrigin}/messages/11/reply`, async (route) => {
      const body = route.request().postDataJSON() as { message: string };
      (message.replies as Array<Record<string, unknown>>).push({
        message: body.message,
        created_at: '2026-01-17',
        user: { first_name: 'Mock', last_name: 'Admin' },
      });
      await fulfillJson(route, 200, message);
    });
    await page.route(`${apiOrigin}/messages/11/status`, async (route) => {
      const body = route.request().postDataJSON() as { status: string };
      statusBodies.push(body);
      message.status = body.status;
      await fulfillJson(route, 200, message);
    });

    await page.goto('/admin/messages');
    await expect(page.getByText('Order16 question')).toBeVisible();
    await page.locator('[data-test="message-details-11"]').click();
    await expect(page.getByText('Hello support, synthetic message.')).toBeVisible();

    await page.locator('[data-test="message"]').fill('Synthetic admin reply.');
    await page.locator('[data-test="reply-submit"]').click();
    await expect(page.getByText('Synthetic admin reply.')).toBeVisible();

    await page.locator('[data-test="status"]').selectOption('RESOLVED');
    await expect.poll(() => statusBodies).toEqual([{ status: 'RESOLVED' }]);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-006 | Empty reply/invalid status', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const bodies: unknown[] = [];
    const statusBodies: unknown[] = [];
    await page.route(`${apiOrigin}/messages/11`, async (route) => {
      await fulfillJson(route, 200, mockAdminMessage);
    });
    await page.route(`${apiOrigin}/messages/11/reply`, async (route) => {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 400, { message: ['Reply message is required.'] });
    });
    await page.route(`${apiOrigin}/messages/11/status`, async (route) => {
      statusBodies.push(route.request().postDataJSON());
      await fulfillJson(route, 200, mockAdminMessage);
    });

    await page.goto('/admin/messages/11');
    await page.locator('[data-test="reply-submit"]').click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toEqual({ message: '' });
    // No reply was added and no status update was issued.
    await expect(page.locator('[data-test="message"]')).toHaveValue('');
    expect(statusBodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-008 | Update runtime settings', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    await page.goto('/admin/settings');
    await expect(page.locator('[data-test="page-title"]')).toHaveText('Settings');

    await page.locator('[data-test="payment-endpoint"]').fill('https://mock.invalid/payment');
    // The eco-badge row is only rendered while the CO2 scale is enabled,
    // so toggle it off before the CO2 toggle.
    await page.locator('[data-test="eco-badge-toggle"]').uncheck();
    await page.locator('[data-test="co2-scale-toggle"]').uncheck();
    await page.locator('[data-test="settings-submit"]').click();

    await expect(page.locator('.alert-success').first()).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('PAYMENT_ENDPOINT'))).toBe(
      'https://mock.invalid/payment',
    );
    expect(await page.evaluate(() => localStorage.getItem('CO2_SCALE_ENABLED'))).toBe('false');
    expect(await page.evaluate(() => localStorage.getItem('ECO_BADGE_ENABLED'))).toBe('false');
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-007 | Invalid payment/postcode endpoint handling', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    await page.goto('/admin/settings');

    await page.locator('[data-test="payment-endpoint"]').fill('not a url');
    await page.locator('[data-test="settings-submit"]').click();

    // Current application defect: the settings form declares no URL
    // validators, so a malformed endpoint is persisted and a success
    // alert shows instead of an error. This records actual behavior;
    // see ORDER_16_SCENARIO_COVERAGE.md limitations.
    await expect(page.locator('.alert-success').first()).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('PAYMENT_ENDPOINT'))).toBe('not a url');
    expectNoBlockedMutations(blocked);
  });

  test('ADM-P-009 | View supported reports', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    const years: string[] = [];
    await page.route(`${apiOrigin}/reports/top10-best-selling-categories`, async (route) => {
      await fulfillJson(route, 200, [{ category_name: 'Mock Category', total_earned: 100 }]);
    });
    await page.route(`${apiOrigin}/reports/top10-purchased-products`, async (route) => {
      await fulfillJson(route, 200, [{ name: 'Mock Product', count: 3 }]);
    });
    await page.route(`${apiOrigin}/reports/customers-by-country`, async (route) => {
      await fulfillJson(route, 200, [{ country: 'US', amount: 2 }]);
    });
    await page.route(`${apiOrigin}/reports/total-sales-per-country`, async (route) => {
      await fulfillJson(route, 200, [{ country: 'US', total_earned: 50 }]);
    });
    await page.route(`${apiOrigin}/reports/average-sales-per-month*`, async (route) => {
      years.push(new URL(route.request().url()).searchParams.get('year') ?? '');
      await fulfillJson(route, 200, [
        { month: 'Jan', average: 10, amount: 2 },
        { month: 'Feb', average: 20, amount: 4 },
      ]);
    });
    await page.route(`${apiOrigin}/reports/average-sales-per-week*`, async (route) => {
      await fulfillJson(route, 200, [{ week: 1, average: 5, amount: 1 }]);
    });

    await page.goto('/admin/reports/statistics');
    await expect(page.locator('[data-test="page-title"]')).toHaveText('Statistics');
    await expect(page.getByText('Mock Category')).toBeVisible();
    await expect(page.getByText('Mock Product')).toBeVisible();

    await page.goto('/admin/reports/average-sales-per-month');
    await expect(page.locator('[data-test="page-title"]')).toHaveText('Average sales per month');
    await page.locator('[data-test="year"]').selectOption('2024');
    await expect.poll(() => years).toContain('2024');

    await page.goto('/admin/reports/average-sales-per-week');
    await expect(page.locator('[data-test="page-title"]')).toHaveText('Average sales per week');
    expectNoBlockedMutations(blocked);
  });

  test('ADM-N-008 | Empty/unknown report year', async ({ page, context }) => {
    const blocked = await seedAdmin(page, context);
    await page.route(`${apiOrigin}/reports/average-sales-per-month*`, async (route) => {
      const year = new URL(route.request().url()).searchParams.get('year');
      await fulfillJson(route, 200, year === '2018' ? [] : [{ month: 'Jan', average: 1, amount: 1 }]);
    });

    await page.goto('/admin/reports/average-sales-per-month');
    await page.locator('[data-test="year"]').selectOption('2018');
    // Empty dataset: page and year control remain usable.
    await expect(page.locator('[data-test="page-title"]')).toHaveText('Average sales per month');
    await expect(page.locator('[data-test="year"]')).toHaveValue('2018');
    expectNoBlockedMutations(blocked);
  });
});
