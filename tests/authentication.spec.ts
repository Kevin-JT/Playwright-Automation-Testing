import { expect, test, type Page } from '@playwright/test';
import { authTestData } from '../test-data/auth';
import { apiOrigin } from '../utils/env';
import {
  expectNoBlockedApiRequests,
  expectNoUnsafeApiRequests,
  installAuthApiGuard,
  monitorApiRequests,
  type ApiRequestGuard,
  type ApiRequestMonitor,
} from '../utils/apiSafety';

async function prepareAuthPage(page: Page): Promise<{
  apiMonitor: ApiRequestMonitor;
  apiGuard: ApiRequestGuard;
}> {
  const apiMonitor = monitorApiRequests(page);
  const apiGuard = await installAuthApiGuard(page);
  return { apiMonitor, apiGuard };
}

function expectNoAuthSubmissionAttempts(
  apiMonitor: ApiRequestMonitor,
  apiGuard: ApiRequestGuard,
): void {
  expectNoBlockedApiRequests(apiGuard);
  expectNoUnsafeApiRequests(apiMonitor);
}

async function openLogin(page: Page): Promise<void> {
  await page.goto('/auth/login');
  await expect(page.locator('[data-test="login-form"]')).toBeVisible();
}

async function openRegister(page: Page): Promise<void> {
  await page.goto('/auth/register');
  await expect(page.locator('[data-test="register-form"]')).toBeVisible();
}

