# Authentication, confirmation and password recovery

The application uses request-scoped Supabase SSR clients, the existing publishable key, and verified Auth identities. No database migration, membership policy or hosted project configuration is changed by this branch. Clients, invoices, follow-up history and company ownership remain attached to the same Auth user UUID after a password reset.

## Confirmation issue and investigation

The former flow treated every verification failure as an expired/used link. Supabase’s default `ConfirmationURL` first verifies the email on the Auth server, then redirects a PKCE code to the application. If the email opens in a different browser/device, or its original verifier cookie is unavailable/overwritten, the app cannot exchange that code for a session. The account is nevertheless confirmed and can sign in with its password. This reproduces the reported “confirmation error, then successful sign-in” sequence against local Auth.

The actual hosted email template, Auth URL settings and production incident were not inspected or modified. This is a reproduced failure mechanism, not a claim that the hosted configuration was independently verified. A template that ignores the requested redirect URL can also send the browser to the wrong route.

The new flow supports both token-hash and default PKCE confirmation. Successful verification establishes the SSR session and sends a user with company membership directly to the dashboard; a user without membership goes to onboarding. Both destinations show confirmation success. Login/signup visits by signed-in users choose the same destination without an onboarding bounce. All destinations are fixed application paths, and the email callback origin comes from validated `SITE_URL`, never a Host header or submitted redirect.

## Required manual Supabase configuration

1. Keep Email/password sign-up and **email confirmation enabled**. Keep the existing RLS, grants and onboarding RPCs. Do not reapply migrations: the two existing cloud migrations were already executed manually and require migration-history reconciliation before future automated deployments.
2. Set the application variables from `.env.example`: project URL, `sb_publishable_...` key and canonical `SITE_URL`. Never use a service-role/secret key. Development uses `http://localhost:3001` with `npm run dev`; use the exact HTTPS production origin when deploying. Access the application through that same origin so cookies and PKCE verifiers stay on the right host.
3. In Auth → URL Configuration, set Site URL to the matching canonical origin. Allow these **exact** callback URLs for each approved environment:
   - `http://localhost:3001/auth/confirm`
   - `http://localhost:3001/auth/recovery`
   - `<YOUR_HTTPS_PRODUCTION_ORIGIN>/auth/confirm`
   - `<YOUR_HTTPS_PRODUCTION_ORIGIN>/auth/recovery`
4. In **Confirm signup**, copy [confirmation.html](../supabase/templates/confirmation.html). Its link is `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` (HTML encodes the ampersand). This supports another device/browser without a PKCE cookie. The app supplies the fixed `/auth/confirm` redirect. Do not replace `RedirectTo` with a submitted URL, or accidentally route these emails to the site root.
5. In **Reset password**, copy [recovery.html](../supabase/templates/recovery.html). Its link is `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`. The app supplies `/auth/recovery`. A confirmation token cannot be substituted for a recovery token.
6. Configure production SMTP, verified sender/domain and deliverability (SPF/DKIM/DMARC as appropriate), delivery quotas, rate limits, OTP expiry, and the existing 12–128-character password policy. Check spam/junk handling and test both templates with actual production-origin emails after deployment. No SMTP settings or live emails were tested here.
7. If access logs, analytics, error tracking or a reverse proxy collect callback requests, **redact query strings** on `/auth/confirm` and `/auth/recovery`, and never record request bodies/cookies for Auth actions. No client analytics is added by this branch. Authentication traces and Auth screenshots are disabled in the recovery test suite; CI only uploads existing dashboard/invoice screenshots.

Default Supabase email bodies using `ConfirmationURL` are supported for PKCE sign-up/resend/recovery when completed in the browser that requested them. A missing verifier cannot safely be reconstructed. Default verification URLs may consume the OTP before returning to the app, including when visited by a mail scanner. Use the checked-in token-hash templates for the recommended cross-device flow. Never use implicit-flow fragment access tokens as SSR proof; legacy links of that form require a fresh email through this application.

## Customer flows

