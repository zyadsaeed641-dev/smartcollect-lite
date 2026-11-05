# PR #13 — Smart Multi-Currency Dashboard

Branch: `feat/smart-multi-currency-dashboard`, based on `a8b7c9b` (main including merged PR #12).

## What the owner sees

The financial overview now has **exactly four cards**, regardless of the number of invoice currencies: Total outstanding, Overdue, Due soon and Paid this month. The selected code is shown above the cards, and the labelled Dashboard currency control changes all four together. Unpaid currencies come first in the dropdown. Zero-balance currencies remain selectable, without taking up extra rows of cards.

**All currencies** starts collapsed. It opens a compact table of outstanding balances, payments this month and paid invoices to date for every available currency. Each row includes an invoice count and a keyboard-accessible currency button that selects its cards. The table has row/column headers, a dated caption, sticky column headings, a labelled focusable scroll area and a 340px height limit. This keeps the financial section compact with 20 currencies. Existing invoice lists and follow-up information remain unchanged and continue to include all currencies.

The existing light canvas, dark green colours, cards, typography and responsive grid are retained. No new dependency or production configuration is needed. Long currency prefixes can wrap before the numeric value on narrow cards, keeping normal decimal amounts together without altering their formatted text, accessible text or copy/paste value.

## Which currency is selected

1. A valid choice remembered for the current signed-in user and company wins.
2. Otherwise use the company’s configured currency when it has invoice activity, including paid-only, draft or void activity.
3. If the default has no activity, choose an unpaid currency. If there are none, choose a currency with a payment this month, then a currency with historical activity. Within an activity group, choose alphabetically; amounts from different currencies are never compared.
4. With no invoices, show four explicit zeroes in the configured currency and a link to create the first invoice.

When the default has no invoices, a brief note explains why another currency is available instead. A zero-outstanding selection says that clearly and points to unpaid currencies when any remain. Paying the last invoice keeps the current currency visible with its updated zero balance and payment figure. It does not make its currency disappear or unexpectedly switch to another balance.

Selection uses **sessionStorage**, scoped by authenticated user ID and company ID, storing only a currency code. It survives navigation/reloads in that browser tab; it is not a cross-device preference. Unknown, malformed or no-longer-available codes are ignored. A blocked storage API leaves the selector functional on the current page. The server renders the company/default fallback first and safely restores a remembered choice after hydration. No preference cookie, database table, API, URL authorization field or company-switching mechanism is added.

## Financial accuracy and security

The real dashboard still calls the existing authenticated, request-scoped `workspaceData()` query. Its membership resolution, explicit company filter and RLS are unchanged. The client receives already company-scoped summary strings; the preference never affects a query, session, membership or authorization decision.

The four KPI amounts/counts are the **unchanged `currencySummaries` results**, with UTC reporting dates. Sent balances subtract recorded part payments; drafts/void invoices remain excluded from outstanding. Monthly payments still count fully paid invoices using their existing paid timestamp, up to the reporting date. No status, amount, timestamp, payment, invoice or client is written when switching currencies.

The extra **Paid invoices to date** column sums fully paid invoice amounts through the same reporting date, without the month cutoff. It excludes future-dated records, drafts, voids and sent/part-paid invoices. This explicitly named figure is not a new payment-history ledger or an attempt to date individual part payments. Older paid-only currencies therefore have meaningful history even when their current-month payment is zero. Full invoice records remain available in Invoices.

All sums use BigInt minor units and are serialized as strings. Formatting uses the existing currency-specific precision, including JPY and KWD. There are no combined-currency totals, invented conversion rates, rounding through floating-point sums or cross-currency amount rankings.

No hosted Supabase connection, migration, reset, local database initialization, schema/policy/Auth/Supabase configuration change or dependency installation was performed. Existing cloud migration history remains unchanged. CSV parser, importer, validation and server actions are untouched.

## Tests and executed results

- ESLint: passed with no warnings.
- TypeScript checking: passed.
- Production build using existing public loopback settings: passed.
- Unit suite: **51 passed, 0 failed, 0 skipped**, including 8 new dashboard cases.
- Dashboard component browser/axe suite: **30 passed, 0 failed**, covering desktop 1440px, mobile 390px and 320px.
- Existing CSV component browser/axe suite: **21 passed, 0 failed**, unchanged assertions.
- Real dashboard/Supabase E2E: attempted on desktop with fail-fast. **1 failed during account setup, 2 did not run**, with `Local signup failed (auth error)`. Safe preflight independently returned `STACK_NOT_RUNNING`. No initialized local Supabase containers or database volumes are available, and starting fresh would run prohibited migrations.
- Full real browser suite: **153 tests collected** (previous 144 plus 9 dashboard runs), not executed because local Auth/database services are absent. Collection is not a test pass. SQL/RLS tests were not run for this presentation change.

The new unit tests verify one/many/no currencies, preferred/default/fallback selection, paid-only history, the final unpaid invoice becoming paid, partial balances, current/previous/future paid dates, zero/three-decimal precision, sums exceeding Number.MAX_SAFE_INTEGER and unchanged input records. Every KPI is compared directly with the existing ledger function.

The isolated browser harness renders the actual financial component, real calculations and CSS using explicit synthetic invoice snapshots. It tests keyboard selection and table scrolling, announcements, scope of preferences, blocked storage, stale values, navigation, zero states, 20-row table bounds, narrow-screen value wrapping, financial values and axe WCAG A/AA scans. It does **not** prove database persistence, authentication, RLS or the real Mark as Paid operation. Synthetic screenshots were captured and visually reviewed; CI retains overview/table images.

Real integration tests are also added for authenticated twenty-currency data, persisted navigation preferences, unchanged invoice/payment snapshots, the actual Mark as Paid refresh, timestamp preservation, configured empty-company currency and historical fallback. The existing management test now selects USD before asserting USD cards instead of expecting two sets of cards simultaneously. All previous assertions remain enabled. CI runs the real suite and both isolated suites; real backend checks must pass there before merge. Hosted CI and live production data were not tested.

## Reproduce

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
npx playwright test --config playwright.dashboard-ux.config.ts
npx playwright test --config playwright.csv-ux.config.ts
```

The isolated browser suites need no Supabase service or credentials. Use Playwright’s installed Chromium; this managed environment uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`. To run real integration tests, use an **already initialized, unlinked disposable** local test stack and the documented public-settings exporter, then:

```sh
node scripts/with-local-auth-env.mjs npm run test:e2e -- tests/e2e/dashboard-currency.spec.ts
node scripts/with-local-auth-env.mjs npm run test:e2e
```

Do not start a fresh database, run a migration/reset, or point tests at hosted Supabase for this task. No manual production configuration is required. Remaining limits: remembered choices are per tab/user/company, restoring a choice happens after hydration, the existing company data lookup still pages the full invoice set, and real backend/hosted CI validation is outstanding. Do not merge automatically.
