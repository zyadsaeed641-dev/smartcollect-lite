> Current rollout note: the owner reports the PR #10 migration is already manually applied in the hosted project. Do not reapply it. The [CSV import feature](csv-import.md) requires no new migration; the deployment notes below record the original PR #10 delivery.

# Issue #9: fast invoice creation and payment marking

Create Invoice now works for a company with no clients. Choose **Create a new client** and enter the name (email/reference are optional), or **Use existing client** and search by name, email or reference before selecting. Duplicate names are distinguished by reference or UUID label; selected values are stable client UUIDs. Switching modes or cancelling creates no records. Both new records save only when the invoice is submitted.

The form suggests the next company invoice number, such as `INV-0001`. You can edit it. An unchanged suggestion can be adjusted by the database if another form has already taken it; the success banner and disabled number field show the actual saved number. Manually edited numbers are never silently changed: duplicates return an error and keep the entered values. Suggestions are not reservations, and numbering is not a gapless statutory sequence.

Open an invoice’s details to use **Mark as Paid** on a sent invoice. Confirm that it is fully paid, then submit. The server takes the amount from the stored invoice, records the full amount and a server timestamp in one update, and refreshes the workspace. Dashboard summaries, client balances, row status and the open dialog use the refreshed data without a manual reload. If a status filter removes the paid row, closing the dialog returns keyboard focus to invoice search. Paid invoices do not expose the action again; retries preserve their original paid timestamp. Draft/void invoices remain editable through the existing editor.

This is a manual full-payment record, not payment processing or partial-payment history. CSV import, automated reminders, notifications and partial-payment history are not implemented.

## Atomicity, retries and authorization

The additive migration `20261104000100_atomic_invoice_creation.sql` adds two nullable request-metadata columns and a company-scoped unique request index to invoices. Existing rows remain unchanged with null metadata. It adds `create_invoice_with_client`, an explicit **SECURITY INVOKER** RPC, with execute permission only for authenticated users. It retains existing RLS and grants rather than bypassing them.

The RPC derives the active company from the caller’s earliest membership, using the same creation-time/UUID ordering as the application. There is no caller-supplied company or author argument. It checks that an existing client is active in that company, or inserts the new client and invoice in one database transaction. A failure (including a duplicate invoice number) rolls back both inserts. Standard schema foreign keys, lifecycle/payment constraints, author defaults and RLS apply. The server also validates names, optional email/reference, supported currency precision, positive amount, number, dates and status before calling it.

A request UUID stays with the open creation form. The RPC serializes creation per company and records a SHA-256 fingerprint of the requested payload. Identical retries return the existing invoice; changed payloads with a committed key are rejected. Request metadata is insert-only through the Data API. It is not an authentication secret. The database unique number constraint remains authoritative, including for direct API writers outside the RPC. Concurrent automatic creations are reallocated under the company lock; direct API/edit conflicts may still require retrying after a uniqueness error, with no partial insert.

Mark as Paid uses an authenticated, request-scoped client, explicit active-company/UUID checks, a required confirmation value, and the version the customer opened. A conditional update checks company, status and timestamp together. A stale record requires closing/reopening and confirming again. Concurrent completed payment writes are recognized as already paid. Submitted amounts, company IDs and invoice selectors cannot redirect the action to another record. Revoked sessions/memberships still use the existing route/action guards. No service-role key or privileged application client is introduced.

## Local testing

Use the documented [local Auth environment](authentication.md#local-authentication-tests), unlinked from any hosted project. Starting a new disposable database applies all three proposed migrations locally. For an already-running **disposable local** database, explicitly use `npx supabase migration up --local`; never add `--linked`, `db push` or a production connection URL. No existing migration is edited.

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e -- --workers=2
npx supabase test db --local
```

The browser suite retains Auth recovery, real-data management, tenant isolation and axe checks. New scenarios cover inline persistence, selected-client search/duplicate names, rollback, pending/duplicate submission prevention, retries, concurrent RPC requests, two open invoice forms, actual allocated-number feedback, stale payment actions, forged selectors, immediate balance/status changes and mobile dialog focus. An Auth axe helper now waits for the streamed title and completed form rendering before scanning; no accessibility rule or assertion was disabled.

The new pgTAP file contains 24 assertions for atomic creation, rollback, replay, request immutability, numbering collisions, anonymous denial, multi-company active-company enforcement and invoker security. It runs alongside all 117 original assertions. CI now runs both SQL suites against its disposable local stack. The managed environment uses system Chromium through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` and preserves local container health checks. Desktop and 390px invoice forms were also captured and reviewed locally.

## Deployment and limits

The new RPC is required before deploying this frontend. **No hosted migration has been applied by this task.** Review the additive migration and verify the old migration history first: the two original cloud migrations were already executed manually and must not be reapplied. After reconciliation, apply only this new migration through a separately authorized deployment, test it, and then deploy the frontend. The index/DDL requires database locks; account for existing table size when scheduling deployment. No new environment variables, Auth URL changes or secret keys are needed.

All company data is still fetched through paged requests for in-memory selection/filtering/reporting; very large workspaces need server-side search/pagination. Invoice numbers remain editable text, not a reserved sequence. A deliberate new form has a new request key; leaving an uncertain save and starting a new form is not an idempotent retry. Retry the same open form/details or check the invoice list first. Stale payment dialogs must be reopened. Existing historical paid/partial data follows the previously documented accounting rules; no partial-payment entry/history UI is added.

The issue body could not be retrieved because GitHub’s API returned 403; this implementation follows the acceptance criteria supplied in the task. Hosted Supabase, production data and existing migrations/security policies were not modified.

## Final validation

Lint, typecheck and production build passed. All **32 unit tests**, **123 browser/Auth/accessibility tests** at 1440px, 390px and 320px, and **141 pgTAP assertions** passed with zero failures or skips in the final runs. SQL results were `Files=2, Tests=141` and `Result: PASS` (117 original assertions plus 24 new ones). Browser results include all 108 previous scenarios and 15 new runs across the three viewports. No existing security/accessibility assertion was disabled. The CI workflow YAML also parses successfully. Hosted CI and hosted rollout remain unverified.
