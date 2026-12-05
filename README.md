# SmartCollect AI

A responsive invoice workspace for small UK web design and marketing agencies. Built with Next.js App Router, TypeScript, Tailwind CSS 4 and Supabase Auth. Accounts, company memberships, clients and invoices use authenticated Supabase data. No payment processing or automated follow-up emails are connected.

**Hackathon build work:** The payment-promise workflow started in ILMUcode and was then reviewed and hardened. In Follow-ups, record a promise for a due or overdue unpaid invoice, track its status, and prepare a manual email draft. Promises are stored in this browser only; they do not sync to other devices, change invoices, or send email.

The authenticated dashboard is at `/`. Open `/welcome` for the public product page and synthetic interactive demo. The workspace includes a read-only English Collection Copilot, explainable dashboard priorities and editable English reminder drafts. Email and WhatsApp are manual handoffs. Model configuration is optional.

See the [release candidate runbook](docs/release-candidate.md) for deployment, SMTP and provider setup, and the [demo and submission guide](docs/hackathon-demo.md) for the presentation and user testing.

## CSV invoice import

Use **Import CSV** beside Create invoice to upload, match columns, review clients/errors, and explicitly confirm ready rows. Includes a sample template, safe retries and skipped-row downloads. [Format, security, retry and rollout guide](docs/csv-import.md). No new migration is required; the owner reports the PR #10 migration is already manually applied. Do not reapply existing cloud migrations.

## Multi-currency dashboard

Choose a currency to see exactly four financial cards. Unpaid currencies are listed first; expand **All currencies** for compact balances, current-month payments and paid invoice history. The company default is used when it has activity, and choices are remembered per user/company in the browser tab. No currencies are combined or converted. See [selection rules, accounting details and exact test results](docs/smart-multi-currency-dashboard.md).

## Manual follow-up messages

Open Follow-ups to prepare a Friendly, Professional or Firm but polite reminder for an unpaid sent invoice. Edit/copy it or open your own email draft, send externally, then explicitly confirm sent to keep company-scoped history. Copying never records delivery. Paid invoices leave the queue but retain their activity. See [the workflow, security and tests](docs/manual-follow-ups.md). **Persistent recording requires the separately reviewed [new SQL deployment](docs/manual-follow-up-deployment.md); it has not been applied to hosted Supabase by this task.** No email provider or extra environment variables are needed.

## Development

Use Node.js 24 and npm. Copy `.env.example` to the ignored `.env.local`, configure the project URL, publishable key and canonical site origin, and complete the [manual Supabase Auth setup](docs/authentication-recovery.md). No secret/service-role key is needed. Missing configuration leaves authentication unavailable and protected routes inaccessible.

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

Open the development server at `http://localhost:3001`. The dashboard includes derived invoice totals, working search and status filters, an invoice details dialog, and a filtered empty state. The sidebar links to invoice, follow-up, client and read-only settings pages. Follow-ups prepare manual reminders and keep explicitly confirmed activity; the app sends no messages. Dashboard totals and client balances are grouped by currency, with UTC reporting dates. Create an invoice with an inline new client or a searchable existing client, accept/edit the suggested number, and mark sent invoices fully paid from their details. See [Issue #9 changes and required migration](docs/fast-invoice-creation.md). See [Phase 6 client and invoice management](docs/real-client-invoice-management.md) for accounting rules, security, validation and limitations.

## Structure

- `src/app`: App Router pages, layout and responsive theme
- `src/components`: sidebar, invoice table, status badge, summary card and empty state
- `src/lib/workspace`: authenticated, company-scoped reads and server actions
- `src/lib/ledger.ts`: exact currency formatting, validation, balances and totals
- `src/lib/supabase/database.ts`: application types matching the existing schema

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

Supabase is the application’s source of truth. Client UUIDs group invoice records even when names repeat. Sent invoices contribute their remaining balances; draft and void records are excluded. Paid-this-month summaries use paid timestamps. All currencies remain separate. The former mock module is used only by legacy regression tests and is not imported by workspace pages. Management browser tests cover persistence, lifecycle changes, exact amounts, validation feedback and cross-company isolation with ordinary authenticated local users.

## Proposed database foundation

The [Supabase schema and security guide](docs/database.md) documents proposed company-isolated tables, onboarding/membership RPCs, and 117 pgTAP security assertions. SQL files are in `supabase/migrations` and `supabase/tests/database`. Both migrations and all 117 assertions passed in a disposable local Supabase PostgreSQL 17 database; no remote project was involved in that validation. CI initializes only disposable local Supabase for browser tests; it never applies migrations remotely. The guide records exact validation results and explicit local-only application/test/cleanup commands; deployment still requires separate review.

## Authentication and cloud migration history

See [confirmation, resend and password recovery](docs/authentication-recovery.md) for the current customer flows, supported email templates, exact redirect configuration, local test coverage and known PKCE limitations.

See [Phase 5 authentication](docs/authentication.md) for routes, session verification, company onboarding, environment variables and manual Supabase settings. The two original SQL migrations were already manually executed in the cloud project, as reported by the user. **Reconcile verified migration history before any future automated cloud deployment; do not reapply the SQL to resolve the history mismatch.** This phase changes no database schema and executes no remote migrations.
