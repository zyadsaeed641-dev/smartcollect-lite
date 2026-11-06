# PR #14: isolated non-superuser migration rehearsal

This rehearsal supplements the existing SQL syntax and application/browser workflows. It applies the **unchanged** migrations to a new disposable local Supabase PostgreSQL instance, using a real non-superuser login. It uses synthetic records only. It never connects to hosted Supabase, applies production SQL, resets an existing database or reconciles cloud migration history.

**A passing rehearsal is not proof of hosted production equivalence or deployment approval.** The hosted project's version, role graph, grants, event triggers and migration history were not inspected. The independent Desktop attempt could not execute because Docker, PostgreSQL server binaries and WSL were unavailable; it is not counted as a database pass.

## Reproduce

On a Linux machine with a working local Docker socket, Node.js 24 and installed dependencies:

```sh
npm ci
node scripts/rehearse-follow-up-migration.mjs
```

No host PostgreSQL server/client, WSL, Supabase login, linked project, connection URL, production credential or GitHub secret is needed. The runner takes **no target arguments**. It fixes Docker to `/var/run/docker.sock`, ignores inherited Docker endpoint/context/TLS selectors, creates a fresh random project/workspace, rejects any matching existing container/database volume, and refuses an existing link or application migrations during bootstrap. Ports 57320–57329 must be available. Failures stop the rehearsal rather than falling back to another database or a superuser migration connection.

The [GitHub Actions workflow](../.github/workflows/migration-rehearsal.yml) runs on relevant PR changes, on a separate Ubuntu runner with read-only repository permissions. It also declares `workflow_dispatch` for use when GitHub makes that workflow available for manual dispatch. An existing PR push requests the automatic run; this work does not require merging the workflow into main. The existing real Auth/browser workflow remains enabled and unchanged.

Pinned tools are Supabase CLI **2.122.1**, `supabase/postgres:17.11.0.006`, and the TAP harness in `supabase/pg_prove:3.36`. The runner rejects an unexpected CLI/PostgreSQL image version and records the actual PostgreSQL image ID and server version. Registry/tag availability and runner/Docker differences remain external prerequisites.

## Execution boundary

1. Initialize a new Supabase **database-only** stack with no application migrations. This installs the real local Auth schemas, `auth.uid()`, roles and pgTAP support, without starting an application, email or REST server.
2. A trusted local bootstrap connection creates `smartcollect_rehearsal_operator`, gives it the disposable database/public schema, and grants the required managed-Auth references. It sets a random short-lived login password held in memory and sent through stdin only. No password is committed, logged as an argument or uploaded. This bootstrap is privileged and **is not counted as non-superuser migration execution**.
3. Connect directly as the operator over container loopback TCP. Both `session_user` and `current_user` must be the operator, `rolsuper` must be false, and membership in every superuser role must be absent. This is not a superuser session using `SET ROLE` to look restricted.
4. Apply the three existing foundation/invoice migrations verbatim as the operator. Seed two synthetic companies, clients, invoices (partial/paid) and legacy sent/failed history. Snapshot every original field in the five application tables.
5. Apply the PR #14 proposal verbatim through another operator login. Record SHA-256 and before/after login proof for every migration, and reject privilege warnings. Check RPC ownership, role flags, grants, RLS and managed-Auth boundaries.
6. Compare the pre-existing snapshots after migration. Run **all 212 existing SQL assertions unchanged** through Supabase's non-superuser `postgres` regression harness, with tenant operations explicitly switching to `authenticated`/`anon`. The harness is given application ownership through membership in the operator, but cannot `SET ROLE` to the writer. A superuser harness is explicitly rejected.
7. Run two concurrent RPC sessions that commit the same request. Ignore one result to model a committed response the caller did not retain. Temporarily make the fixture's authenticated invoice lookup raise **57014** with a restrictive policy, remove that fault, mark the invoice paid, and retry the **identical** original request/version. Assert one unchanged history row, exact actor/timestamps/payload, unchanged paid invoice fields, cross-company denial and direct INSERT rejection.
8. Remove only this invocation's generated containers/volumes and private temporary files on normal completion or handled failure. No existing local test stack is reused or reset. A forcibly killed process/runner is outside the normal `finally` guarantee; GitHub disposes its isolated runner, and a local operator can identify the generated project by its `smartcollect-rehearsal-…` name.

