# Smart CSV Invoice Import

Import CSV sits beside Create invoice on the Invoices page. It is intended for an agency owner moving existing invoice records into SmartCollect, without sending email or taking payments.

The page is headed **Import your invoices** and shows three stages: **Upload → Review → Import**. It stays on one page. Optional help explains exports from Excel and Google Sheets, and the sample reminder asks you to replace its example rows. See [PR #12 UX changes and verification](csv-import-ux.md) for the current interface and test status.

## How to use it

1. Download the sample CSV, or export your invoices as **CSV UTF-8, comma-separated**. Choose a file or drop it onto the upload area. Uploading only reads the file; it never saves invoices.
2. Check the suggested column matches. Correct matches stay in an expandable section; only required columns needing your choice are shown immediately. Common Client/Customer/Company, Invoice Number/Invoice ID/Invoice #, Total/Amount, date, status and email headings are recognised. If two columns could mean the same thing, no column is silently chosen. Select the intended column manually. A column can be used only once. Your corrections are preserved when the choices collapse after review.
3. Select **Review import**. The server checks your company’s current clients and invoice numbers. The preview shows every row with its source line, client, invoice, amount/currency, dates, status and plain-English issues. Counts distinguish ready invoices, duplicates and rows needing attention. Invoice totals are shown separately for each currency. The table scrolls rather than making the whole page excessively long.
4. Review any uncertain client groups. Select the intended existing client or explicitly create one separate new client for that group. Select **Update preview** beside the changed choices, or **Review import** again. Existing client details are kept; a CSV email never overwrites an existing billing email. Mapping/client changes invalidate the old confirmation.
5. Tick the confirmation checkbox and select **Import N invoices**. Only ready rows are attempted. The checkbox/button explicitly state how many rows will be skipped. The app reports progress and each row’s outcome. Successful rows remain saved even if another row fails.
6. The result replaces the review so you can see what happened straight away. Use **View invoices**, download skipped/error rows to help fix the original file, or use **Retry safely** when a save could not be confirmed. A new preview checks existing invoice numbers again and never overwrites invoices.

Conveniences include the downloadable template, automatic unambiguous mappings, empty/invalid-file guidance, client-group reuse, exact currency-aware validation, source-line error messages, separate-currency preview totals, progress/results, safe retries, downloadable skipped-row reports, and a direct route back to invoices. Controls are labelled and keyboard accessible; preview/results receive focus when ready. Mobile tables and results scroll within bounded regions, with visible swipe/keyboard guidance.

## File rules

- One `.csv` file per import; up to **256 KB**, **200 invoice rows**, **30 columns**, and **10,000 characters per value**. Empty lines are ignored. UTF-8 BOM, CRLF/LF/CR, quoted commas, escaped double quotes and quoted multiline values are supported. Broken quoting, invalid UTF-8/unsupported control characters, oversized values and malformed row widths are reported rather than truncated.
- Required columns: **client, invoice number, amount, currency, issue date, due date, status**. Optional: **billing email, description**. Unused columns are ignored. Header names may be corrected through mapping, including duplicate headers, which are displayed with column numbers.
- Dates must be real calendar dates in `YYYY-MM-DD` or UK `DD/MM/YYYY` format. US-style dates are not guessed. Due date must be on/after issue date.
- Amounts must be positive plain decimals without currency symbols or thousands separators. Precision follows the selected supported ISO currency: GBP 12.50, JPY 12, KWD 12.500. The schema’s safe-integer minor-unit bound remains enforced. Preview totals use exact BigInt arithmetic. No exchange rates or combined-currency totals are used.
- Status is Draft, Sent, Paid or Void (case-insensitive). “Overdue” is derived from a sent invoice’s due date, not an import lifecycle status. Paid records the full amount and **the import-time paid timestamp**, not a historical bank payment. It is excluded from collection follow-ups. This import does not support partial payments/history, line items, tax calculation, reminders or notifications.
- Invoice numbers are required, trimmed and otherwise preserved, including leading zeros and case. **Duplicate matching is case-sensitive, matching the existing database constraint.** `INV-1` and `inv-1` are different numbers. Duplicate numbers anywhere in the CSV are all flagged for correction; numbers already in the active company are skipped, never updated. Missing numbers must be corrected in the CSV; the normal Create Invoice form still offers automatic numbering.

## Client identity and concurrency

An automatic reuse requires one active client with the matching normalised name **and** email, with no email ambiguity. Names alone never cause automatic reuse. Conflicting emails, archived clients, multiple matches, the same email with different CSV names, or repeated new names without email require review. Existing exact name/email identities can distinguish clients sharing the same name. Unknown conflicting identities need an explicit choice. Choosing an existing client or a separate new client is a deliberate assignment; it does not update that client’s details.

For a new group, the first ready invoice atomically creates its client using the existing `create_invoice_with_client` RPC. Later invoices reference that saved client, including across batches. A failed leader is reported; dependent rows do not silently create another client. If a matching client appears after preview, affected rows require a fresh review rather than an uncertain merge.

New CSV clients use the existing company-unique `external_reference` field for an internal `csv-import:` marker. Automatic identities use a SHA-256 marker; explicitly separate groups use their stable request UUID. The unique constraint prevents concurrent automatic imports from creating duplicate clients for that identity, even if both previewed before either saved. Normal client cards/selectors hide these internal markers. Existing client references are untouched. External integrations should preserve these markers; changing them can require reviewing an unfinished group again. This is bookkeeping within the existing schema, not a new table or migration.

## Retry and partial success

The preview freezes a request UUID and client recipe for every ready row. Rows are sent sequentially in batches of at most **10** and **160,000 UTF-8 JSON bytes**, so long multibyte descriptions are split into smaller batches. The server validates each batch before attempting it, authenticates every request, rechecks the active company/client records, and uses the existing RPC and database unique constraints for writes.

Each row’s client/invoice save is atomic. **The whole CSV is not one transaction.** Completed rows stay saved when another row fails or the connection drops. Results say which rows imported, were already imported by the same request, were duplicate/skipped, need review, or need a safe retry. A response lost after commit is handled by replaying the unchanged request: the RPC returns the existing invoice and does not repeat client creation or change paid timestamps. The first row retains its original new-client recipe on retry, rather than switching to an incompatible request fingerprint after its client appears.

Keep the page open during import. Leaving stops unsent batches; an in-flight batch may still finish. **Retry safely** reuses the same plan. If details/client identities changed, or another import won a conflict, start a new preview and resolve the reported rows. Re-uploading the same file also checks all existing numbers again, so previously saved invoices are skipped. Fix only the original CSV’s failed rows when possible. No automatic overwriting, background queue or CSV file storage is introduced.

## Security and audit of the preliminary action

All writes use authenticated, request-scoped Supabase SSR clients and existing RLS. The active company is derived from verified membership, never authorised by a CSV field. The submitted preview company is only compared with the current company to catch a changed workspace; it grants no access. Existing clients and leader invoices are rechecked inside that company, including when a user belongs to more than one company. Anonymous writes redirect to sign-in. Membership revocation and database constraints remain effective during import.

The preliminary `import-actions.ts` was replaced. It incorrectly assumed the invoice RPC returned `client_id`, used unpaged lookups that could truncate records, relied on name-only matching in some cases, and rebuilt new-client requests in a way that made retry fingerprints change. Lookups now page explicitly, client IDs come from the saved invoice, grouping requires a clear or reviewed identity, and retries retain the original recipe. Database failures expose controlled messages, not raw query responses. No customer CSV content is logged.

Downloadable reports quote fields and prefix spreadsheet formula triggers, including whitespace/invisible-prefix variants. React renders file/header/customer values as text; uploaded content is not evaluated. Files and plans remain in the current browser/server request flow, not local storage or a permanent upload bucket. Both preview and save validate bounds and data on the server. Exact-number uniqueness and durable request fingerprints in the existing RPC are the final duplicate protection; browser checks alone are not trusted.

## Database and rollout

**No new migration is required.** The owner reports the PR #10 migration and earlier migrations are already manually applied in the hosted project. This task does not alter them, change policies, connect to the hosted database, run `db push`, run a database reset, delete existing data or reconcile cloud history. Do not reapply those files. Reconcile the existing manual history before any future automated migration deployment.

No environment variable, Auth URL, SMTP or service-role key is added. Deploy the reviewed frontend against the already-installed RPC after normal CI/review. The current implementation still reads company records in explicitly paged lookups for matching and duplicate checks; very large workspaces will need server-side lookup/search optimisation. Excel workbooks, semicolon/tab-separated files, historical paid dates and partial-payment imports are intentionally unsupported.

## Verification

Use only the documented unlinked disposable local Supabase environment. No reset command is needed. A fresh test stack initialises the existing migrations locally; no migration is run against a hosted project.

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e -- --workers=2
npx supabase test db --local
```

The managed environment uses installed Chromium through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`. Tests cover parsing/mapping/validation, duplicate handling, client ambiguity, multi-invoice grouping across batches, replay/lost-response recovery, races/partial success, forged company/client selectors, unauthenticated denial, formula-safe downloads, persistence, paid status/follow-up exclusion and axe checks at desktop/390px/320px. Existing Auth, invoice-management and SQL/RLS tests remain enabled. TypeScript permits explicit `.ts` imports for the shared parser’s native Node unit tests; production still uses the Next.js bundler.

## Executed validation (PR #11)

ESLint, TypeScript type checking and the production build passed. **43 unit tests**, the full **144-test browser/E2E suite** (including 21 new import runs across 1440px, 390px and 320px), and all **141 existing pgTAP RLS/transaction assertions** passed with zero failures or skips. After the final mobile/keyboard guidance and collapsed automatic-mapping refinement, all **21 import browser/accessibility cases** were rerun and passed again. Desktop/mobile previews were captured and visually reviewed with disposable sample records.

The import tests verify no invoice/client writes before confirmation, multi-batch same-client reuse, valid/invalid/duplicate previews, manual identity decisions, same-request replay, a response deliberately lost after commit, partial-success races, forged and anonymous requests, paid timestamp preservation and collection exclusion, UTF-8/size/format limits, and formula-safe downloadable reports. CSV unit tests also cover quoted/multiline parsing, ambiguous/duplicate headers, currency precision, date validity, Unicode-sized batch bounds and client grouping. Tests use ordinary authenticated users against disposable local Auth/PostgREST/Mailpit. Hosted Supabase and production data were not test targets. No reset or cloud migration command was executed. Hosted CI remains unverified until the branch runs there.
