> For current confirmation, resend, recovery and local port configuration, use [Authentication improvements](authentication-recovery.md). This document retains the Phase 5 implementation/validation history.

> Phase 5 implementation and validation record. For the current real client/invoice workspace, see [Phase 6](real-client-invoice-management.md). The environment and manual Auth configuration below still apply.

# Phase 5: Authentication and company onboarding

The application now uses Supabase Auth through `@supabase/ssr` and the Next.js App Router. The existing dashboard layout, invoice calculations, search, dialogs and GBP mock invoice data remain in place. Company identity and membership are real; invoice/client/follow-up screens still show fictional data from `src/lib/data.ts` and do not read those database tables.

## Configuration to complete manually

Copy `.env.example` to your **ignored** `.env.local`, then set:

| Variable                               | Value                                                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Your Supabase project's HTTPS URL                                                                                       |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The project's `sb_publishable_...` key from Project Settings → API                                                      |
| `SITE_URL`                             | The exact application origin, such as `https://app.example.com`; use `http://localhost:3000` only for local development |

Only the publishable key is supported. Secret keys, service-role keys and legacy JWT-shaped keys are rejected by configuration validation. Never put a secret in a `NEXT_PUBLIC_*` variable, commit `.env.local`, or paste credentials into logs. No service-role client or admin Auth API exists in this application. Public variables are build-time Next.js settings; configure them before `npm run build` and rebuild after changing them. A build can finish without configuration, but sign-in/sign-up fail closed with a friendly unavailable state.

In Supabase Dashboard, manually:

1. Enable Email/password authentication and public sign-up if account creation is intended. Enable email confirmation and configure an appropriate password policy (the app requires 12–128 characters on sign-up; existing accounts can sign in with their existing passwords).
2. Set Auth → URL Configuration → Site URL to the same canonical `SITE_URL`. Add the exact `<SITE_URL>/auth/confirm` URL to the redirect allowlist for each approved environment. Use HTTPS in production. Request headers and submitted `next`/redirect values never choose a destination.
3. Configure production SMTP, sender identity and delivery/rate limits. The checked-in `supabase/templates/confirmation.html` can be copied into the **Confirm signup** email template. It links to `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` and supports confirmation from another device. Do not replace `RedirectTo` with a user-submitted URL.
4. The default Supabase confirmation template is also supported: its verification URL redirects to `/auth/confirm?code=...`, and the app exchanges that PKCE code when the user explicitly confirms. This flow must finish in the browser that started sign-up because the code verifier is stored in that browser's cookie. For cross-device confirmation, use the token-hash template above.
5. Keep only intended schemas exposed to the Data API (`public` for this app); keep `private` unexposed and the existing RLS/grants intact. Confirm `create_company`, `company_memberships` and `companies` are present. Do not broaden grants or disable RLS to fix setup errors.
6. Ensure the deployed Next.js server and browsers can reach the configured project HTTPS host. A managed environment may need that exact project host added to its network settings. No hosted project host or publishable value was supplied to this task.

Password recovery, OAuth, MFA, company switching, membership invitation/acceptance UI, payments and automated follow-ups are separate work. An existing company owner can admit an already registered user through the established membership process; the no-company screen exposes only that user's account UUID to support this. It never joins a company based on a name, email domain or user-supplied company ID.

## Important: manually applied cloud migrations

The user reports that **both existing migrations have already been manually executed in the cloud project**:

- `20261103000100_company_invoice_schema.sql`
- `20261103000200_tenant_access_policies.sql`

No cloud database was inspected, changed, reset or migrated during this phase. The schema and migration SQL files are unchanged. Before any future automated cloud deployment, an authorized operator must compare the actual schema, functions, policies, grants and indexes with these files and reconcile the project's **migration history** to mark the verified versions as already applied. A manual SQL-editor execution does not automatically populate CLI migration history.

Do not run a remote `db push`/reset or replay these files to resolve a history mismatch. After verifying exact equivalence and backups in a separate approved deployment task, use the Supabase migration-history repair workflow for those two versions, then inspect the dry-run plan before deploying anything new. History repair is not a schema verification step and must not be performed blindly. No linking, history repair or remote deployment command is executed automatically by the app, test scripts or CI.

