# Priority notification bell — MVP

## What users see

A small bell in the authenticated workspace header shows a count of **currently actionable invoices** and, when opened, **at most five prioritized invoice alerts**. Each entry shows the client, invoice number, due/overdue age, remaining amount and currency, and links to the existing invoice edit/details screen.

One alert per invoice. The count reflects all actionable invoices, not just the five visible. An empty company sees "All caught up". The bell opens by mouse or keyboard, closes by Escape/outside click/Close, and the native invoice link works without client-generated URLs.

The bell **does not** send push notifications, emails, payment demands, or background jobs; it does not persist dismissed/read state or create notification rows. It is derived on each server request from the already authenticated **company-scoped invoices and clients** loaded under existing Supabase RLS and filtered again by company ID. No service-role client, new grant, SQL migration, or remote change is necessary.

## Priority and safeguards

- **Follow-up needed:** a `sent` invoice overdue **seven days or more**, which is a *suggestion based on age*, **not** a claim that no reminder has been sent. This MVP does not read follow-up history and must not imply an unsent contact.
- **Overdue:** a `sent` invoice overdue **one to six days**.
- **Due soon:** a `sent` invoice due today or within the next **seven UTC calendar days**.
- A `sent` invoice with no remaining balance is excluded, as are fully paid, void, draft and later-due invoices.
- Partial payments display **remaining** minor-unit balance (`total_amount_minor - paid_amount_minor`), not the original total. If an invoice becomes `paid`, its alert disappears on refreshed server data.
- Sort first by follow-up/overdue/due-soon, then by days overdue / days until due, then by larger remaining amounts **only if the currency is the same** (no invented FX rates), then deterministic ID tie-breakers. Never display duplicate badges for the same invoice.
- Dates use the server's `todayUTC()` and existing `due_on` calendar date; a session is not a real-time background alert stream. Reload/navigate/refresh to reflect externally changed financial records.
- The panel shows up to five alerts and provides a link to all invoices. No new public routes are exposed.

## Verification

- `tests/unit/priority-alerts.test.mjs` covers edge dates, categories, top five, priority ordering, same-currency value ties, partial/fully paid/void/draft exclusions, no source mutation, and extra company filtering.
- `tests/e2e/priority-bell.spec.ts` exercises the real local RLS-backed browser flow (seeded overdue/due-soon invoices, popover, keyboard Escape/focus, invoice link, partial remainder, settled invoice disappearing on reload, empty state, tenant isolation, desktop and 390px/320px responsive accessibility).
- Existing Auth, CSV import, financial/currency, mark-as-paid and manual follow-up regressions must continue passing in GitHub CI.

## Integration with earlier PRs

This PR branches from `main`, independent of PR #14's unapproved production SQL migration and PRs #15/#16. It touches `src/app/(workspace)/layout.tsx` and `src/app/globals.css`, so style/header conflicts must be reviewed against later merges. Do **not** merge the test-only PR #17 to bring in other features; PR #14 still has its own production authorization gate.

MVP future enhancement (separate task): after PR #14 is safely deployed, optionally use a verified per-invoice manual reminder timestamp to suppress or distinguish recently contacted customers. Do not describe the current age-only suggestion as proof no email was sent.
