# Integration PR #14 + #15 + #16 + #19 — isolated verification only

This branch is based on **the already-tested PR #17 candidate** `352948b3b5e5ec89720c84c91be726093afc4652` and layers in **PR #19 priority bell** from commit `f9a948fac0ab6e35dc842b2ba4d3be6abb09e7ee`.

It is **not** a release branch. Do **not** merge or deploy it or its parent PR #17.

## Conflict choices

- Keep PR #14's tenant-scoped manual follow-up UI, tracking/RLS migration and regression tests unchanged.
- Keep PR #15's account confirmation/visibility flows and Auth styles.
- Keep PR #16's paginated/searchable client/invoice lists and dashboard preview.
- Add PR #19's read-only topbar bell, pure priority ranking, matching unit and browser tests, responsive styles.
- Preserve pre-existing styles in `src/app/globals.css` rather than overwriting with the PR #19/main version.
- `src/app/(workspace)/layout.tsx` brings the bell onto the server-verified workspace header without changing auth boundaries.

## Rehearsal and release requirements

The GitHub CI should verify unit tests, local Supabase with RLS/transactions, production build, and Playwright/axe on desktop, 390px and 320px. Any failure is a **blocker for integration** until understood.

A green run proves only compatibility in a local disposable environment. It **does not** prove PR #14's schema migration has been safely applied to hosted PostgreSQL, production SMTP works, live website origin is configured, or any production change is approved.

Actual release sequence: inspect hosting provider and automatic deploy triggers; independently review #15/#16/#19 code, merge only with appropriate gating; apply #14's pinned migration only after recovery/privilege review and explicit approval; run hosted verification before deploying follow-up code. Never merge either stacked test PR (#17/#20) to `main` to bypass these gates.

No customer data writes, external email sends, hosted SQL, migration-history manipulation or production deploys occurred in this verification branch.