The committed-retry portion tests real independent PostgreSQL transactions and a real SQL lookup failure. Ignoring a SQL result is **not an injected HTTP/browser network failure**. The separate existing authenticated browser tests provide that coverage. Synthetic `request.jwt.claims` model the database identity boundary; this new database-only job does not verify JWT signatures, SMTP, hosted PostgREST configuration or browser session handling.

## Measured privileges and differences

The starting reference is the `postgres` role **in the pinned local Supabase image**, not an observation of hosted Supabase. Safe catalog snapshots are published for comparison.

| Capability | Rehearsal execution role | Local reference / limitation |
| --- | --- | --- |
| Superuser | False, with real login assertions | Local `postgres` is also NOSUPERUSER; hosted attributes unverified. |
| INHERIT / LOGIN / CREATEDB / CREATEROLE / REPLICATION / BYPASSRLS | All true | Matches the observed local `postgres` attribute bits. BYPASSRLS is intentional for the trusted foundation migration owner, never the application/writer role. |
| Explicit memberships before migration | None; no superuser membership | Stricter than the local reference, which has API, monitoring and privileged-service memberships. These are not copied to the operator. |
| Application ownership | Disposable database, public schema and created application objects | Explicitly assigned by local bootstrap; hosted ownership must be checked separately. |
| Managed Auth access | Schema USAGE without grant option; REFERENCES on `auth.users.id`; execute existing `auth.uid()` | Stricter than local `postgres` Auth CRUD grants. Operator has no direct SELECT/INSERT grants on Auth users and cannot directly take over Auth functions/schema or delegate Auth schema USAGE. These checks do not remove its trusted replication/database-administrator capabilities. |
| Public-schema defaults | Models the observed anon/authenticated/service_role table, function and sequence defaults | Application migrations must revoke their own broad API defaults. Captured ACLs expose the actual defaults; managed storage/service defaults are not copied. |
| Test fixture administration | Local bootstrap admin; regression harness is NOSUPERUSER `postgres` with application ownership membership | Auth fixture writes and test-policy setup are harness privileges, not additional permissions granted to the migration operator or API roles. |
| Connection transport | Random ephemeral operator password, TCP inside one local container; local administrative socket for bootstrap | Does not establish hosted TLS, pooler, network policy or password-policy equivalence. |

### PostgreSQL 17 creator ADMIN membership

The stronger rehearsal found that `CREATE ROLE` by a non-superuser leaves an automatic grant from `supabase_admin` to the creator with:

```text
role: smartcollect_follow_up_writer
member: smartcollect_rehearsal_operator
ADMIN: true   INHERIT: false   SET: false
```

The migration revokes its **self-granted SET/INHERIT membership** after transferring RPC ownership. The automatic ADMIN-only creator grant remains. Earlier documentation saying simply that temporary membership was revoked was incomplete; the updated deployment plan distinguishes the two grants.

Tests prove the operator cannot directly `SET ROLE` to the writer or alter the writer-owned RPC afterward. They also deliberately prove, inside a rolled-back test transaction, that ADMIN can **regrant SET access**. The trusted migration operator therefore remains an administrator, not an unprivileged application actor. No API role receives that ADMIN grant. The writer still has no login, superuser, BYPASSRLS, CREATEROLE, CREATEDB, replication, inherited role, table ownership, financial UPDATE or history UPDATE/DELETE authority. If removing trusted creator ADMIN authority is required for a hosted deployment, it needs a separately reviewed owner/grantor procedure; this test-only change does not alter the proposal to conceal that difference.

