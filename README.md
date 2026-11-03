# SmartCollect Lite

A responsive invoice workspace for small UK web design and marketing agencies. Built with Next.js App Router, TypeScript, Tailwind CSS 4 and Supabase Auth. Accounts and company memberships use Supabase; invoices remain fictional GBP demo data. No payment processing or automated follow-up emails are connected.

## Development

Use Node.js 24 and npm. Copy `.env.example` to the ignored `.env.local`, configure the project URL, publishable key and canonical site origin, and complete the [manual Supabase Auth setup](docs/authentication.md). No secret/service-role key is needed. Missing configuration leaves authentication unavailable and protected routes inaccessible.

```sh
npm ci
npm run dev
```

## Checks and production

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

Open the development server on port 3000. The dashboard includes derived invoice totals, working search and status filters, an invoice details dialog, and a filtered empty state. The sidebar links to invoice, follow-up, client and read-only settings pages. Follow-ups are informational; no messages are sent. The dashboard uses a fixed demo reporting date of 3 November 2026.

## Structure

- `src/app`: App Router pages, layout and responsive theme
- `src/components`: sidebar, invoice table, status badge, summary card and empty state
- `src/lib/data.ts`: typed mock invoices, GBP formatting and totals

To check the empty state, search for a client that does not exist. Check navigation and invoice dialogs with a keyboard, and narrow the viewport to verify the mobile navigation and horizontally scrolling table.

## Pull request checks

GitHub Actions runs `npm ci`, lint, TypeScript checking and a production build on every pull request using Node.js 24. Type checking generates Next.js route types before running `tsc`, so it works before the first build. The workflow uses read-only repository permissions and cancels superseded runs for the same PR.

Keyboard checks: use the first Tab stop to skip to the main content. Focus the invoice table and use the arrow keys to scroll its columns on narrow screens. Open invoice details, verify focus stays in the dialog, then press Escape and confirm focus returns to the invoice button. Search result counts are announced as filters change. At 320px width, controls stack and navigation wraps; at short desktop heights, the sidebar scrolls independently.

## Automated tests

Use Node.js 24 for the built-in TypeScript support used by the unit tests. Before browser tests, start the disposable local Auth stack and generate `.env.test.local` using the [local Auth testing procedure](docs/authentication.md#local-authentication-tests). Tests refuse hosted Supabase targets and authenticate through real local accounts; there is no production bypass.

```sh
npm test                      # data calculations and auth/config validation
npx playwright install --with-deps chromium
node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e # production server on port 3100
```

Playwright runs at desktop (1440px), mobile (390px), and narrow mobile (320px) widths. It checks unique page titles, the app icon, layout overflow, readable text sizes, row headers, visible mobile amounts/statuses, filtering, keyboard dialog focus and restoration, client balances, and the branded 404. Axe-core scans every page plus empty search results and open dialogs for WCAG A/AA rules and best practices. Screenshots and the HTML report are saved under ignored `test-results/` and `playwright-report/` directories. Auth traces are disabled; CI uploads only dashboard/invoice screenshots. Automated scans supplement manual assistive-technology testing.

If browser downloads are unavailable but Chromium is already installed, use `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium node scripts/with-local-auth-env.mjs npm run test:e2e`. CI installs and uses Playwright's pinned Chromium. Do not run a development server and a production build against the same `.next` output concurrently.

The mock invoices in `src/lib/data.ts` remain the single source of truth. Stable `clientId` values group repeated invoices even when a client name changes and distinguish different clients sharing a display name. Client cards count every invoice and sum only unpaid balances. Dashboard summaries use invoice status, with `paidOn` and the fixed demo reporting date determining payments received this month.

## Proposed database foundation

The [Supabase schema and security guide](docs/database.md) documents proposed company-isolated tables, onboarding/membership RPCs, and 117 pgTAP security assertions. SQL files are in `supabase/migrations` and `supabase/tests/database`. Both migrations and all 117 assertions passed in a disposable local Supabase PostgreSQL 17 database; no remote project was involved in that validation. CI parses SQL without running migrations. The guide records exact validation results and explicit local-only application/test/cleanup commands; deployment still requires separate review.

## Authentication and cloud migration history

See [Phase 5 authentication](docs/authentication.md) for routes, session verification, company onboarding, environment variables and manual Supabase settings. Both versioned SQL migrations were already manually executed in the cloud project, as reported by the user. **Reconcile verified migration history before any future automated cloud deployment; do not reapply the SQL to resolve the history mismatch.** This phase changes no database schema and executes no remote migrations.
