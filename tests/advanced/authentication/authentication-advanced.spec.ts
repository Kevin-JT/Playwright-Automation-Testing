import { expect, test, type Route } from '@playwright/test';
import { authTestData } from '../../../test-data/auth';
import { apiOrigin } from '../../../utils/env';

// Synthetic (unsigned) JWT-shaped token carrying the claims the frontend
// actually reads: `role` (JwtHelperService.decodeToken) and `exp`
// (isTokenExpired). This mirrors the real login response contract without
// using any real account or credential.
function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

const mockUserToken = [
  base64UrlJson({ alg: 'none', typ: 'JWT' }),
  base64UrlJson({
    sub: '1',
    email: authTestData.login.validFormatEmail,
    role: 'user',
    iat: 0,
    exp: 4102444800,
  }),
  'mock-signature',
].join('.');

const mockUserProfile = {
  id: 1,
  email: authTestData.login.validFormatEmail,
  first_name: 'Mock',
  last_name: 'User',
  role: 'user',
};

async function fulfillJson(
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

test.describe('P0 advanced authentication guard and mock validation', () => {
  test('Legacy supplementary | Fail-closed route guard blocks protected navigation', async ({
    page,
  }) => {
    // UserAuthGuard calls CustomerAccountService.isAuthenticated(), which
    // (with no token in localStorage) tries GET /users/refresh and, on
    // failure, navigates to /auth/login. The previous blanket abort of
    // every API GET left the app unbootstrapped (blank outlet, no
    // redirect). Fulfil the unauthenticated auth contract locally —
    // refresh/me fail with 401, exactly as the live API answers an
    // unauthenticated caller — abort mutations, and continue other
    // read-only GETs.
    const blockedUnexpectedRequests: Array<{ method: string; path: string }> = [];

    await page.route(`${apiOrigin}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());

      if (request.method() !== 'GET' && request.method() !== 'HEAD') {
        blockedUnexpectedRequests.push({
          method: request.method(),
          path: url.pathname,
        });
        await route.abort();
        return;
      }

      if (url.pathname === '/users/refresh' || url.pathname === '/users/me') {
        await fulfillJson(route, 401, { message: 'Unauthorized' });
        return;
      }

      await route.continue();
    });

    await page.goto('/account/profile');

    await expect(page).toHaveURL(/\/auth\/login$/);
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();

    // No mutation request escaped to the live backend.
    expect(blockedUnexpectedRequests).toHaveLength(0);
  });

  // Official AUTH-P-008 scenario: sign out. The previous implementation
  // aborted its own login POST (blanket mutation guard, no mock fulfilment),
  // so login always failed with "Login failed" and never reached /account.
  test('AUTH-P-008 | Sign out', async ({ page }) => {
    const blockedUnexpectedRequests: Array<{ method: string; path: string }> = [];

    // Fail-closed blanket guard first; the specific auth routes registered
    // afterwards take precedence for the login/profile contract.
    await page.route(`${apiOrigin}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());

      if (request.method() !== 'GET' && request.method() !== 'HEAD') {
        blockedUnexpectedRequests.push({
          method: request.method(),
          path: url.pathname,
        });
        await route.abort();
        return;
      }

      await route.continue();
    });

    // Verified login contract (cf. AUTH-P-003 in tests/authentication.spec.ts):
    // POST /users/login -> { access_token, token_type }. The token must be a
    // decodable JWT with a role claim, because handleSuccessfulLogin() calls
    // getRole() and only redirects to /account for role 'user'.
    await page.route(`${apiOrigin}/users/login`, async (route) => {
      await fulfillJson(route, 200, {
        access_token: mockUserToken,
        token_type: 'bearer',
      });
    });
    await page.route(`${apiOrigin}/users/me`, async (route) => {
      const authorization = route.request().headers().authorization ?? '';
      if (authorization.includes(mockUserToken)) {
        await fulfillJson(route, 200, mockUserProfile);
      } else {
        await fulfillJson(route, 401, { message: 'Unauthorized' });
      }
    });

    await page.goto('/auth/login');
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();
    await page.locator('[data-test="email"]').fill(authTestData.login.validFormatEmail);
    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="login-submit"]').click();

    // Successful login redirects to the account area and stores the token.
    await page.waitForURL(/\/account$/, { timeout: 5000 });
    await expect(page.locator('[data-test="nav-menu"]')).toContainText('Mock User');
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBe(
      mockUserToken,
    );

    await page.locator('[data-test="nav-menu"]').click();
    await page.locator('[data-test="nav-sign-out"]').click();

    // Sign-out clears the token and restores the public sign-in state.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('auth-token')))
      .toBeNull();
    await expect(page.locator('[data-test="nav-sign-in"]')).toBeVisible();

    expect(blockedUnexpectedRequests).toHaveLength(0);
  });

  test('AUTH-N-008 | Registration with duplicate email detection', async ({
    page,
  }) => {
    // The real registration form has no password-confirmation field
    // (single password input, validated by PasswordValidators). Fill every
    // required field through the real UI and intercept the registration
    // POST locally: the API reports a duplicate as the plain body
    // "Duplicate Entry", which RegisterComponent maps to the
    // [data-test="register-error"] message "Email is already in use.".
    // The postcode lookup is fulfilled locally with the same address
    // values entered below, so no live lookup/registration request occurs.
    const registrationBodies: unknown[] = [];

    await page.route(`${apiOrigin}/postcode-lookup`, async (route) => {
      await fulfillJson(route, 200, {
        street: 'Test Street',
        city: 'Test City',
        state: 'TS',
        country: 'US',
        postcode: '12345',
      });
    });
    await page.route(`${apiOrigin}/users/register`, async (route) => {
      registrationBodies.push(route.request().postDataJSON());
      await fulfillJson(route, 422, 'Duplicate Entry');
    });

    await page.goto('/auth/register');
    await expect(page.locator('[data-test="register-form"]')).toBeVisible();

    await page.locator('[data-test="first-name"]').fill(
      authTestData.registration.validFirstName,
    );
    await page.locator('[data-test="last-name"]').fill(
      authTestData.registration.validLastName,
    );
    await page.locator('[data-test="dob"]').fill('1990-01-01');
    await page.locator('[data-test="country"]').selectOption('US');
    await page.locator('[data-test="postal_code"]').fill('12345');
    await page.locator('[data-test="house_number"]').fill('10');
    await page.locator('[data-test="street"]').fill('Test Street');
    await page.locator('[data-test="city"]').fill('Test City');
    await page.locator('[data-test="state"]').fill('TS');
    await page.locator('[data-test="phone"]').fill(
      authTestData.registration.numericShortPhone,
    );
    await page.locator('[data-test="email"]').fill(
      authTestData.login.validFormatEmail,
    );
    await page.locator('[data-test="password"]').fill('Password1!');

    await page.locator('[data-test="register-submit"]').click();

    await expect(page.locator('[data-test="register-error"]')).toHaveText(
      'Email is already in use.',
    );
    await expect(page).toHaveURL(/\/auth\/register$/);
    expect(registrationBodies).toHaveLength(1);
    expect(registrationBodies[0]).toMatchObject({
      email: authTestData.login.validFormatEmail,
    });
  });

  test('AUTH-N-016 | TOTP verification with invalid code', async ({
    page,
  }) => {
    // TOTP exists in the real auth login flow: when POST /users/login
    // answers { requires_totp: true, access_token }, LoginComponent swaps
    // to the [data-test="totp-code"] / [data-test="verify-totp"] form and
    // verifies via TotpAuthService (POST /users/login {totp, access_token}).
    // There is no [data-test="totp-challenge"] element. Both calls are
    // intercepted locally; an invalid code receives the API's
    // "Unauthorized" body, which the component maps to "Invalid TOTP"
    // in [data-test="login-error"].
    const loginBodies: unknown[] = [];

    await page.route(`${apiOrigin}/users/login`, async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      loginBodies.push(body);
      if (typeof body.totp === 'string') {
        await fulfillJson(route, 401, 'Unauthorized');
        return;
      }
      await fulfillJson(route, 200, {
        requires_totp: true,
        access_token: 'mock-totp-pending-token',
      });
    });
    await page.route(`${apiOrigin}/users/me`, async (route) => {
      await fulfillJson(route, 401, { message: 'Unauthorized' });
    });

    await page.goto('/auth/login');
    await expect(page.locator('[data-test="login-form"]')).toBeVisible();
    await page.locator('[data-test="email"]').fill(
      authTestData.login.validFormatEmail,
    );
    await page.locator('[data-test="password"]').fill(
      authTestData.login.syntheticPassword,
    );
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="totp-code"]')).toBeVisible();

    // Empty code: required error, no verification request.
    await page.locator('[data-test="verify-totp"]').click();
    await expect(page.locator('[data-test="login-error"]')).toHaveText(
      'TOTP code is required',
    );

    // Invalid code: verification request is rejected locally.
    await page.locator('[data-test="totp-code"]').fill('000000');
    await page.locator('[data-test="verify-totp"]').click();
    await expect(page.locator('[data-test="login-error"]')).toHaveText(
      'Invalid TOTP',
    );

    await expect(page).toHaveURL(/\/auth\/login$/);
    expect(loginBodies).toHaveLength(2);
    expect(loginBodies[1]).toMatchObject({
      totp: '000000',
      access_token: 'mock-totp-pending-token',
    });
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
  });
});