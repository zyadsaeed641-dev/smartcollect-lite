> For inline client creation, automatic numbering, Mark as Paid and the new additive migration, see [Issue #9](fast-invoice-creation.md). This guide records Phase 6 behavior and validation.

# Phase 6: company clients and invoices

Authenticated workspace pages now read the existing `clients` and `invoices` tables. No fictional data is loaded into the application. The legacy `src/lib/data.ts` is retained solely for its old unit regression tests; the browser accessibility suite inserts its fixtures into disposable local Supabase using authenticated users.

## Using the workspace

Create a client from Clients or the dashboard, then create an invoice. Clients have a required name, optional billing email and optional company-unique reference. Client UUIDs, rather than names or emails, identify records: two clients with the same name remain separate. The invoice client selector includes the reference or a short UUID label to distinguish them. Archived clients remain visible; new invoices cannot select them, while existing invoices may retain their archived client.

Invoices support a company-unique invoice number, client, description, positive amount, ISO currency, issue date, due date and lifecycle status. The due date must be on or after the issue date. Open an invoice’s details and choose **Edit invoice** to change it. Save results are announced and focused; forms wait for hydration before accepting edits, show a pending state, disable duplicate submissions, retain input on errors, and provide a route back to the list after success. Empty companies have explicit empty states and creation links, with no fabricated balances or invoices.

- **Draft:** not included in outstanding balances.
- **Sent:** outstanding total minus any previously recorded partial payment. Overdue means its due date is before today in UTC; Due soon means today through seven days ahead, inclusive. Other sent invoices are Outstanding.
- **Paid:** records the full invoice amount and a paid timestamp. The timestamp is preserved when editing an already-paid invoice. This is a manual accounting record, not payment processing. Moving a paid invoice to another state clears its paid amount and timestamp.
- **Void:** excluded from balances; clears recorded paid amounts and the paid timestamp as required by the existing database constraint.

Dashboard summaries and each client’s balances separate currencies; no exchange rates or cross-currency sums are used. “Paid this month” uses fully paid invoice records and their UTC paid dates, not due dates or invoice issue dates. It is not a cash receipt ledger for partial payments. The UI preserves existing partial amounts on draft/sent edits, rejects changing currency while a partial amount exists, and rejects totals at or below that partial amount. Entering partial payments is outside this phase.

Amounts are validated as decimal strings and converted exactly to integer minor units using each currency’s precision (for example GBP 2, JPY 0, KWD 3 decimal places). Each invoice respects the schema’s positive safe-integer bound. Aggregation uses BigInt, so totals remain exact even above that bound; formatting preserves fractional minor units without floating-point arithmetic. TypeScript targets ES2020 for this browser-supported integer arithmetic.

## Data access and security

The existing session and earliest-membership selection determine the active company. Every request creates an authenticated Supabase SSR client using the publishable key and session cookies. Reads use explicit company filters in addition to RLS, including for users who belong to more than one company. Forms cannot choose their company or author: submitted identity fields are ignored. Client IDs and invoice IDs are UUID-validated and looked up inside the active company before writes. Invoice ownership, lifecycle, currency, decimal precision, amounts, field lengths and dates are validated on the server. SQL constraints and RLS remain the final protection.

Writes use only allowed columns; defaults populate authorship. Updates compare the editor’s version with the current row and condition the write on the database timestamp, preventing stale forms and concurrent read/write changes from silently overwriting one another. No service-role client, secret key, new policy, migration or schema change is introduced. Database failures return controlled messages instead of raw database details. Data is read with `no-store`, request-local React memoization, and explicit 500-row paging to avoid the default API row-limit truncating reports. Successful actions revalidate the workspace layout, including counts and balances.

## Local verification

Follow [authentication.md](authentication.md) to start the unlinked disposable local stack; it uses the existing migrations only on the local database. Then run:

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e -- --workers=2
```

Use `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` when testing with the managed environment’s installed Chromium. Browser helpers refuse hosted Supabase URLs and authenticate ordinary local users; no admin key is used. The existing authentication scenarios remain, while workspace accessibility tests now use real persisted fixture records. Management scenarios cover empty states, client creation, duplicate references and same-name clients, invoice creation/edit/reload in a fresh browser context, search/status filters, multi-currency dashboard/client balances, pending and validation errors, partial payment preservation, cross-company read/write denial, active-company enforcement for a user with two memberships, all four lifecycle transitions, JPY precision, and stale-editor rejection. New unit tests cover precision, safe bounds, dates, lifecycle derivation, aggregation and grouping by UUID/currency.

## Manual configuration and limits

No new environment variables or hosted database changes are needed. Keep the existing `.env.example` setup: Supabase URL, publishable key and site URL, plus the manual Auth site/redirect/email configuration described in the authentication guide. Never use a secret/service-role key in the application, and never commit `.env.local`.

The two database migrations were **already manually executed in the cloud project**. Their migration history must be reconciled before any future automated deployment. This phase neither applies nor reapplies them remotely. Review the branch and PR before deploying the frontend against existing company data.

Company switching, client editing/deletion/archiving controls, invoice deletion, attachments, tax/line items, currency conversion, payment processing and email sending are not implemented. Currency entry uses the runtime’s supported ISO currency list. Reports use multiple paged requests rather than a transaction snapshot: concurrent edits may require a refresh. All company records are loaded for filtering and reporting; server pagination/aggregate RPCs should precede very large workspaces. Follow-up scheduling/history editing and company settings editing remain outside this phase.

## Results for this branch

Lint, TypeScript checking and the production build passed. All **24 unit tests**, **84 browser tests** (69 existing scenarios plus 15 management runs across 1440px, 390px and 320px), and the existing **117 pgTAP assertions** passed, with zero failures or skips in the final runs. Browser tests used installed Chromium and real disposable local Auth/PostgREST; pgTAP reported `Files=1, Tests=117` and `Result: PASS`. Desktop and mobile invoice/dashboard screenshots were reviewed. The existing migrations, authentication logic and RLS policies are unchanged; no hosted Supabase project was contacted or modified.
