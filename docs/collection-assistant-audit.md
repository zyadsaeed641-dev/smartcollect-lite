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
