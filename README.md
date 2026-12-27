<div align="center">

# Playwright Automation Testing

**Reliable end-to-end test automation built with Playwright and TypeScript.**

[![Playwright](https://img.shields.io/badge/Playwright-1.66.1-2EAD33?logo=playwright&logoColor=white)](https://playwright.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.1.2-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-5FA04E?logo=node.js&logoColor=white)](https://nodejs.org)
[![npm](https://img.shields.io/badge/npm-package--lock-CB3837?logo=npm&logoColor=white)](https://www.npmjs.com)
[![Chromium](https://img.shields.io/badge/browser-Chromium-4285F4?logo=googlechrome&logoColor=white)](#technology-stack)
[![E2E tests](https://img.shields.io/badge/E2E-179%20tests%20%C2%B7%2039%20files-2563EB?logo=playwright&logoColor=white)](#test-coverage-overview)
[![GitHub](https://img.shields.io/badge/GitHub-Kevin--JT%2FPlaywright--Automation--Testing-181717?logo=github&logoColor=white)](https://github.com/Kevin-JT/Playwright-Automation-Testing)

TypeScript [Playwright](https://playwright.dev) test suite for the
[Practice Software Testing](https://practicesoftwaretesting.com) demo shop
(“Toolshop”) — product catalogue, search and filtering, cart and checkout,
accounts, contact, and administration — validated with live-safe read-only
browser tests plus deterministic, mock-backed tests for state-changing flows.

**[View on GitHub](https://github.com/Kevin-JT/Playwright-Automation-Testing)** ·
**179 tests · 39 test files · Chromium**

</div>

---

## Table of contents

- [🚀 Overview](#overview)
- [✨ Key features](#key-features)
- [🧰 Technology stack](#technology-stack)
- [🎯 Test coverage overview](#test-coverage-overview)
- [🏗️ Project structure](#project-structure)
- [⚙️ Installation](#installation)
- [🔐 Environment configuration](#environment-configuration)
- [🧪 Running tests](#running-tests)
- [📊 Reporting and debugging](#reporting-and-debugging)
- [🛡️ Mocking and safety architecture](#mocking-and-safety-architecture)
- [⚠️ Known limitations](#known-limitations)
- [📚 Documentation](#documentation)

---

## Overview

**Practice Software Testing** is a public demo e-commerce application used to
practise manual and automated testing. This repository automates its official
scenario inventory (`docs/TEST_SCENARIOS.md`, 180 scenarios) so QA engineers
can check catalogue, account, checkout, and administration behaviour quickly
and repeatably.

Clone the repository, install dependencies, configure `.env`, install the
Chromium browser, and run the existing tests — no test code needs to be
written to get started.

### UI, mocked API, and diagnostic tests

| Kind | Runs against | What it proves |
|---|---|---|
| **Live-safe UI tests** | The public site, read-only or client-validation only | Real pages, navigation, catalogue search/filtering, forms, and UI state |
| **Mock-backed tests** | Locally intercepted API responses with synthetic fixtures | Frontend contracts and UI outcomes for auth, cart, checkout, payment, account, contact, and admin flows — without mutating real backend data |
| **Diagnostic tests** | The live page, asserting a control is absent | Evidence for application gaps (the three specification-filter scenarios); **not** functional passes |

> [!NOTE]
> A mocked pass proves the frontend behaves correctly against the mocked
> contract. It does **not** prove real backend persistence, payment
> processing, or email delivery. See
> [Mocking and safety architecture](#mocking-and-safety-architecture).

---

## Key features

| Area | What is covered |
|---|---|
| 🌐 Browser automation | End-to-end Chromium tests with Playwright locators, auto-waiting assertions, and isolated test contexts |
| 🔐 Authentication | Login, registration, forgot-password, guards for protected routes, and mocked sign-in / sign-out flows |
| 🛍️ Catalogue | Product overview and detail, quantity boundaries, related products, rentals, and pagination (live and mocked) |
| 🔎 Search & filtering | Text search, sorting, price range, brand and category filters, eco-friendly filter, and comparison |
| 🛒 Cart & checkout | Cart rendering, quantity updates, removal, totals/discounts, guest and logged-in checkout steps, address and postcode lookup |
| 💳 Payments (mocked) | Bank transfer, gift card, credit card, and BNPL **client-side validation** with synthetic data — no real payment is submitted |
| 👤 Account | Overview, profile, password change, TOTP setup, favourites, invoices (including PDF download), and messages |
| ✉️ Contact | Contact form validation and attachment scenarios (with two known application defects — see [Known limitations](#known-limitations)) |
| 🛠️ Administration | Dashboard, brands, categories, products, orders, users, messages, settings, and reports against mocked state |
| 🧱 Safety guards | Fail-closed route interception installed before navigation; unexpected mutations are aborted, recorded, and asserted absent |
| 📊 Reporting | Playwright HTML report, plus screenshots, videos, and traces retained on failure |
| ✅ Type safety | Strict TypeScript (`tsc --noEmit`) across config, utilities, fixtures, and tests |

---

## Technology stack

| Technology | Version / role in this project |
|---|---|
| [Playwright (`@playwright/test`)](https://playwright.dev) | **1.66.1** — test runner, browser automation, routing/mocking, HTML reporting |
| [TypeScript](https://www.typescriptlang.org) | **7.1.2**, strict mode — all specs, fixtures, and helpers are typed |
| [Node.js](https://nodejs.org) | **≥ 20** (required by Playwright 1.66.1) |
| npm | Lockfile-based installs (`package-lock.json`, lockfile v3) via `npm ci` |
| Chromium | The single configured browser project (`playwright.config.ts`) |
| [dotenv](https://www.npmjs.com/package/dotenv) | **18.0.10** — loads local `.env` configuration in `utils/env.ts` |
| Playwright HTML reporter | Generated locally in `playwright-report/`; not committed |
| API mocking | `page.route` request interception with synthetic fixtures and fail-closed guards (see below) |

---

## Test coverage overview

Current discovery, verified with `npx playwright test --list`:

| Measure | Count |
|---|---|
| Discovered tests | **179** |
| Test files | **39** (in `tests/` and `tests/advanced/`) |
| Advanced suite | 73 tests in 11 files (`tests/advanced/`) |
| Official scenario IDs appearing in test titles | **170 unique IDs** |
| Tests without an official scenario ID | 9 (legacy supplementary and basic request checks) |
| Official scenarios in the inventory | **180** (`docs/TEST_SCENARIOS.md`) |
| Manual-only scenarios | **10** (excluded from automation) |

The 180 official scenarios are classified in `docs/TEST_SCENARIOS.md` as
62 `LIVE_SAFE`, 65 `TEST_ENV_REQUIRED`, 43 `MOCK_REQUIRED`, and 10
`MANUAL_ONLY`. Three of the automated titles — `FILT-P-008`, `FILT-P-009`,
and `FILT-N-002` — are **diagnostic-only**: they prove the specification
filter controls are absent from the deployed UI and are not functional
coverage. This project does not claim 100% automation coverage.

> [!WARNING]
> **Latest full-suite snapshot supplied for this release:** 174 passed and
> 5 failed out of 179. The five include two known contact-attachment
> application defects and three tests that passed in later individual
> validation — so the suite is **not currently green**. Re-run locally for
> current numbers; an older 173 passed / 6 failed execution is a separate
> historical run and is not combined with this snapshot.

### Coverage areas

Authentication and navigation · account overview, profile, password, TOTP,
favourites, invoices, and messages · catalogue, product detail, search,
sorting, price range, brand/category filtering, pagination, rentals, and
comparison · cart · guest and authenticated checkout, address, and payment
validation · orders · contact forms · administration.

---

## Project structure

```text
Playwright-Automation-Testing/
├── .env.example            # Safe env template — copy to .env (never commit .env)
├── .gitignore
├── README.md
├── package.json            # Scripts: test, test:headed, test:report, typecheck
├── package-lock.json
├── playwright.config.ts    # Discovery, timeouts, reporter, failure artifacts
├── tsconfig.json           # Strict TypeScript settings
├── docs/
│   ├── TEST_SCENARIOS.md   # Official 180-scenario inventory (source of truth)
│   ├── FEATURE_INVENTORY.md
│   └── FRAMEWORK_SETUP.md
├── pages/                  # Placeholder only (.gitkeep) — no page objects yet
├── test-data/              # Synthetic fixtures: auth, catalog, checkout, products, search
├── utils/
│   ├── env.ts              # BASE_URL validation + derived apiOrigin
│   ├── apiSafety.ts        # Fail-closed guards for live-safe tests
│   └── checkoutMocks.ts    # Mocked cart / checkout / catalogue infrastructure
└── tests/
    ├── *.spec.ts           # Original feature suites (+ basic-*.test.ts, check.spec.ts)
    └── advanced/           # Additive suite: account, administration, authentication,
        ├── catalog, checkout, contact, filtering, navigation,
        ├── orders, payments
        ├── README.md
        └── support/advanced-mock-support.ts
```

| Folder | Purpose |
|---|---|
| `tests/` | Feature specs for the original suite, grouped by area |
| `tests/advanced/` | Additive advanced suite by feature domain, plus shared mock support |
| `test-data/` | Reusable synthetic fixtures — never real credentials or payment data |
| `utils/` | Environment access, API safety guards, and checkout mock infrastructure |
| `pages/` | Reserved placeholder (`.gitkeep` only); no Page Object Model is implemented yet |
| `docs/` | Scenario inventory, feature inventory, and framework setup notes |

```mermaid
flowchart TD
    A[Developer runs Playwright] --> B[playwright.config.ts<br/>BASE_URL via utils/env.ts]
    B --> C{Test type}
    C -->|Live-safe| D[Read-only public site]
    C -->|Mock-backed| E[Route interception<br/>synthetic fixtures]
    C -->|Guarded| F[Fail-closed guards<br/>abort unexpected mutations]
    D --> G[UI + request-contract assertions]
    E --> G
    F --> G
    G --> H[HTML report<br/>screenshots · video · traces on failure]
```

---

## Installation

**Prerequisites:** [Node.js](https://nodejs.org) ≥ 20 and npm, plus network
access to the application under test for live-safe tests.

```bash
git clone https://github.com/Kevin-JT/Playwright-Automation-Testing.git
cd Playwright-Automation-Testing

npm ci
npx playwright install chromium
```

> [!NOTE]
> `npm ci` installs Node dependencies from `package-lock.json` only.
> Playwright browser binaries are installed separately with
> `npx playwright install chromium` (safe to re-run).

Then create your local environment file (see below):

```bash
cp .env.example .env
```

---

## Environment configuration

Copy `.env.example` to `.env` and edit it locally. `.env` is git-ignored —
**never commit it or share it**, and never commit real credentials, tokens,
or authentication state (`playwright/.auth/`, cookies, browser profiles).

| Variable | Required | Safe placeholder / purpose |
|---|---|---|
| `BASE_URL` | **Yes** | `https://practicesoftwaretesting.com` — the site under test; must be a valid HTTP/HTTPS URL (validated in `utils/env.ts`) |
| `USER_EMAIL` | No | Optional account email; leave blank unless a helper explicitly requires it |
| `USER_PASSWORD` | No | Optional account password; leave blank unless required |
| `CHECKOUT_EMAIL` | No | Optional checkout account email; leave blank unless required |
| `CHECKOUT_PASSWORD` | No | Optional checkout account password; leave blank unless required |

No test in the current suite needs real credentials — authenticated flows use
synthetic mocked responses. The API origin is derived centrally in
`utils/env.ts` as the `api.` subdomain of `BASE_URL`; import `apiOrigin`
from there instead of hard-coding hosts.

---

## Running tests

All commands below are verified against this repository.

```bash
# Discover tests without executing them (179 tests in 39 files)
npx playwright test --list

# Run the full suite
npx playwright test

# Run sequentially with one worker (recommended for live tests)
npx playwright test --workers=1

# Run one spec file
npx playwright test tests/checkout-cart.spec.ts --workers=1

# Run the advanced suite only (73 tests in 11 files)
npx playwright test tests/advanced --workers=1

# Run one scenario by its official ID (test-name filter)
npx playwright test -g "AUTH-P-001"

# TypeScript check (strict, no emit)
npm run typecheck
# equivalent: npx tsc --noEmit
```

Available npm scripts (from `package.json` — no others are defined):

| Script | Command |
|---|---|
| `npm test` | `playwright test` |
| `npm run test:headed` | `playwright test --headed` |
| `npm run test:report` | `playwright show-report` |
| `npm run typecheck` | `tsc --noEmit` |

Defaults in `playwright.config.ts`: Chromium only, `fullyParallel: false`,
2 workers locally (1 in CI), 30s test timeout, 5s expect timeout.

---

## Reporting and debugging

Configured in `playwright.config.ts`: the HTML reporter writes to
`playwright-report/`, and failure artifacts go to `test-results/`
(screenshots only on failure; traces and videos retained on failure). Both
folders are local, git-ignored execution output — share them deliberately.

```bash
# Open the latest HTML report in your browser
npx playwright show-report
# or: npm run test:report

# Inspect the trace of a failed test
npx playwright show-trace test-results/<test-folder>/trace.zip
```

From the HTML report you can open the failure screenshot, video, and trace
attachments for each failed test and step through network, console, and DOM
snapshots in the trace viewer.

---

## Mocking and safety architecture

State-changing flows are never exercised uncontrolled against the live site.
Instead, interception is installed **before navigation** and fails closed:

- **`utils/apiSafety.ts`** — allows safe methods (`GET`/`HEAD`/`OPTIONS`) and
  aborts + records mutations and postcode lookups; passive monitoring asserts
  nothing unsafe reached the API.
- **`utils/checkoutMocks.ts`** — fulfils only explicitly recognised
  cart, catalogue, address, and auth contracts locally; payment, invoice,
  and whole-cart deletion endpoints are prohibited unless a test fulfils
  them locally, and unexpected requests are aborted and recorded.
- **`tests/advanced/support/advanced-mock-support.ts`** — continues only
  read-only `GET`s and verified catalogue `QUERY` searches (`/products`,
  `/products/search`) to the live backend; every other mutation must be
  mocked explicitly or it is blocked.

| Approach | Backend contact | Use it for |
|---|---|---|
| Live-safe | Real public site, read-only | Browsing, search/filtering, client-side validation |
| Mocked frontend contract | None for fulfilled endpoints; local synthetic responses | Auth, account, checkout, payment-validation, admin UI flows |
| Live application shell | Page loads and catalogue reads only | Proving diagnostics and live UI state |

Real payments, account mutations, email delivery, and other sensitive flows
are **not** intended for uncontrolled live execution in this project.

---

## Known limitations

- **Contact attachment defects (application):** the app rejects non-empty
  `.txt` attachments and accepts zero-byte files (`CONT-P-003` and
  `CONT-N-006` fail) — documented defects, kept visible, not fixed here.
- **Specification filters:** `FILT-P-008`, `FILT-P-009`, and `FILT-N-002`
  have no functional UI controls in the deployed app; the tests in
  `tests/advanced/filtering/` are diagnostics proving that absence.
- **Manual-only scenarios (10):** `NAV-N-003`, `AUTH-P-005`, `AUTH-P-006`,
  `AUTH-N-015`, `CHAT-P-001`–`CHAT-P-003`, `CHAT-N-001`, `LIVE-P-001`, and
  `LIVE-P-002` — OAuth, chat, live-activity, and external-network behaviour
  excluded from automation by the official inventory.
- **Environment-dependent tests:** live-safe tests depend on the public
  site, its catalogue data, and network latency; a small number (for
  example `NAV-N-001`) have been intermittently unstable in full-suite runs
  while passing individually. No dedicated staging environment is configured
  in this repository — `BASE_URL` selects the target.
- **Mock-dependent coverage:** mocked scenarios verify frontend contracts,
  not backend persistence, real payments, or email delivery.
- **`pages/` is a placeholder:** there is no Page Object Model yet; specs use
  locators directly with shared utilities and fixtures.

---

## Documentation

| Document | Contents |
|---|---|
| [`docs/TEST_SCENARIOS.md`](docs/TEST_SCENARIOS.md) | Official 180-scenario inventory — IDs, steps, classifications, and statuses |
| [`docs/FEATURE_INVENTORY.md`](docs/FEATURE_INVENTORY.md) | Feature-by-feature inventory with routes, selectors, and live-verification evidence |
| [`docs/FRAMEWORK_SETUP.md`](docs/FRAMEWORK_SETUP.md) | Framework purpose, folder structure, safety boundaries, and run commands |
| [`tests/advanced/README.md`](tests/advanced/README.md) | Advanced suite purpose, structure, and mock philosophy |

---

## License

This project's original automation code and documentation are licensed under
the MIT License. See [LICENSE](LICENSE) for the full license text.

The MIT grant applies only to original project material that the copyright
holder is authorized to license. Third-party dependencies retain their
respective licenses, and the Practice Software Testing application, website,
trademarks, assets, and other third-party material are not relicensed by this
repository's MIT notice. No affiliation with, or endorsement by, the
application owner is implied.

---

<div align="center">

### Repository

[github.com/Kevin-JT/Playwright-Automation-Testing](https://github.com/Kevin-JT/Playwright-Automation-Testing)

**Playwright Automation Testing** — Playwright 1.66.1 · TypeScript · Chromium · Node.js ≥ 20

*Clone it, configure `.env`, install Chromium, and run the tests.*

</div>