A second harness correction was necessary: `SET ROLE` authorization follows the session identity. A superuser session remains able to choose the writer even after switching its current role to `authenticated`. The rehearsal therefore rejects a superuser regression session and runs the original denial assertion unchanged as non-superuser `postgres`. No SQL test is disabled or relaxed.

## Evidence and pass criteria

`test-results/migration-rehearsal/` contains only safe artifacts:

- `summary.json`: migration checksums/login proofs, exact suite counts, concurrency/replay/57014 results and cleanup outcome.
- `local-postgres-reference.json`, `operator-before.json`, `operator-after.json`, `regression-harness.json`: explicit catalog attributes, membership options, schema ownership and public default ACLs.
- `writer-after.json`: actual RPC owner/settings/ACL, writer attributes, creator grant, five RLS policies and restricted privileges.
- `image.json`: observed PostgreSQL image ID/tag/version.
- Per-suite TAP and harness reports. CLI output/configuration that could contain generated local credentials stays private and is deleted, not uploaded.

A real `TAP::Harness` validates the SQL results. Six canaries require acceptance of valid TAP and rejection of failed assertions, missing/truncated plans, SKIP and TODO. SQL statement errors, unexpected assertion counts, privilege warnings, harness failures and cleanup failures fail the job.

## Recorded results

Local rehearsal was executed against the unchanged migrations from `b2a9c8b`, with the new test infrastructure in the working tree. The observed server was PostgreSQL **17.11, x86_64**, image ID `sha256:75e157ef7b7e35e286a2df56e2fb1be697bbf0b07fae0565f3c1da0b33f4629a`.

| Executed suite | Passed assertions |
| --- | ---: |
| Operator preflight / denied escalation | 20 |
| Ownership transfer / writer / creator ADMIN / managed Auth | 24 |
| Legacy/payment preservation across migration | 5 |
| Existing atomic invoice SQL suite | 24 |
| Existing manual follow-up SQL/RLS suite | 71 |
| Existing tenant isolation SQL suite | 117 |
| Independent committed/concurrent retry and INSERT denial | 12 |
| **Total pgTAP** | **273** |

All assertions passed without skips/TODOs, along with **six harness canaries**. Migration execution used real non-superuser sessions for every file. Concurrent sessions returned one record; the induced lookup returned 57014; replay after payment returned the exact original event. Generated rehearsal containers/volumes were removed successfully. A prototype initially exposed the ADMIN-only grant and a superuser-harness denial-test error; both are documented above rather than described as production failures or hidden by changing the application SQL.

ESLint, TypeScript and **67 unit tests** passed. The pinned SQL parser checked **13 SQL files** (four migrations, three existing suites and six rehearsal files), including function bodies and embedded pgTAP SQL. Both changed workflow YAML files parsed successfully. The [recorded local evidence](migration-rehearsal/local-evidence.json) contains the exact migration checksums, operator/writer catalog snapshots and result counts. After pushing, both GitHub workflow lookup and explicit-dispatch attempts returned **Forbidden** from `api.github.com`. The workflow is configured for the PR push, but this environment could not verify its GitHub-hosted execution/result. No new GitHub Actions pass is claimed. [Inspect the workflow runs](https://github.com/zyadsaeed641-dev/smartcollect-lite/actions/workflows/migration-rehearsal.yml) with repository access. The user's reported passing workflows at `b2a9c8b` are prior CI evidence, not a claim that this new workflow already ran. Application/browser code and all migration files are unchanged by this test-only work.

## Hosted deployment remains separate

Before any separately authorized hosted deployment, the project operator must compare the actual version, role attributes and membership options, ownership, Auth reference/execute grants, default ACLs, managed event triggers and existing objects/history with this model. Existing manually executed migrations still require history reconciliation. Do not replay old SQL or run `db push` against unreconciled history. Follow the [manual deployment plan](manual-follow-up-deployment.md); passing this rehearsal does not execute or approve any hosted change.
