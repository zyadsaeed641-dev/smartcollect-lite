# PR #15 — Authentication and onboarding launch gate

This PR improves the existing authentication user experience without replacing the already implemented signup, email confirmation, resend confirmation, forgot password, reset password and company onboarding logic. It does not change SQL, RLS, roles, Auth configuration, production environment variables, DNS or SMTP.

## User experience included

- Email + password remain the only required signup fields. The UI now explicitly describes **create account → confirm email → set up company**.
- Password fields in signup and login (and both fields in password reset) can be revealed or hidden with keyboard-accessible controls; the password value is preserved.
- Existing generic email-request responses, cooldowns, recovery-proof checks, fixed callback origins and membership authorization are deliberately unchanged.
- A browser test verifies visibility toggles at 390px and 320px, keyboard activation, masking and no horizontal overflow.

## Required before inviting real customers (manual, no production secrets in GitHub)

1. **Production origin and hosting.** Configure `SITE_URL` to the canonical public HTTPS origin, `NEXT_PUBLIC_SUPABASE_URL` to the intended production project and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to its public publishable key. Rebuild/redeploy when changing build-time public variables. Never use or commit a service-role or `sb_secret` key. Confirm the running deployment actually uses the intended production Supabase project.
2. **Supabase Auth dashboard.** In Auth → URL Configuration, set Site URL to that origin. Explicitly allow **exact** callback URLs `<origin>/auth/confirm` and `<origin>/auth/recovery` plus any *intentionally supported* staging origin. Avoid broad wildcard redirect lists. Ensure signup and email confirmation are enabled, and the password policy is compatible with the app's 12–128 characters.
3. **Email templates.** Apply/review `supabase/templates/confirmation.html` for Confirm signup and `supabase/templates/recovery.html` for Reset password; each uses the correct fixed `RedirectTo`, `TokenHash` and token type. The token-hash templates support cross-device completion without the originating PKCE verifier. Keep all Auth proofs out of analytics and error logs.
4. **Real SMTP.** Configure an approved SMTP provider and verified sending identity, SPF/DKIM/DMARC as appropriate, provider quotas, bounce handling, rate limits and suppression. A local Mailpit pass does **not** demonstrate live delivery. Never bulk-send verification/recovery messages. Test only with consenting operator-controlled addresses.
5. **Production smoke tests.** From an independent browser and operator-owned address, verify new signup, confirmation in the same and a separate browser, sign-in, sign-out, resend on an unconfirmed account, password recovery, successful sign-in using the new password, and inability to sign in with the old password. Confirm onboarding appears only if the verified user has no company and that an existing account retains its company/invoice access after reset. Do not create artificial invoice or follow-up events in customer history. Record PASS/FAIL per flow without storing proof links, tokens, cookies, passwords or customer information in artifacts.
6. **Error and abuse behavior.** Confirm a missing/used/expired link gives a recovery path; email requests provide generic non-enumerating responses; OTP and SMTP throttling behave as intended; callback query strings/cookies/password bodies are redacted from application, CDN and monitoring logs; and public responses are not cached.
7. **Browser and accessibility.** Check keyboard navigation, visible focus, show/hide button masking, mobile widths 320px and 390px, status/error announcements and no horizontal scrolling. Run automated CI and a production-origin smoke test separately.

## Dependency on PR #14

PR #15 is based on `main`, not the unresolved PR #14 branch. Do not merge or deploy PR #14 by implication. Production hosted SQL, migration history and financial records must stay unchanged until PR #14's independent release gate clears.

## Evidence and unresolved steps

Automated tests in the draft PR verify code paths in a disposable local Supabase environment; they do not prove production SMTP or production Auth settings. The connected Supabase account in this ChatGPT session does **not** have access to production project `wdyjhrwkvlowijtckukm`. Production URL, SMTP configuration, actual email receipt and live browser onboarding require separate operator verification before public launch. If any check fails, keep signup in a controlled beta and do not claim launch readiness.