test.describe('P0 live-safe authentication validation and guards', () => {
  test('AUTH-N-009 - Empty credentials', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openLogin(page);

    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="email-error"]')).toHaveText('Email is required');
    await expect(page.locator('[data-test="password-error"]')).toHaveText('Password is required');
    await expect(page.locator('[data-test="email"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('[data-test="password"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('[data-test="login-error"]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/auth\/login$/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-010 - Invalid email format', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openLogin(page);

    await page.locator('[data-test="email"]').fill(authTestData.login.invalidEmail);
    await page.locator('[data-test="password"]').fill(authTestData.login.syntheticPassword);
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="email-error"]')).toHaveText('Email format is invalid');
    await expect(page.locator('[data-test="password-error"]')).toHaveCount(0);
    await expect(page.locator('[data-test="email"]')).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/auth\/login$/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-011 - Password length boundary', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openLogin(page);

    const password = page.locator('[data-test="password"]');
    const passwordError = page.locator('[data-test="password-error"]');

    await page.locator('[data-test="email"]').fill(authTestData.login.validFormatEmail);
    await password.fill(authTestData.login.shortPassword);
    await page.locator('[data-test="login-submit"]').click();

    await expect(passwordError).toHaveText('Password length is invalid');
    await expect(page.locator('[data-test="email-error"]')).toHaveCount(0);

    await password.fill(authTestData.login.longPassword);
    await page.locator('[data-test="login-submit"]').click();

    await expect(passwordError).toHaveText('Password length is invalid');
    await expect(page.locator('[data-test="email-error"]')).toHaveCount(0);
    await expect(password).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/auth\/login$/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-001 - Required fields empty', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openRegister(page);

    await page.locator('[data-test="register-submit"]').click();

    await expect(page.locator('[data-test="register-form"]')).toHaveClass(/ng-submitted/);
    await expect(page.locator('[data-test="first-name-error"]')).toContainText('First name is required');
    await expect(page.locator('[data-test="last-name-error"]')).toContainText('Last name is required');
    await expect(page.locator('[data-test="dob-error"]')).toContainText('Date of Birth is required');
    await expect(page.locator('[data-test="country-error"]')).toContainText('Country is required');
    await expect(page.locator('[data-test="postal_code-error"]')).toContainText('Postcode is required');
    await expect(page.locator('[data-test="house_number-error"]')).toContainText('House number is required');
    await expect(page.locator('[data-test="street-error"]')).toContainText('Street is required');
    await expect(page.locator('[data-test="city-error"]')).toContainText('City is required');
    await expect(page.locator('[data-test="state-error"]')).toContainText('State is required');
    await expect(page.locator('[data-test="phone-error"]')).toContainText('Phone is required.');
    await expect(page.locator('[data-test="email-error"]')).toContainText('Email is required');
    await expect(page.locator('[data-test="password-error"]')).toContainText('Password is required');
    await expect(page.locator('[data-test="register-form"] [role="alert"]')).toHaveCount(12);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-002 - Invalid name', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openRegister(page);

    const registerForm = page.locator('[data-test="register-form"]');
    const firstName = page.locator('[data-test="first-name"]');
    const lastName = page.locator('[data-test="last-name"]');
    const firstNameError = page.locator('[data-test="first-name-error"]');
    const lastNameError = page.locator('[data-test="last-name-error"]');

    // The live application validates names only for presence: non-empty values,
    // including whitespace, digits, and symbols, remain client-valid. Isolate
    // the required-name rule for each field instead of repeating the empty form.
    await firstName.fill(authTestData.registration.validFirstName);
    await firstName.blur();
    await page.locator('[data-test="register-submit"]').click();

    await expect(lastNameError).toHaveText('Last name is required');
    await expect(firstNameError).toHaveCount(0);
    await expect(firstName).toHaveAttribute('aria-invalid', 'false');
    await expect(firstName).toHaveClass(/\bng-valid\b/);
    await expect(lastName).toHaveAttribute('aria-invalid', 'true');
    await expect(lastName).toHaveClass(/is-invalid/);
    await expect(registerForm).toHaveClass(/ng-submitted/);
    await expect(registerForm).toHaveClass(/ng-invalid/);

    await lastName.fill(authTestData.registration.validLastName);
    await firstName.fill('');
    await firstName.blur();
    await page.locator('[data-test="register-submit"]').click();

    await expect(firstNameError).toHaveText('First name is required');
    await expect(lastNameError).toHaveCount(0);
    await expect(firstName).toHaveAttribute('aria-invalid', 'true');
    await expect(firstName).toHaveClass(/is-invalid/);
    await expect(lastName).toHaveAttribute('aria-invalid', 'false');
    await expect(lastName).toHaveClass(/\bng-valid\b/);
    await expect(lastName).not.toHaveClass(/is-invalid/);
    await expect(registerForm).toHaveClass(/ng-invalid/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-003 - Invalid DOB', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openRegister(page);

    const dob = page.locator('[data-test="dob"]');
    await dob.fill(authTestData.registration.invalidDob);
    await dob.blur();
    await page.locator('[data-test="register-submit"]').click();

    await expect(page.locator('[data-test="dob-error"]')).toHaveText(
      'Please enter a valid date in YYYY-MM-DD format.',
    );
    await expect(dob).toHaveAttribute('aria-invalid', 'true');
    await expect(dob).toHaveClass(/is-invalid/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-004 - Invalid postal code', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openRegister(page);

    await page.locator('[data-test="country"]').selectOption(authTestData.registration.country);
    const postalCode = page.locator('[data-test="postal_code"]');
    await postalCode.fill(authTestData.registration.invalidPostalCode);
    await postalCode.blur();
    await page.locator('[data-test="register-submit"]').click();

    await expect(page.locator('[data-test="postal_code-error"]')).toHaveText(
      'Please enter a valid postal code for the selected country.',
    );
    await expect(postalCode).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('[data-test="postcode-lookup-loading"]')).toHaveCount(0);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-005 - Invalid phone', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openRegister(page);

    const registerForm = page.locator('[data-test="register-form"]');
    const phone = page.locator('[data-test="phone"]');
    const phoneError = page.locator('[data-test="phone-error"]');
    await phone.fill(authTestData.registration.invalidPhone);
    await phone.blur();
    await page.locator('[data-test="register-submit"]').click();

    await expect(phoneError).toHaveText('Only numbers are allowed.');
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    await expect(phone).toHaveClass(/is-invalid/);

    await phone.fill(authTestData.registration.numericShortPhone);
    await phone.blur();
    await page.locator('[data-test="register-submit"]').click();

    await expect(phoneError).toHaveCount(0);
    await expect(phone).toHaveAttribute('aria-invalid', 'false');
    await expect(phone).toHaveClass(/\bng-valid\b/);
    await expect(phone).not.toHaveClass(/is-invalid/);
    await expect(registerForm).toHaveClass(/ng-submitted/);
    await expect(registerForm).toHaveClass(/ng-invalid/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-006 - Invalid email', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openRegister(page);

    const email = page.locator('[data-test="email"]');
    await email.fill(authTestData.registration.invalidEmail);
    await email.blur();
    await page.locator('[data-test="register-submit"]').click();

    await expect(page.locator('[data-test="email-error"]')).toHaveText('Email format is invalid');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveClass(/is-invalid/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-N-007 - Weak password', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openRegister(page);

    const password = page.locator('[data-test="password"]');
    const passwordError = page.locator('[data-test="password-error"]');

    for (const weakPassword of authTestData.registration.weakPasswords) {
      await password.fill(weakPassword.value);
      await password.blur();
      await page.locator('[data-test="register-submit"]').click();

      await expect(passwordError).toHaveText(weakPassword.expectedError);
      await expect(password).toHaveAttribute('aria-invalid', 'true');
      await expect(password).toHaveClass(/is-invalid/);
    }

    await expect(page.locator('[data-test="register-form"]')).toHaveClass(/ng-submitted/);
    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('NAV-N-001 - Direct protected route while unauthenticated', async ({ page }) => {
    const safety = await prepareAuthPage(page);

    // UserAuthGuard.isAuthenticated() with no stored token
    // calls GET /users/refresh; a failed refresh makes the guard navigate
    // to /auth/login. The live refresh endpoint intermittently responds
    // very slowly (or 500 HTML), leaving the outlet blank past the expect
    // timeout. Fulfil the unauthenticated failure locally with 401 — the
    // same contract /users/me returns unauthenticated — while all other
    // read-only GETs still go through the guard above.
    await page.route(`${apiOrigin}/users/refresh`, async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Unauthorized' }),
      });
    });

    for (const protectedRoute of authTestData.protectedRoutes) {
      await page.goto(protectedRoute);

      await expect(page).toHaveURL(/\/auth\/login$/);
      await expect(page.locator('[data-test="login-form"]')).toBeVisible();
      await expect(page.locator('[data-test="nav-sign-in"]')).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
    }

    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });

  test('AUTH-P-009 - Open registration and forgot-password links from login', async ({ page }) => {
    const safety = await prepareAuthPage(page);
    await openLogin(page);

    await page.locator('[data-test="register-link"]').click();
    await expect(page).toHaveURL(/\/auth\/register$/);
    await expect(page.locator('[data-test="register-form"]')).toBeVisible();

    await openLogin(page);
    await page.locator('[data-test="forgot-password-link"]').click();
    await expect(page).toHaveURL(/\/auth\/forgot-password$/);
    await expect(page.locator('[data-test="forgot-password-form"]')).toBeVisible();

    expectNoAuthSubmissionAttempts(safety.apiMonitor, safety.apiGuard);
  });
});

test.describe('P1 registration mock validation', () => {
  test('AUTH-P-001 - Register valid account with mock', async ({ page }) => {
    // Intercept the registration API POST before form submission
    await page.route(`${apiOrigin}/users/register`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          redirect: '/auth/login',
        }),
      });
    });

    await openRegister(page);

    // Fill registration form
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
      `order13-register-${Date.now()}@example.com`,
    );
    await page.locator('[data-test="password"]').fill('Password1!');

    // Click submit
    await page.locator('[data-test="register-submit"]').click();

    // Wait for navigation to login page (the redirect after successful registration)
    await page.waitForURL(/\/auth\/login/, { timeout: 10_000 });

    // Verify we're on the login page
    await expect(page).toHaveURL(/\/auth\/login/);
  });
});

