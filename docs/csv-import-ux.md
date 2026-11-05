# PR #12 — CSV Import UX Polish

Branch: `feat/csv-import-ux-polish`, based on `dba08cb` (main with merged PR #11).

## Customer experience

The workflow is still one page: **Upload → Review → Import**. The customer can choose or drop a CSV, check only the choices needing attention, review counts and totals, then deliberately confirm. Uploading and previewing do not save records.

| Change | Why it helps |
| --- | --- |
| Retained “Import your invoices” and added a short spreadsheet-to-workspace benefit | Explains the purpose before asking for a file. |
| Prominent dashed upload area and a labelled Choose CSV file button | Makes the first action obvious and works with a keyboard without a cramped native filename display on mobile. |
| Format/limits next to upload, visible sample link and example-row reminder | Helps people prepare a valid file and avoid importing the sample accidentally. |
| Optional Excel/Google Sheets export help and file-content help | Answers common questions without popups or a mandatory tutorial. |
| Three-stage progress indicator with current/completed states and status announcement | Explains where the user is without adding pages or extra required steps. |
| Compact selected-file summary with keyboard-accessible replacement | Removes repeated upload instructions after choosing a file. Cancelling the picker keeps the current preview. |
| Only initially unresolved required columns exposed; clear matches collapsed | Reduces the number of decisions. Inline hints identify missing/reused columns, with accessible descriptions. Corrections stay visible while being made and are retained after review. |
| Similar-client explanation, unresolved client choices expanded, and Update preview beside changed choices | Explains why a decision is needed and makes the next action easy to find. No uncertain client is silently merged. |
| Ready/attention/duplicate counts first, separate currency total chips and an explicit skipped-row summary | Makes the import’s scope visible before confirmation. |
| “Nothing will be saved until you confirm”, deliberate checkbox and Import N invoice(s) button | Reassures customers and preserves the existing explicit save gate. |
| Review replaced by focused results, friendly summary and prominent View invoices | Makes the outcome and next action immediately visible. The link is shown after saving finishes. |
| Focused headings/errors, live stage/progress messages and visible keyboard focus on expandable help | Makes transitions understandable for keyboard and screen-reader users. |

The light canvas, dark green brand, existing typography, cards, invoice table, download reports and safe-retry interaction are retained. No dependency was added. Currency totals, grouping, duplicate detection, lifecycle handling, paid timestamps, request recipes, batching, RPCs, authentication, membership checks and RLS are unchanged. Some client wording is translated for display only; validation and downloadable reports retain their existing results.

## Test coverage

`tests/ui` is an **isolated component browser harness**, not a replacement backend. It renders the actual CsvImporter, parser and application CSS using the installed TypeScript/Next webpack/PostCSS tooling. Only server actions and Next navigation are replaced by explicit UI fixtures. The fixture binds to loopback, reads no credentials, opens no Supabase connection and adds no production app route or authentication bypass. Tests restrict browser requests to that fixture’s origin. The isolated suite is added to CI alongside the existing full Supabase suite, with synthetic upload/preview/result screenshots retained as artifacts.

Seven scenarios run at 1440px, 390px and 320px: first-time guidance/template/export help; keyboard upload/confirmation and stage changes; ambiguous/reused columns and retained manual corrections; uncertain clients and preview invalidation; invalid files/skipped rows; interruption messages and unchanged retry payloads; drag/drop and keyboard file replacement. Axe scans cover WCAG A/AA, 2.1/2.2 and best-practice rules; tests also assert no page overflow, focus transitions, no fixture write calls before confirmation, duplicate-submission gating and separate currency totals. These checks demonstrate UI behaviour, not database persistence or authorization.

The real `tests/e2e/csv-import.spec.ts` retains every persistence, authorization, validation, grouping, duplicate, paid-timestamp, lost-response and accessibility assertion. Its heading expectation follows the new wording, and assertions now cover the three stages and View invoices link. No existing test was removed, disabled or weakened.

## Executed results for this PR

- ESLint: passed.
- TypeScript: passed.
- Production build using the existing public loopback settings: passed.
- Existing unit tests: **43 passed, 0 failed, 0 skipped**.
- Isolated component browser/accessibility tests: **21 passed, 0 failed** at desktop/390px/320px. Synthetic screenshots were captured and visually reviewed.
- Real CSV/Supabase E2E: attempted on desktop with fail-fast. **1 failed in account setup, 6 did not run**, because local Supabase Auth is absent (`Local signup failed (auth error)`). The safe preflight separately returned `STACK_NOT_RUNNING`; Docker has no initialized local Supabase containers or database volume.
- Full real browser suite: all **144 tests collected** successfully, but not executed because the same unavailable local services are required. Collection is not a passing test run.
- SQL/RLS tests were not run in this UX task. Database, RLS, and server-action files are unchanged.

The real browser suite must pass in CI or against an already initialized disposable local stack before merging. Earlier PR #11 passes are historical evidence only and are not claimed as PR #12 results. Hosted CI, live email and hosted Supabase were not tested.

## Reproduction and restrictions

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
# Uses Playwright's installed Chromium. In the managed environment, optionally set
# PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
npx playwright test --config playwright.csv-ux.config.ts
```

When an **already initialized, unlinked disposable** stack is available, export its public settings with `node scripts/local-auth-env.mjs`, then run:

```sh
node scripts/with-local-auth-env.mjs npm run test:e2e -- tests/e2e/csv-import.spec.ts
node scripts/with-local-auth-env.mjs npm run test:e2e
```

This task ran **no database migrations, resets or local database initialization**. Do not start a fresh stack to work around the restriction: startup would apply migrations. No hosted project was connected to or modified. No schema, Auth/SMTP, environment-variable or manual production configuration change is needed. Existing manually applied cloud migration history remains unreconciled; do not reapply it.

The existing CSV-only, 200-row/256 KB limits, exact case-sensitive invoice numbers, per-row atomicity/whole-file partial success, import-time Paid dates and paged company lookup limitations still apply. See [the CSV import guide](csv-import.md). Merge is not automatic; real backend browser validation remains outstanding.