- **Sign up → email → confirm → company setup → dashboard.** Links first enter `/auth/confirm`, which stores bounded proof in a short-lived, HttpOnly cookie and redirects to the clean `/confirm-email` page. An explicit button verifies the proof and establishes the session. GET requests do not consume token-hash proofs, reducing mail-scanner failures. Invalid, expired and already-used links explain that the account may already be confirmed and offer Sign in and Resend confirmation email.
- **Resend confirmation.** Visible links are provided on signup, login and confirmation pages. The official `auth.resend({ type: 'signup', ... })` API sends the email. Unknown, already-confirmed, rate-limited and deliverable addresses receive the same generic result. A one-minute HttpOnly UX cooldown survives reloads; duplicate pending submissions are disabled. Supabase’s rate limits remain authoritative: the app cookie is not an abuse-prevention boundary.
- **Forgot password → email → new password → existing dashboard.** Login links to `/forgot-password`, which calls `auth.resetPasswordForEmail`. `/auth/recovery` stores the bounded proof in a short-lived HttpOnly cookie and redirects to `/reset-password`. The password form requires two matching values of 12–128 characters. Validation runs before consuming the link. The save action then consumes the cookie, verifies a recovery token with Supabase (or exchanges a PKCE code and checks verified recovery AMR claims), and calls `auth.updateUser({ password })`. A normal signed-in session or a relabelled signup code cannot authorize this reset. Successful reset establishes the session and uses the existing membership to route to dashboard/onboarding with a success notice.

Proof cookies last at most 15 minutes in the browser; Supabase independently enforces token/code expiry and single use. Cookies are scoped to their clean page, HttpOnly, SameSite=Lax, and Secure on HTTPS. The cookie itself is untrusted and grants no permission until verified by Supabase. No recovery token/code is put into form fields, page props, local storage or error messages. Callback redirects remove proofs from subsequent URLs; responses are no-store/no-referrer, and callbacks are noindex. Incoming email URLs necessarily contain bearer proof, so infrastructure log redaction remains required.

Next.js Server Actions supply Origin checks, and all submitted company/user/redirect selectors are ignored. Password recovery changes only the verified Auth account. It does not create a new user, assign membership or update application records. Default PKCE recovery also requires a fresh valid code with authenticated recovery claims, not a caller-controlled `type` or SDK `redirectType` value. Existing tenant isolation and request-scoped data access remain unchanged.

## Testing and limits

Use the disposable unlinked local Auth setup in [the Phase 5 guide](authentication.md#local-authentication-tests). `configure-local-auth.mjs` now allows both local callbacks and uses a real 60-second per-address email cooldown. Test-only fixture timestamp changes simulate expired emails and make a resend eligible without sleeping; these target only a generated UUID in the fixed local container, never a hosted database. Browser tests use ordinary authenticated users for application/RLS access. Password recovery is exercised through actual local Auth and Mailpit messages, including default PKCE and cross-device token-hash callbacks. Template unit tests render the checked-in callback URL variables; hosted Go-template rendering and live SMTP delivery remain manual checks.

```sh
npm run lint
npm run typecheck
npm test
node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e -- --workers=2
npx supabase test db --local supabase/tests/database/tenant_isolation.test.sql
```

The managed environment uses installed Chromium via `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`. Browser coverage runs at 1440px, 390px and 320px, with axe WCAG A/AA and keyboard checks. No hosted project is a test target. Existing data-management and security tests continue to run.

A failure after Supabase has verified a single-use proof (for example, a password update network failure or a stricter hosted password policy) requires a new recovery email; the app does not reuse a consumed proof or fall back to an ordinary session. Request the newest email after multiple requests. Opening separate workflows in the same browser can overwrite the default PKCE verifier; the recommended token-hash templates avoid that dependency. Other session revocation/reauthentication behavior follows the configured Supabase policy. OAuth, MFA, invitations and team membership UI are not introduced.

## Validation results

Final local runs passed: **lint**, **typecheck**, **production build**, **30/30 unit tests**, **108/108 browser/E2E tests** across desktop, 390px and 320px, and **117/117 existing pgTAP RLS assertions** (`Files=1, Tests=117`, `Result: PASS`). There were no failures or skipped tests. The 108 browser cases include all 84 previous Auth/workspace/management cases plus 24 new confirmation/recovery cases. Axe scans found no violations in the tested states. Resend testing exercised a real local Supabase 429, and expiry tests used real local Auth verification after aging only disposable fixture timestamps.

Both default PKCE and token-hash recovery retained the existing Auth identity; the end-to-end retention case verified continued access to the same company, client, invoice and follow-up history, and to the persisted invoice in the UI. The old password failed and the new password worked after reset. The reported cross-browser confirmation failure was reproduced without changing hosted settings. Live SMTP delivery, the current hosted template/settings and hosted GitHub Actions results were not verified here. No production data or hosted Supabase configuration was changed, and no migration or RLS policy was modified.
