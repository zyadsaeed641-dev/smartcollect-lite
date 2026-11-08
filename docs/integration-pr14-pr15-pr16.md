# Integration verification — PR #14 + #15 + #16 (test-only)

This branch is an **ephemeral test candidate**, based on PR #14's pinned `fa000b1` commit. It layers PR #15 Auth UI polish and PR #16 client/invoice page usability. It is **not** a release branch and is **not** authorized to merge or deploy.

## Safe integration conflict choices

- Keep PR #14's **manual follow-up components, controlled RPC integration, session-storage retry handling, regression tests and migration SQL** unchanged.
- Include PR #15's **password visibility UX, signup journey copy, auth UI styles, launch gate documentation and keyboard/mobile E2E assertion**.
- Include PR #16's **invoice table paging/search/sort controls, eight-row dashboard invoice preview, searchable and paginated client directory, UI styles and 25-row browser regression**.
- Resolve overlapping `src/app/(workspace)/page.tsx`, `src/components/workspace-section.tsx`, `src/app/globals.css` and `tests/e2e/auth.spec.ts` by preserving both sets of features.
- Finance calculations, company-scoped RLS, payment recording, email messages and Supabase hosted configuration are unchanged by the integration.
- PR #16 pagination is **client-side**. `workspaceData()` still pulls all company invoices/clients to compute exact current totals and serve existing flows. This is not a backend scalability implementation.

## Verification and release gates

Run the complete GitHub Actions CI on this integration branch, including tests against a disposable local Supabase Auth stack and 320px/390px/desktop browser tests. An integration PASS demonstrates compatibility only in that isolated environment; it **does not** approve the hosted PR #14 SQL migration, validate SMTP deliverability, or authorize customer-data writes.

PR #14 requires a separately approved production preflight/backup and schema/permissions checks. PR #15 requires real production-origin email delivery/callback verification. Do not merge any of these branches into main or automatically deploy based on this temporary check.

No production migrations, secrets, API calls to customer tenants or live emails are part of this branch.
