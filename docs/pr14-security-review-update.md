# PR #14 — Security and retry blockers

Both blockers are addressed on the existing `feat/smart-follow-up-messages` branch. No new branch/PR was created. No hosted Supabase connection, production SQL, reset, migration-history change or merge was performed.

## Direct-insert bypass

The original invoker RPC shared the caller's INSERT grants. A valid direct INSERT could supply `subject`/`request_id` without ever executing the confirmation/version checks. Revoking those grants alone would also break an invoker RPC; a caller-controlled flag would not be a secure boundary.

The amended proposed migration revokes those column grants and permits confirmed writes only through an RPC owned by a dedicated, non-login, non-BYPASSRLS writer. It has narrow column privileges, owns no application table and is subject to five active-company RLS policies. The function pins row security and an empty search path. API roles cannot assume its role. The insert trigger independently rejects typed and legacy-shaped `sent` inserts from other roles, even under accidentally broadened INSERT grants. Existing history and legitimate legacy notes/failed logs are preserved. There are no invoice/payment updates or history rewrites.

SQL tests prove actor/server-time/version validation, cross-company and dual-membership denial, revoked/anonymous denial, immutable history, direct-insert denial and actual restrictive-RLS enforcement on the RPC. Authenticated PostgREST tests exercise typed, null/default legacy, malformed and foreign insert attempts, plus successful legitimate legacy logging.

## Uncertain retry outcomes

A database lookup error used to return `definitive: true`, causing the composer to discard its original UUID. Lookup failures are now distinct from successful empty/unauthorized lookups, and neither authorizes discarding a submitted operation. Validation/conflict/permission errors likewise preserve uncertain requests.

Only SQLSTATE `SC001`, raised after the request lock and a successful unused-key check, permits refreshing/editing a stale draft. Even then, the operation UUID stays the same. All uncertain retries reuse the exact invoice/version/subject/body/channel/confirmation payload. Committed retries return the original row before invoice eligibility/version rejection, including after payment.

Submitted operations are also retained in tab session storage, scoped to the authenticated user/company. **Check pending reminder** restores the same request after navigation/reload. Unsaved drafts remain in memory. Storage failure prevents a write; success clears recovery data. No credentials are stored or trusted for authorization. Only **Prepare another reminder**, after acknowledged success, starts a new operation.

The regression commits a real authenticated write, aborts its response, pays the invoice, temporarily fails the actual PostgREST lookup with `57014` (and separately a successful empty lookup), verifies unchanged frozen fields/UUID, removes the fault, reloads and retries. It asserts exactly one unchanged history row and unchanged invoice/payment fields. The fault injector is confined to unlinked disposable local Supabase, uses a restrictive invoice/user-scoped policy, and cleans up in `finally`. It adds no application backdoor or weaker production policy.

## Executed validation

Final checks completed successfully. Browser and SQL suites ran only against disposable local services:

| Check | Result |
| --- | --- |
| ESLint | Passed, no warnings |
| TypeScript | Passed |
| Production build | Passed with public local Supabase settings |
| Unit tests | 67 passed, zero failures/skips |
| SQL/RLS, resumed disposable database | 212 assertions passed |
| SQL/RLS, brand-new database initialized from all four migration files | 212 assertions passed |
| Full authenticated browser/E2E and accessibility | 192 passed, zero failures/skips, at 1440px / 390px / 320px |
| Isolated CSV UX/accessibility | 21 passed |
| Isolated dashboard UX/accessibility | 30 passed |

The new browser cases run at 1440px, 390px and 320px with keyboard/modal, viewport and axe WCAG checks. No existing tests are disabled or security assertions removed. The regression waits for response headers and the distinct completed error UI, then checks the full frozen payload, UUID, row count and payment fields; it does not depend on Next's Flight stream reaching EOF. The Auth accessibility helper explicitly asserts completed form state and the branded document title before running the unchanged axe rules, so streamed metadata is included in the scan. Reloaded stale-draft coverage also proves edits survive tone selection until the owner explicitly chooses to replace them. The fault policy does not mutate a sequence or table inside a read-only PostgREST GET.

## Deployment and remaining limits

See the [updated manual deployment plan](manual-follow-up-deployment.md). Review and apply only the amended new proposal after verifying it is unapplied and confirming the trusted migration role can create/transfer the narrow writer role. Never run `db push` against unreconciled history or replay earlier cloud SQL. If the old proposal already exists, stop and review a targeted repair instead of rerunning the amended file; old records cannot retrospectively prove whether the original RPC or direct INSERT created them. No SMTP, Auth URL, secret or application environment changes are required.

Recovery covers the current tab across navigation/reload, not tab closure or deliberate storage clearing. After those, review recorded activity before intentionally starting another reminder. Manual sent confirmation remains an attestation, not external delivery verification. No hosted CI or external email delivery was tested; Auth emails in browser tests use local Mailpit.

GitHub REST/GraphQL conversation reads are blocked by this environment's network policy (`api.github.com` returned `Forbidden`). The user-supplied review findings were implemented. This document is also the prepared review explanation if posting a PR conversation comment remains blocked. Existing PR: https://github.com/zyadsaeed641-dev/smartcollect-lite/pull/14.

## Additional non-superuser rehearsal

The [new isolated migration rehearsal](migration-rehearsal.md) adds reproducible CI/local execution under a real non-superuser login, without changing any migration or application code. It also corrects the earlier administrative-membership description: the executor’s temporary SET/INHERIT grant is removed, while PostgreSQL 17 retains an automatic creator ADMIN-only edge. The tests explicitly prove that trusted administrative capability and preserve all API/writer denial assertions. Hosted privilege equivalence remains unverified.
