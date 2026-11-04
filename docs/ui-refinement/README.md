# UI refinement review

The light canvas, dark green branding, serif page headings, sidebar, dashboard panels and responsive layout are preserved. The refinement increases supporting text from 12px to 13px, gives financial figures stronger weight and tabular numerals, tightens header/card/table spacing, and adds clearer dividers and restrained surface shadows. Mobile status badges remain 12px to keep amount and status columns readable at narrow widths; form inputs retain 16px text and controls retain their minimum 44px targets.

Buttons, inputs, search, links and expandable account details have explicit hover or keyboard focus states. Secondary text is darker; existing status colour pairs remain intact. Each workspace page now explains its purpose, and all pages have distinct metadata descriptions. Authentication handlers, membership checks, mock invoice data, database files and security policies are unchanged.

## Before and after

Full-page Chromium screenshots use a 1440 × 1000 desktop viewport and a 390 × 844 mobile viewport. Baseline: main at `4a2fb3e`. All captures use fictional invoice data and disposable local test accounts; randomly generated `example.invalid` account labels vary between runs. No credentials or sessions are included.

| Page       | Desktop before                         | Desktop after                        | Mobile before                         | Mobile after                        |
| ---------- | -------------------------------------- | ------------------------------------ | ------------------------------------- | ----------------------------------- |
| Dashboard  | [Before](before/dashboard-desktop.png) | [After](after/dashboard-desktop.png) | [Before](before/dashboard-mobile.png) | [After](after/dashboard-mobile.png) |
| Invoices   | [Before](before/invoices-desktop.png)  | [After](after/invoices-desktop.png)  | [Before](before/invoices-mobile.png)  | [After](after/invoices-mobile.png)  |
| Follow-ups | [Before](before/followups-desktop.png) | [After](after/followups-desktop.png) | [Before](before/followups-mobile.png) | [After](after/followups-mobile.png) |
| Clients    | [Before](before/clients-desktop.png)   | [After](after/clients-desktop.png)   | [Before](before/clients-mobile.png)   | [After](after/clients-mobile.png)   |
| Settings   | [Before](before/settings-desktop.png)  | [After](after/settings-desktop.png)  | [Before](before/settings-mobile.png)  | [After](after/settings-mobile.png)  |

## Verification

Use the documented disposable local Auth setup in [authentication.md](../authentication.md). Local settings must be loaded through `scripts/with-local-auth-env.mjs`; browser tests refuse hosted Supabase URLs.

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e -- --workers=2
```

This environment uses installed Chromium through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`. Checks cover the real local Auth flow and all existing workspace/accessibility assertions at 1440px, 390px and 320px. Axe checks include WCAG A/AA (2.0–2.2), including text contrast; keyboard checks cover skip navigation and dialog focus trapping/restoration. Automated checks complement visual review and do not establish complete WCAG conformance by themselves.

Final results: lint, typecheck and production build passed. All **18 unit tests** and **69 unchanged browser tests** passed, with **zero failures or skips**. A separate temporary capture run passed 15 screenshot checks across the three viewports; the 20 review images above retain desktop and 390px mobile comparisons. The temporary capture test was removed. No remote Supabase project was contacted or modified.