## Request and session flow

- `/signup`, `/login` and `/auth/confirm` are public. Confirmation GET requests only show a form, so prefetching an application confirmation page does not consume its token. The POST action validates a bounded PKCE code or an email/signup token hash and sets the session through the SSR client.
- `src/proxy.ts` uses `getClaims()` to validate/refresh the cookie session before rendering. It forwards updated cookies to both the server request and browser response, preserving all cookie batches and the SSR library's cache headers.
- Every protected page and its layout call the server data layer. `getUser()` verifies the identity with Supabase Auth; cookie user data and `getSession()` are never authorization evidence. Server Actions perform their own authentication checks. The proxy is not the sole security boundary.
- The data layer reads the current user's memberships with that user's publishable-key client and JWT, subject to existing RLS. It selects the oldest membership by `(created_at, id)` and loads that company through RLS. Multiple memberships are supported by the database; a company switcher is not implemented. No caller-provided company selector changes the active workspace.
- No membership sends a signed-in user to `/onboarding`. Membership/network/query failures show a retryable error and do not masquerade as "no company" or grant access to the mock dashboard. A revoked membership is rechecked on subsequent server requests.
- The company form submits a name only. Its Server Action rechecks identity/membership, then calls the existing `create_company` RPC. The RPC creates the company UUID and owner's seat atomically from `auth.uid()`. Submitted owner/user/company IDs are ignored; the app makes no direct membership or company table writes.
- Sign-out is a POST Server Action using local-session scope. It clears cookies and invalidates the Next.js route cache. Failure is reported without claiming the user signed out. Other devices are unaffected.
- Authenticated responses are private and uncacheable, including refresh responses. Do not override these cache headers in a CDN. No session object, password, access token or refresh token is passed as a Client Component prop. Forms use Server Actions with Next.js same-origin protections, pending states, labelled inputs, focusable error announcements and confirmation messages.

