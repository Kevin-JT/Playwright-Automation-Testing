import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';
import { apiOrigin } from '../../../utils/env';

/**
 * Support helpers for the Order 16 additive advanced suite only.
 * Existing shared utilities (utils/, test-data/) are imported read-only by
 * individual specifications; nothing here modifies them.
 */

export async function fulfillJson(
  route: Route,
  status: number,
  body: unknown,
): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/**
 * Synthetic unsigned JWT-shaped token carrying the claims the frontend
 * actually decodes: `role` (JwtHelperService.decodeToken via
 * CustomerAccountService.getRole) and `exp` (isTokenExpired).
 */
export function mockJwt(role: 'user' | 'admin', email = 'advanced-order16@example.com'): string {
  return [
    base64UrlJson({ alg: 'none', typ: 'JWT' }),
    base64UrlJson({ sub: '1', email, role, iat: 0, exp: 4102444800 }),
    'mock-signature',
  ].join('.');
}

export const mockUserProfile = {
  id: 1,
  email: 'advanced-order16@example.com',
  first_name: 'Mock',
  last_name: 'User',
  role: 'user',
  phone: '+1 555 0100',
  dob: '1990-01-01',
  totp_enabled: false,
  address: {
    street: '10 Mock Avenue',
    city: 'Mock City',
    state: 'Mock State',
    country: 'US',
    postal_code: '12345',
  },
};

export const mockAdminProfile = {
  ...mockUserProfile,
  email: 'admin-order16@example.com',
  first_name: 'Mock',
  last_name: 'Admin',
  role: 'admin',
};

export interface BlockedMutation {
  method: string;
  pathname: string;
}

/**
 * Fail-closed blanket guard: every API mutation is recorded and aborted,
 * every other API GET continues to the live (read-only) backend. Register
 * specific fulfilling routes AFTER this guard; Playwright runs handlers in
 * LIFO order, so the specific contract wins for its exact endpoint.
 */
export async function installFailClosedGuard(page: Page): Promise<BlockedMutation[]> {
  const blocked: BlockedMutation[] = [];
  await page.route(`${apiOrigin}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // QUERY is the read-only product-search verb used by the catalogue.
    // Only the verified catalogue search endpoints may continue to the
    // live backend; every other QUERY fails closed like a mutation.
    const isAllowedQuery =
      request.method() === 'QUERY' &&
      (url.pathname === '/products' || url.pathname === '/products/search');
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
      !isAllowedQuery
    ) {
      blocked.push({ method: request.method(), pathname: url.pathname });
      await route.abort();
      return;
    }
    await route.continue();
  });
  return blocked;
}

/**
 * Mock GET /users/me from the actually-present Authorization header: the
 * JWT interceptor only attaches the seeded token, so an unauthenticated
 * header receives the API's 401 contract.
 */
export async function mockCurrentUser(
  page: Page,
  profile: typeof mockUserProfile | typeof mockAdminProfile,
  token: string,
): Promise<void> {
  await page.route(`${apiOrigin}/users/me`, async (route) => {
    const authorization = route.request().headers().authorization ?? '';
    if (authorization.includes(token)) {
      await fulfillJson(route, 200, profile);
    } else {
      await fulfillJson(route, 401, { message: 'Unauthorized' });
    }
  });
}

/**
 * Seed controlled frontend authenticated state (localStorage auth-token)
 * before any navigation, without any real login.
 */
export async function seedAuthToken(context: BrowserContext, token: string): Promise<void> {
  await context.addInitScript((value) => {
    localStorage.setItem('auth-token', value);
  }, token);
}

export function expectNoBlockedMutations(blocked: BlockedMutation[]): void {
  expect(
    blocked,
    `Unexpected API mutations escaped the advanced mock layer: ${JSON.stringify(blocked)}`,
  ).toHaveLength(0);
}

export { apiOrigin };
