# SmartCollect Lite

A responsive invoice dashboard for small UK web design and marketing agencies. Built with Next.js App Router, TypeScript, Tailwind CSS 4 and ESLint. All data is fictional and denominated in GBP; no backend, payments, authentication or email service is connected.

## Development

Use Node.js 20.9+ (verified with Node.js 24) and npm.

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

Use Node.js 24 for the built-in TypeScript support used by the unit tests.

```sh
npm test                      # invoice totals, payment month and client-ID grouping
npx playwright install --with-deps chromium
npm run build
npm run test:e2e               # starts its own production server on port 3100
```

Playwright runs at desktop (1440px), mobile (390px), and narrow mobile (320px) widths. It checks unique page titles, the app icon, layout overflow, readable text sizes, row headers, visible mobile amounts/statuses, filtering, keyboard dialog focus and restoration, client balances, and the branded 404. Axe-core scans every page plus empty search results and open dialogs for WCAG A/AA rules and best practices. Screenshots, failure traces and the HTML report are saved under ignored `test-results/` and `playwright-report/` directories and uploaded by CI. Automated scans supplement manual assistive-technology testing.

If browser downloads are unavailable but Chromium is already installed, use `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:e2e`. CI installs and uses Playwright's pinned Chromium. Do not run a development server and a production build against the same `.next` output concurrently.

The mock invoices in `src/lib/data.ts` remain the single source of truth. Stable `clientId` values group repeated invoices even when a client name changes and distinguish different clients sharing a display name. Client cards count every invoice and sum only unpaid balances. Dashboard summaries use invoice status, with `paidOn` and the fixed demo reporting date determining payments received this month.

## Proposed database foundation

The [Supabase schema and security guide](docs/database.md) documents proposed company-isolated tables, onboarding/membership RPCs, and 117 pgTAP security assertions. SQL files are in `supabase/migrations` and `supabase/tests/database`. Both migrations and all 117 assertions passed in a disposable local Supabase PostgreSQL 17 database; no remote project or frontend integration was involved. CI parses SQL without running migrations. The guide records exact validation results and explicit local-only application/test/cleanup commands; deployment still requires separate review.
