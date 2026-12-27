# Playwright Framework Setup

## Purpose

This project is a TypeScript Playwright test suite for the Practice Software Testing website. Application test scenarios are implemented under `tests/` and mapped to evidence/status in `docs/TEST_SCENARIOS.md`; feature behavior and safety boundaries are documented in `docs/FEATURE_INVENTORY.md`. The suite currently contains 39 spec files and 179 discovered tests, including Order 11 fail-closed mocked checkout and pagination coverage and the Order 16 additive advanced suite under `tests/advanced/` (69 new tests; recounted at Order 18).

## Folder structure

- `tests/`: Playwright spec files covering public browsing, filtering/sorting/pagination, authentication safety, and mocked checkout/payment validation. `tests/advanced/` holds the additive Order 16 suite (feature subfolders plus `support/advanced-mock-support.ts`); pre-existing advanced tests remain unchanged.
- `pages/`: reusable page object models, added only when tests need shared page behavior.
- `test-data/`: reusable synthetic, non-secret fixtures (`auth.ts`, `catalog.ts`, `checkout.ts`, `products.ts`, `search.ts`). Never put real credentials or real payment data here.
- `utils/`: shared framework utilities. `utils/env.ts` centralizes environment access and derives the API origin; `utils/apiSafety.ts` provides fail-closed pre-navigation guards for live-safe authentication/forgot-password tests; `utils/checkoutMocks.ts` provides fail-closed cart/guest/address/payment/catalog interception, request recording, and safety assertions for mocked checkout and pagination tests.
- `reports/`: optional human-readable project artifacts.
- `playwright-report/`: generated Playwright HTML report. This directory is ignored by Git.
- `test-results/`: generated traces, screenshots, and videos. This directory is ignored by Git.

## Installation

From the project directory:

```bash
npm install
npx playwright install chromium
```

If a browser package is already installed, `npx playwright install chromium` is safe to repeat.

## Environment configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Set `BASE_URL` in `.env`. The framework validates that it is an HTTP or HTTPS URL. A missing or invalid `BASE_URL` stops configuration loading with a clear error.

Supported variables:

- `BASE_URL`: required website base URL.
- `USER_EMAIL`: optional user account email.
- `USER_PASSWORD`: optional user account password.
- `CHECKOUT_EMAIL`: optional checkout account email.
- `CHECKOUT_PASSWORD`: optional checkout account password.

Credentials are never required when Playwright configuration loads. Test code should call `requireUserCredentials()` or `requireCheckoutCredentials()` only when an authenticated scenario actually needs those values.

Checkout credentials must be supplied by the interviewer. Leave `CHECKOUT_EMAIL` and `CHECKOUT_PASSWORD` blank until then. Never add real credentials to test files or documentation. Do not modify `.env` from tests or documentation work.

## Mock boundaries and safety

- **No live transactions or checkout mutations.** Never click `finish`, call `/payment/check`, create invoices, delete an entire cart, submit live address data, register accounts, submit valid password resets, access the Contact form, mutate admin data, or change account state against the public site. Do not attempt login with the locked configured account or substitute credentials.
- **Mocked checkout/pagination tests** use `utils/checkoutMocks.ts`. Interception is installed before navigation, the API origin comes from `utils/env.ts` with anchored origin-boundary matching, only explicitly recognized methods/paths are fulfilled locally, and unexpected requests are aborted and recorded. Prohibited `/payment*`, `/invoices*`, and whole-cart `DELETE` requests are aborted and recorded. Query/body parsing is strict, cart fixtures are cloned/normalized with duplicate or mismatched product IDs rejected, pending request counts are updated in `try/finally`, and duplicate product `DELETE` requests are gated to an exact `200,404` sequence with page-close cleanup. Tests assert zero unexpected, prohibited, mutation, and pending requests where applicable.
- **Synthetic data only.** Use fixtures such as `mock-customer@example.test`, `Mock Tester`, `10 Mock Avenue`, `Mock City`, `Mock State`, `MOCK12345`, and synthetic card shapes (e.g. `4111-1111-1111-1111`) only for client-side validation; never submit them as a payment.
- **Live-safe tests** use `utils/apiSafety.ts` guards before navigation plus passive request monitoring where implemented. Prefer Playwright auto-waiting, locator assertions, response/mock synchronization, and `expect.poll` for exact mock state; Order 11 address helpers synchronously dispatch paired debounced lookup inputs so races are avoided. Do not add fixed sleeps, retries, timeout increases, or worker changes to hide instability.

## Running tests

Run the test suite:

```bash
npm test
```

Run focused mocked checkout and pagination coverage (Order 11):

```bash
npx playwright test tests/checkout-cart.spec.ts tests/checkout-address.spec.ts tests/checkout-payment.spec.ts tests/pagination-mocked.spec.ts
```

Run the checkout regression batch (Order 11 + guest sign-in):

```bash
npx playwright test tests/checkout-cart.spec.ts tests/checkout-address.spec.ts tests/checkout-payment.spec.ts tests/checkout-guest.spec.ts
```

Run the pagination regression batch (live + mocked):

```bash
npx playwright test tests/pagination.spec.ts tests/pagination-mocked.spec.ts
```

Order 11 correction validation (2026-12-25) passed `npm run typecheck`, discovered 97 tests in 25 files, passed the focused 30-test mocked suite twice (1.9m and 2.0m), passed the 31-test checkout regression (2.3m) and 4-test pagination regression (16.5s), and ran the full suite twice (95 passed/1 transient `NAV-N-001` live-shell failure/1 skipped, then 96 passed/0 failed/1 skipped; all 30 Order 11 mocked tests passed in both). Unchanged `NAV-N-001` was marked Unstable by the existing convention after passing isolated; no `.env`, config, worker, retry, sleep, timeout, dependency, or application source changes were made.

Run with the Chromium browser visible:

```bash
npm run test:headed
```

Open the generated HTML report:

```bash
npm run test:report
```

List discovered tests without executing them:

```bash
npx playwright test --list
```

## TypeScript checks

Run strict TypeScript checking:

```bash
npm run typecheck
```

## Adding tests later

Developers should normally:

1. Add a spec file under `tests/` and map its scenario IDs/status in `docs/TEST_SCENARIOS.md` and `docs/FEATURE_INVENTORY.md` only after the test actually passes.
2. Add reusable page behavior under `pages/` only if it remains simple and useful.
3. Add reusable non-secret synthetic fixtures under `test-data/`.
4. Read values through `utils/env.ts` instead of reading `process.env` or hardcoding URLs.
5. Use disposable accounts, isolated test environments, or fail-closed mocked infrastructure for scenarios that mutate application data; install interception before navigation and assert zero unexpected/prohibited/mutation requests.
6. Preserve existing tests and historical instability notes; do not mark scenarios Passing without successful test evidence.

Do not add checkout credentials, real payment details, or live transaction flows to test code.
