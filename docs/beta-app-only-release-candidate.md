# Safe beta app-only release candidate

**Release candidate branch:** `release/beta-app-only-pr15-pr16-pr19`

This is a **review-only** combination of three independently green application changes based on `feat/invoices-clients-pagination` (PR #16, original head `757077dcb36e4f642f400b12e8cb50230d017243`), plus:

- PR #15 `90081cd`: auth/password visibility controls, signup journey wording, accessibility regression, production Auth/SMTP checklist.
- PR #19 `f9a948f`: tenant-scoped, read-only priority bell (5 top overdue/due-soon/follow-up suggestions) with unit/E2E tests.
- PR #16: client search/sort/pagination and invoice list pagination/dashboard preview.

The shared `src/app/globals.css` stylesheet was **manually composed** to retain styles from all three without wholesale overwrites. The auth E2E test was added to the existing file.

## Explicitly excluded

- **PR #14 manual follow-up messages and** `supabase/migrations/20261105000100_manual_follow_up_messages.sql` **are NOT in this branch**. The old explanatory "follow-ups" page is not an implementation of the PR14 message workflow.
- Test-only stacked PR #17 and #20 are not release candidates and must not be merged into `main`.
- No migrations, schema changes, RLS/grant changes, service-role keys, external emails, payment processing, or hosted Supabase writes in this branch.

## Release gate

1. Full GitHub Actions CI must succeed on the **exact current head**, including local-only Supabase Auth/RLS, production build, 320px/390px/desktop browser and accessibility.
2. Confirm whether merges into `main` auto-deploy and whether the hosting environment points at the correct production project. The Vercel connector was unavailable when this branch was prepared; do not assume any preview/production site exists.
3. Get a deployment approval only after reviewing any auto-deploy hooks, environment variables and rollback/verification plan.
4. If the standalone app-only branch is promoted, ensure the displayed bell can correctly open a known invoice on the live test origin. Use synthetic operator-owned test data only. Email templates, callback URLs and real SMTP require separate verification.
5. Keep PR14 pending until a reviewed one-time SQL migration, preflight, restore/recovery acceptance and post-deploy RLS privilege verification succeed on the **correct** Supabase project. Only then integrate the manual message feature.
6. Before public outreach, provide an HTTPS URL, tested signup/recovery or a controlled beta contact method, privacy/support details and a truthful product demo.

Do not mark this release candidate production-ready just because CI passed. Merging into main or deploying might trigger an unverified production integration; **neither is authorized by this PR**.

Track launch prerequisites in issue #18 and outreach in issue #21.