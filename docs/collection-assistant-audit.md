# SmartCollect development audit — 2 December 2026

Baseline main a0abd66 (5 November). The cloud checkout matches GitHub main. PRs #14 (manual reminders), #15 (auth UX), #16 (pagination), #17 (integration verification), #19 (priority alerts), #20 (verification) and #22 (beta candidate) are open. #17 and #20 are test branches marked do not merge. #23 and #24 fixed email feedback on #22; #26 added trial SQL there. The beta candidate now contains schema and write-policy changes despite its earlier “app-only” description.

## Existing product and risks

The Next App Router workspace already supports verified sessions, company onboarding, exact minor-unit balances, inline clients, invoice editing and full settlement, CSV preview/retry and per-currency reporting. SQL policies and server-side membership checks protect reads; the creation RPC makes client/invoice writes atomic. The main query reads all rows in batches of 500: correct totals, increasing memory and rendering cost. #16 contains listing work worth testing separately. Main lacks a payment-event ledger; updating amount_paid alone would lose history. There is no public demo, billing integration or model adapter on main. Client names, notes and invoice identifiers must never become model instructions.

The existing CI runs lint, types, unit tests, build, database isolation and browser accessibility at three widths. On the original checkout these passed with local Auth/Mailpit (396 tests). Hosted configuration is outside this checkout. Issue #25 documents historical Auth 429s, expired tokens and Netlify visitor protection; production SMTP, DNS, templates, redirects and actual external delivery require owner verification. Issue #18 tracks integration/schema deployment; #9 overlaps shipped fast creation; #21 tracks launch outreach. A passing local mail test does not establish delivery to external inboxes.

## Delivery order and acceptance

1. Integrate the existing auth feedback fixes and launch checklist; preserve verification, generic recovery feedback and existing session tests.
2. Reuse #14's editable draft, manual confirmation, RLS and retry-safe recording. Layer multilingual generation and WhatsApp preparation onto the same workflow. Accept only scoped current invoices, deterministic exact facts, bounded provider usage and safe fallback. No production migrations or paid calls during development.
3. Evaluate #16 and #19 independently before adding dashboard priorities and a scoped read-only Copilot. Add partial payments only with an immutable payment ledger and transactional/idempotency tests. Public landing/demo must use isolated synthetic examples. Add tablet coverage and validate the commercial flow with consenting users.
4. Reconcile the hosted migration ledger against actual objects before approving any additive SQL. Rehearse and back up first. Monitor post-release Auth outcomes and explicit manual reminder confirmations.

November work, including open branches, predates the build period. December integration, provider controls and new reminder options belong to this iteration. No customer validation or production release is claimed. Recruit willing testers with synthetic records, ask them to prepare and review a reminder, and collect optional feedback without retaining client details or message text.

## December delivery

Auth now includes #15's password visibility and signup guidance, the #23 rate-limit handling and #24's generic recovery wording. See authentication-launch-gate.md and issue #25 for exact DNS, SMTP, callback paths, templates, consented inbox smoke tests and hosting configuration.

November branch fa000b1 supplies the manual editor, idempotent confirmation, tenant-scoped activity and migration rehearsal. The new generator uses the existing follow-up server action to authenticate and reload the active company's invoice and history. The application owns the currency, balance, due date, overdue age and most recent confirmed contact on the loaded history page. No name, invoice number, amount, description, payment instructions or prior correspondence enters a model prompt. The model composes an ordered paragraph plan within a reviewed multilingual vocabulary. Exact invoice facts and wording are rendered locally. The UI labels model-assisted and fallback results, permits editing/regeneration and hands off to WhatsApp or email only on user action. A handoff does not create a sent record.

### Provider activation

The optional server adapter accepts an HTTPS OpenAI-compatible chat-completions endpoint, key and model from the three REMINDER_AI_* variables in .env.example. Use the provider's documented full URL. The endpoint is controlled by the operator; redirects are rejected. One attempt per click, six-second timeout and 96 output tokens per call. Reservations in PostgreSQL cap attempts per UTC day at 10 per user, 40 per company and 200 across the installation. Outages fall back without spending more. Set a hard billing ceiling at the provider and approve its retention policy and rates before enabling the key. Remove the key to disable outbound generation immediately.

The published @ytlailabs/ilmu-openclaw-plugin documentation describes a compatible API, a key and a model catalogue. The direct ILMU site returned a proxy denial here. Hackathon access, pricing, model-specific compatibility, credit limits, data-use terms and real inference remain unverified. No paid service was activated. Source: https://github.com/frogasia/openclaw-plugin-ilmu

### Release and recovery

Deploy only after reviewing #14's manual-follow-up-deployment.md and verifying actual hosted schema, role privileges, backups and migration ledger. The new 20261202000100 migration creates a private allowance table and membership-checked RPC; its only state is generation counts. Apply ordered missing migrations only with explicit owner approval. If generation fails, disable the provider key and keep the additive schema and recorded history. Rolling back the app is preferable to deleting records. Do not enable the trial policy changes from #22 as part of this change.

P1 Copilot, explainable dashboard priorities, a payment-event ledger, public landing page and synthetic demo remain separate deliverables. The first release review should focus on Auth and reminders.

## Review record and verification

Draft review: https://github.com/zyadsaeed641-dev/smartcollect-lite/pull/27 targets #14's branch so reviewers can isolate this iteration. Main still needs separate review of #14 and its hosted migration. Audit d7ce322, Auth fixes 75036ef / 33b8af2 / 2a5e2d6, November reminder integration 266aded, AI workflow abd280e / abd76b4 and dependency security update f687aa1.

Application revision tested locally: abd76b4306a881f9feb609dd5c74d7b20c74aa87. npm ci, ESLint, TypeScript, production build and SQL syntax checks passed. npm audit --omit=dev reported no known advisories after updating Next.js from 16.4.4 to 16.4.6. No customer, hosted database or paid model was used.

| Local check | Result |
| --- | --- |
| Unit tests, including successful model-plan parsing and provider fault simulation | 73 passed |
| Local PostgreSQL pgTAP, including quota reservation, tenant isolation and recording | 220 passed |
| Authenticated production-server Playwright suite with real local Auth, PostgREST, Mailpit and Chromium | 201 passed |
| Isolated CSV import and currency dashboard UI suites | 21 and 30 passed |
| Separate #14 non-superuser migration rehearsal | 273 assertions, 6 harness canaries and cleanup passed on retry after first database-start timeout |

The browser suite covers 320, 390 and 1440 px layouts and the reminder handoff at 768 px. The Arabic fallback produced the correct remaining GBP balance, WhatsApp carried the edited body as an encoded draft, and generation left follow-up history empty. The provider success and fault tests use a simulated transport. The local quota migration was applied to the disposable application database and exercised by pgTAP; the separate non-superuser rehearsal covers the four November migrations.

Principal changes are under src/lib/reminders, src/lib/workspace/reminder-actions.ts, the invoice table and follow-ups panel, src/lib/auth, the signup form, database typings, the allowance migration, and unit/pgTAP/Playwright tests. Full changed-file inventory: https://github.com/zyadsaeed641-dev/smartcollect-lite/pull/27/files
