# PR #14 — Smart, Effortless Follow-up Messages

Branch: `feat/smart-follow-up-messages`, from main `a0abd66` including merged PR #13.

**Hosted rollout requires the new SQL first.** The application is implemented against the existing authenticated workspace, not mock invoice data. The proposed history extension was tested only in disposable local Supabase. See the separate [manual SQL deployment plan](manual-follow-up-deployment.md); do not replay older cloud migrations or assume migration tracking is synchronized.

## Customer workflow

1. Open **Follow-ups**. Overdue sent invoices appear oldest first, with the client, invoice number, remaining balance/currency, due date, days overdue and the last recorded reminder/activity. **Upcoming** is an optional view for due-today/future invoices, not a sending schedule. Paid, void, draft and zero-remaining invoices are excluded.
2. Choose **Prepare reminder**. The focused dialog loads the current invoice/client and recorded activity. Friendly is the default; Professional and Firm but polite offer deterministic English templates. Each uses the unpaid remainder, actual due date, invoice reference and company signature. A due-today message differs from an advance reminder. No payment link, bank detail, attachment, payment promise or delivery claim is invented.
3. Edit the subject/message as needed. Changing tone keeps existing edits and offers an explicit **Use … template** action to replace them. Templates mention earlier contact only for this invoice’s confirmed typed sent records; they do not infer contact from copied drafts, failed attempts or legacy log entries. The agency wording says “our reminder” so a teammate’s confirmed reminder is not attributed to the current person.
4. **Copy message**, optionally **Copy subject**, then send externally. Clipboard errors select the text and give keyboard/device-copy instructions. A valid billing email enables a safely encoded **Open email draft** link. This opens the owner’s own email application; it does not send or create activity. Unusually long links are replaced by copy guidance.
5. If you change the draft in your email app, mirror those edits here before confirming. After sending externally, choose Email or Another manual channel, tick **I confirm I sent this exact subject and message myself**, then **Mark as sent**. Recording is separate from every copy/draft action. The timestamp is when the server recorded the confirmation, not a verified email-transmission/delivery time. Exact edited text and actor identity are preserved. Recorded history is append-only; review before confirming. Success replaces the editing controls with confirmation/history and a prominent Done action.
6. Expand **Follow-up activity** to review earlier messages, including after an invoice is paid. Message bodies load only for the chosen invoice, in 20-entry keyset pages with Load older activity. Dates/times are shown in UK time. Individual messages expand only when needed.

Repeated reminders are not aggressively blocked. A reminder within three days shows a gentle caution; **Prepare another reminder** remains available after a successful record for a still-unpaid invoice. The app never claims a client received, opened or replied to a message.

## Integrity and error recovery

- Every loader/action resolves the authenticated workspace and filters the invoice/client/history by the active company. Database RLS remains enabled. The RPC also derives the same earliest membership; a dual member cannot use another company’s invoice from the current workspace.
- Confirmed messages can be created only through the RPC, owned by a dedicated non-login, non-BYPASSRLS role with narrow grants and active-company RLS. Direct typed INSERT and legacy-shaped `sent` INSERT are denied, even if metadata grants are accidentally broadened. Legacy notes and failed attempts remain supported; existing history is unchanged. See the deployment plan for the privilege boundary and ownership checks.
- The server validates IDs, version, explicit confirmation, channel, allowed fields, 1–200-character subject and 1–10,000-character body. It rejects header/control injection and malformed Unicode. Submitted company/actor/audit fields are rejected, not used for authorization. Exact valid spaces, Unicode and line breaks are not trimmed from the stored message.
- The RPC locks/rechecks the invoice and its version before a new record, so a concurrent invoice edit/payment cannot quietly accept an outdated confirmation. It never changes the invoice, payment amount or paid timestamp. A stale refusal keeps the edited message, disables recording/copying until fresh invoice/history review, and requires confirmation again.
- A company/request UUID is unique. Same-request retries compare the exact invoice, actor, subject, body and channel and return the existing record. Different details cannot silently reuse it. A retry after payment still recovers the previously committed event; no new event is allowed for a paid invoice.
- A synchronous UI guard prevents rapid duplicate submissions. When a response is uncertain, the request and its exact fields are frozen; **Retry record safely** is placed beside the error and reuses the original UUID. Closing/reopening or switching invoices on this page retains the draft/request. Lookup errors, successful-but-empty reads, permission denials and conflicting requests retain the frozen payload. Only the database’s locked proof that a key is unused permits draft review, still using the same UUID.
- Unsaved drafts stay in memory. Submitted operations are retained in this tab’s session storage, scoped to the Auth user and active company, until success is acknowledged. A **Check pending reminder** action restores the exact UUID/payload across navigation/reload, including for a paid invoice. Storage failures prevent submission. No credentials are stored, and the server never trusts recovery data for authorization. Closing the tab or clearing storage removes this recovery data; review recorded activity before intentionally starting another reminder. Intentional later reminders remain possible, so identical messages are not globally blocked by content.
- A history-query/schema failure is announced as unavailable, not treated as confirmed empty history. The owner may prepare/copy a message with a caution to check prior contact, but recording remains disabled until history loads. No credentials or raw database errors are displayed or logged.
- All messages render as plain React text. There is no HTML interpretation, AI API, mail provider, WhatsApp integration, cron, queue, schedule, notification infrastructure or new dependency.