The setup follows the [Supabase SSR client guide](https://supabase.com/docs/guides/auth/server-side/creating-a-client) and Next.js 16's `proxy.ts` convention, using `getAll`/`setAll` instead of deprecated auth-helper packages or individual cookie setters. All clients are request-scoped. This phase needs no browser-side Supabase singleton: authentication mutations use Server Actions.

## Local authentication tests

Tests use a disposable **unlinked local Supabase** stack, real Auth/PostgREST, and Mailpit. They use only a locally generated publishable key, fresh test identities, and runtime-generated passwords. No cloud account, project secret or service key is needed. The tests refuse hosted backend/mail URLs, have no production auth bypass, keep session state in memory, and do not save auth traces. CI uploads only dashboard/invoice screenshots rather than auth request artifacts.

With Docker available, use the pinned development CLI and an unlinked local checkout:

```sh
npx supabase init  # only if ignored supabase/config.toml is absent
node scripts/configure-local-auth.mjs
# This local start applies the EXISTING migrations only to the disposable DB.
umask 077
SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io npx supabase start --exclude realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor > /tmp/smartcollect-auth-start.log 2>&1
node scripts/local-auth-env.mjs
NEXT_TELEMETRY_DISABLED=1 node scripts/with-local-auth-env.mjs npm run build
node scripts/with-local-auth-env.mjs npm run test:e2e -- --workers=2
npx supabase stop --project-id smartcollect-lite-auth-test --no-backup
```

`scripts/configure-local-auth.mjs` writes ignored local configuration for project `smartcollect-lite-auth-test`, PostgreSQL 17, email confirmation, local Mailpit and test-only rate limits. It refuses linked/unknown projects. The local stack uses the default email template; tests exercise both PKCE and token-hash confirmation. Custom local HTML templates require a container-to-container HTTP fetch that can conflict with managed proxy settings; the optional cloud template remains checked in for manual configuration.

`scripts/local-auth-env.mjs` resolves the lockfile-pinned CLI package directly (without requiring a global executable), captures CLI status privately, and exports only local URL/publishable-key settings to an ignored mode-0600 `.env.test.local` file (or `GITHUB_ENV` in CI). It never copies a service key, secret key, JWT signing secret or database password. Do not print raw CLI status. In the managed execution environment, use the local Docker socket and its configured proxy/CA trust; loopback health probes must reach loopback directly.

`scripts/with-local-auth-env.mjs` starts a clean child process with local settings so Next.js build workers do not inherit unsupported Node `--env-file` options.

Run `npm run lint`, `npm run typecheck` and `npm test` as well. Unit tests cover form validation, confirmation payloads and rejection of private/legacy keys and unsafe origins. Browser tests cover real sign-up, email confirmation, sign-in, logout, missing companies, RPC ownership, forged cookies, refresh success/failure, membership revocation, accessible feedback and the existing desktop/mobile dashboard regressions. The application checks and Auth tests do not modify the cloud database or the versioned SQL schema.

## Validation for this phase

Lint, TypeScript checking and the production build passed with the generated **local publishable** configuration. All **8 unit tests** and **69 browser tests** passed with no failures or skipped tests: 36 Auth/onboarding checks and 33 existing dashboard/accessibility checks across 1440px, 390px and 320px viewports. Both token-hash and default-template PKCE confirmation were exercised against local Auth, as were RPC ownership, forged cookies, refresh success/failure, logout, cross-tenant reads and revoked memberships. Empty mobile login and desktop sign-up screens were also reviewed visually.

These results used Supabase CLI 2.122.1 and real local Auth/PostgREST/Mailpit with installed Chromium. The managed runner needed its loopback container health probes to run directly rather than through the egress proxy; external proxy settings and TLS verification were preserved, and all services were healthy before testing. No production health check or auth test assertion was disabled. The pinned Chromium download and GitHub Actions run were not validated here; CI is configured to run the same local-Auth workflow.

The database migration files, database tests and mock invoice data are unchanged. No cloud Supabase configuration, cloud migration, or migration-history repair was performed. Complete the manual configuration steps above before a production smoke test.

## CI startup/status diagnostics

The failure reported for Actions run `41579260628` was reproduced with the original script: `npx supabase` could run the installed local dependency, but a direct `node scripts/local-auth-env.mjs` attempted `execFileSync("supabase", ...)` against the global `PATH` and failed with `ENOENT`. npm/npx adds `node_modules/.bin` only to its child command environment; the subsequent direct Node command does not inherit that modification. Earlier local validation supplied `SUPABASE_CLI_PATH`, which concealed the CI difference. The workflow's `set -e` would stop before status export if `supabase start` itself exited unsuccessfully.

The helper now resolves the installed package's CLI entrypoint and invokes it using the current Node executable, independent of global `PATH`. An explicit `SUPABASE_CLI_PATH` override remains available, but CI and normal local use do not need it. The regression test runs the real pinned CLI with only Node on `PATH`.

Before startup, CI verifies the pinned CLI version and access to the local Docker daemon. A failed startup produces a controlled classification (image pull, port conflict, disk space, migration failure or unhealthy container) and state/health/exit information for only the five disposable project services. Status-export errors distinguish a missing/unexecutable CLI, timeout, nonzero CLI exit, Docker/stack readiness, malformed JSON, missing fields and invalid local/public settings. URL values are canonicalized and only the four intended public settings can be exported.

Raw CLI stdout/stderr, complete status JSON, Docker environment/configuration, health-probe output and startup logs are never printed or uploaded. The private startup log remains mode-0600 in the runner's temporary directory; diagnostics print only controlled categories and whitelisted state fields, not scrubbed arbitrary log lines. Auth and accessibility assertions remain unchanged.

GitHub API access to the specified run's logs was denied in this execution environment. The CLI lookup cause was confirmed by reproducing the workflow command locally; the original runner's Docker state could not be independently inspected. Local validation uses the same direct Node/GITHUB_ENV export without an override and real local Supabase services; a new hosted Actions result must be checked in GitHub after the branch is pushed.

Validation for the CI fix: the direct Node status command and `--github-env` export passed with no `SUPABASE_CLI_PATH` override against healthy local services. Lint, typecheck and the production build passed, along with **18/18 unit tests** (including 10 new CI/diagnostic regressions) and **69/69 unchanged browser tests**, with no failures or skips. No application source, Auth/accessibility test assertions, database migration, schema or hosted Supabase project was changed.