test.describe('P1 admin mock validation', () => {
  test('Legacy supplementary - Admin login mock with non-JWT token diagnostic', async ({ page }) => {
    // Intercept the login API POST before form submission
    await page.route(`${apiOrigin}/users/login`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'mock-token-admin',
          token_type: 'bearer',
        }),
      });
    });

    // Also intercept /users/me to prevent it being flagged as unsafe
    await page.route(`${apiOrigin}/users/me`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 1,
          email: 'admin@example.com',
          role: 'admin',
        }),
      });
    });

    await openLogin(page);

    // Fill in the login form
    await page.locator('[data-test="email"]').fill(
      authTestData.login.validFormatEmail,
    );
    await page.locator('[data-test="password"]').fill('AdminPass123!');

    // Click submit
    await page.locator('[data-test="login-submit"]').click();

    // The mocked token is stored verbatim; decoding it as a JWT then
    // fails in the component, so no dashboard redirect occurs. This
    // legacy diagnostic asserts only the observable token storage.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('auth-token')))
      .toBe('mock-token-admin');
  });
});

test.describe('P1 login mock validation', () => {
  test('Legacy supplementary - Login form with valid-format synthetic credentials', async ({ page }) => {
    // Supplementary diagnostic only (not official AUTH-P-004, which is the
    // forgot-password scenario covered canonically in the advanced suite).
    // The synthetic account does not exist, so the live login is rejected.
    await openLogin(page);
    await page.locator('[data-test="email"]').fill(
      authTestData.login.validFormatEmail,
    );
    await page.locator('[data-test="password"]').fill(authTestData.login.syntheticPassword);
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="login-error"]')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
  });
});

test.describe('P1 password strength validation', () => {
  test('Legacy supplementary - Password validation on login form', async ({ page }) => {
    // Supplementary diagnostic only (not official AUTH-P-005, which is the
    // Manual Only Google sign-in scenario). The login form only enforces
    // password length (3-40), so 'short' passes client validation and the
    // synthetic credentials are rejected by the server instead.
    await page.goto('/auth/login');

    await page.locator('[data-test="email"]').fill(authTestData.login.validFormatEmail);
    await page.locator('[data-test="password"]').fill('short');
    await page.locator('[data-test="login-submit"]').click();

    await expect(page.locator('[data-test="login-error"]')).toBeVisible();
    await expect(page.locator('[data-test="password-error"]')).toHaveCount(0);

    await page.locator('[data-test="password"]').fill('Password1!');
    await page.locator('[data-test="login-submit"]').click();
    await expect(page.locator('[data-test="login-error"]')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('auth-token'))).toBeNull();
  });
});