## Changed areas

| Area | Change |
| --- | --- |
| `src/lib/follow-ups.ts` | Remaining-balance queues, date/age labels, three templates, validation and safe bounded mailto encoding. |
| `src/components/follow-ups-panel.tsx` | Actionable queue, accessible cached-draft composers, explicit sent confirmation, copy fallback and paged activity review. |
| `src/components/workspace-section.tsx` | Existing protected Follow-ups route now renders the real workflow; other workspace sections retain their data/UI. |
| `src/lib/workspace/follow-up-queries.ts` | Paged, company-scoped metadata for the queue; bodies are not loaded in bulk. |
| `src/lib/workspace/follow-up-actions.ts` | Authenticated per-invoice context/history paging and validated idempotent recording. |
| Dashboard and theme | Replaced the misleading scheduled-follow-up placeholder with a compact manual-reminder link; existing Review follow-ups link retained. Scoped light/green responsive styles. |
| Database types/new SQL | Types for existing history plus new nullable subject/request metadata, request/paging indexes, typed guard and recording RPC. No existing migration rewritten. |
| Tests and CI | Template/validation, failure classification and tab-recovery unit tests; authenticated workflows and fault-injected retries at three widths; SQL/RLS and direct-insert regressions. Existing suites remain enabled. |

## Original implementation validation (before the blocker fixes)

Run only against disposable local/staging services. The real browser configuration refuses hosted targets; no production bypass is introduced.

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e -- tests/e2e/follow-ups.spec.ts --workers=2
node scripts/with-local-auth-env.mjs npm run test:e2e -- --workers=2
npx supabase test db --local
```

The environment used an unlinked, freshly created disposable local PostgreSQL 17/Auth/Mailpit stack with the documented setup. Existing migrations were initialized locally, the new proposal was applied there, and the final history paging index was added there during iteration. No existing database was reset and no historical migration was replayed on a hosted project. The managed Docker loopback health-probe shim retained all health checks. Public local settings were exported privately; credentials were not printed or committed. Chromium is the installed `/usr/bin/chromium`.

Executed checks:

- ESLint, TypeScript and production build passed with no lint warnings.
- **63 unit tests passed**, including 12 follow-up template/validation cases; no failures/skips.
- **191 pgTAP SQL/RLS assertions passed** (141 existing plus 50 new); no failures/skips.
- **180 real authenticated browser/E2E tests passed** across 1440px, 390px and 320px, covering all existing app areas and the 27 new follow-up runs.
- After final dialog centring/completion wording and legacy-activity guidance, **all 27 follow-up runs passed again**, with additional assertions for post-save focus and native modal state. The initial paid-history heading-order failure was corrected; no accessibility test was weakened.
- Final viewport screenshots and the additional pre-confirmation axe checks were verified by rerunning the edited/sent workflow at all three widths: **3 passed**.
- Existing isolated CSV **21** and dashboard **30** component browser/accessibility cases also passed.
- Screenshots of the real local workflow with synthetic accounts/records were captured and visually reviewed. Hosted CI remains unverified until the PR runs there.

The real follow-up tests cover no/multiple/status-mixed invoices; partial GBP/USD/JPY balances; upcoming reminders; unusual client names; edited tones; clipboard success/failure; no writes on copy/email draft; exact actor/timestamps/body; rapid clicks; concurrent direct RPC retries; lost response followed by payment and safe retry; real Mark as Paid/history retention; stale invoice recovery; legacy keyset paging; forged company/actor/timestamp/channel/IDs; anonymous denial; and native modal keyboard focus at all three widths.

Live external emails are not sent by tests: the mailto URI is checked and its test click prevented from launching an external application. Auth confirmation emails stay in local Mailpit. Sent-message records in E2E are explicit test attestations, not claims that real customer emails were delivered.

Remaining limits: unsaved draft edits are not persisted across pages; submitted operations now have tab recovery as described above. No realtime updates, manual attestation is not delivery verification, only supported email/manual channels for new messages, and the existing company-wide invoice/history metadata lookup can need optimization for very large workspaces. Refreshing/recording always rechecks current data. Hosted readiness requires the separately reviewed SQL deployment and verification; no SMTP/Auth/environment configuration is added for this feature.

## Security blocker fixes

The review found two real defects: authenticated metadata INSERT grants made the invoker recording RPC bypassable; and invoice lookup errors were incorrectly treated as proof that an operation did not commit. The amended proposal closes both the typed and legacy-shaped sent-insert paths. The UI/action retain unknown operations, with an authoritative unused-key response for stale drafts and tab-scoped recovery for submitted requests. No existing migration, financial calculation, invoice/payment field, tenant rule or messaging workflow was changed.

The new authenticated regressions commit the real first write and abort its response, pay the invoice, then temporarily deny the exact user's invoice lookup using a local restrictive policy. They exercise both a `57014` database timeout and a successful empty lookup, verify the frozen fields and unchanged UUID, resolve the fault, reload the page, retry, and compare the single unchanged history row and all invoice/payment fields. A direct PostgREST test tries typed, null/default legacy, malformed and foreign inserts, and verifies legitimate legacy notes/failed attempts still persist. A storage-failure test proves no server write is attempted without recovery data.

Final blocker-fix check results are recorded in [PR #14 security review update](pr14-security-review-update.md). Earlier figures above describe the original implementation, not a claim that those checks were rerun for the fix.
