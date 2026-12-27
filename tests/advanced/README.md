# Advanced Scenario Automation Suite

This directory contains Playwright test implementations for scenarios that required additional investigation, mock infrastructure, or advanced test architecture beyond the regular feature specifications.

## Purpose

The regular feature specifications (`tests/*.spec.ts`) contain established regression tests with proven coverage. This advanced suite contains:

- Scenarios that were previously marked "Not automated" or "Test-env required" but have meaningful frontend mock-based implementations
- Previously unimplemented scenario IDs from the official 180-scenario inventory
- Advanced test architectures including fail-closed guards, mock gateways, and simulated API responses
- Diagnostic tests for missing UI controls or backend limitations

## Structure

Each subfolder groups scenarios by feature domain:

- `authentication/` - Authentication, registration, password validation, session behavior
- `account/` - Account management, profile, favorites, messages
- `cart/` - Add-to-cart, cart updates, quantity validation, removal
- `checkout/` - Address entry, guest checkout, postcode lookup, validation
- `payments/` - Payment method selection, card validation, BNPL, error handling
- `orders/` - Order confirmation, invoice details, TOTP verification
- `catalog/` - Product detail, quantity boundaries, related products, rentals
- `filtering/` - Brand filtering, category filtering, spec filtering, search
- `contact/` - Contact forms, file uploads, validation
- `administration/` - Admin UI scenarios with controlled mocked state

## Test Philosophy

- **Mock-based UI**: All tests use deterministic local API interception. No real external services, payments, orders, or account mutations occur.
- **Fail-closed**: Unknown or unexpected mutation requests are intercepted and produce actionable test failures.
- **Honest execution**: Tests may pass, fail due to genuine application limitations, or expose missing capabilities. Failed tests with clear evidence are valuable.
- **No credentials**: Synthetic test data only. No real credentials, passwords, or payment details are used or stored.
- **Preserve existing tests**: Regular feature specifications are not moved or rewritten. New implementations are added alongside existing tests.

## Execution

```bash
# List all advanced tests
npx playwright test tests/advanced --list

# Run advanced suite with one worker
npx playwright test tests/advanced --workers=1 --reporter=list

# Run the full project suite (existing tests preserved)
npx playwright test
```

## Important Distinctions

- A test marked **Passing** means the mocked frontend behavior was meaningfully implemented and the test passed. It does not prove real backend integration.
- A test marked **Failing** may demonstrate a genuine application limitation (missing UI control, absent backend, etc.). The failure evidence is retained and documented.
- **Manual only** scenarios from the official inventory are excluded from this suite.
- Tests must not use `@ts-ignore`, `@ts-nocheck`, or broad type casts to suppress type errors.

## Mock Infrastructure

Tests leverage the project's existing mock utilities in `utils/checkoutMocks.ts`, `utils/apiSafety.ts`, and route-interceptor patterns established in previous orders. New mock helpers should follow the same conventions.

## Scenario ID Traceability

Every test title includes its official scenario ID in the format `ID | Human-readable description`. This ensures traceability from test code to official inventory.