> PR #11 / CSV import: no reset, push or cloud migration commands are required. The owner reports all existing migrations, including PR #10, were manually applied. Do not reapply them. The historical local setup/reset examples below are not instructions for this CSV task; use [the current CSV guide](csv-import.md).

# Proposed Supabase database foundation

This is a reviewable SQL proposal validated in a disposable local Supabase database. No remote Supabase project has been connected or modified, and the frontend still uses `src/lib/data.ts`. No database credentials are committed. Phase 5 adds application authentication separately; see [the Auth guide](authentication.md).

## Cloud migration history

The user reports that both versioned migrations below were already manually executed in the cloud project. Before any future automated deployment, an authorized operator must verify schema equivalence and reconcile migration history. **Do not replay these migrations remotely to fix missing history.** No remote migration or history repair was performed by the agent. The [Auth guide](authentication.md#important-manually-applied-cloud-migrations) documents this manual prerequisite.

## The model in plain language

A company is a workspace. A membership gives a Supabase Auth user access to that workspace. Clients belong to companies, invoices belong to clients in the same company, and follow-up records belong to invoices in that company.

```mermaid
erDiagram
    AUTH_USERS ||--o{ COMPANIES : owns
    AUTH_USERS ||--o{ COMPANY_MEMBERSHIPS : joins
    COMPANIES ||--|{ COMPANY_MEMBERSHIPS : admits
    COMPANIES ||--o{ CLIENTS : has
    COMPANIES ||--o{ INVOICES : isolates
    CLIENTS ||--o{ INVOICES : receives
    INVOICES ||--o{ FOLLOW_UP_HISTORY : records
```

All five application tables have generated UUID primary keys. References use UUIDs, never display names or email addresses. Different clients can share a name or email. An optional external client reference is unique within a company, as is an invoice number. Number/reference whitespace variants are rejected.

| Table                 | Purpose                                                                        | Important relationships                                                   |
| --------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `companies`           | Name, default currency, owner and timestamps                                   | One `owner_user_id` references `auth.users.id`                            |
| `company_memberships` | Which users can access a company                                               | Unique `(company_id, user_id)`; users may join multiple companies         |
| `clients`             | Client identity, billing email, optional external reference, archive timestamp | Belongs to one company                                                    |
| `invoices`            | Number, description, status, amounts, currency, issue/due/payment dates        | `(company_id, client_id)` must reference a client in that same company    |
| `follow_up_history`   | Channel, outcome, note, event time, recording time and actor                   | `(company_id, invoice_id)` must reference an invoice in that same company |

The database has no duplicate owner role to keep synchronized: a membership is an ordinary membership, and the owner is the user recorded on `companies`. There is one owner per company. Ownership transfer and company deletion are not exposed in this foundation.

## Money, dates and history

Amounts are positive integer **minor units**, stored as `bigint` and bounded to JavaScript's safe integer range. For GBP, 12500 means £125.00. Currency codes must be three uppercase letters; this is a code-format constraint, not a complete ISO currency registry. A future application must use the currency's minor-unit exponent and supported-currency list. Each invoice explicitly records its currency, independent of the company default. Aggregate balances by currency, never across currencies.

`paid_amount_minor` ranges from zero through the invoice total. A partial payment keeps an invoice `sent`. A `paid` invoice must be fully paid and have `paid_at`; `draft` and `sent` must have an unpaid balance and no final payment timestamp. A `void` invoice must have no recorded payment. Total amounts cannot be zero, due dates cannot precede issue dates, and dates cannot be infinite.

`draft`, `sent`, `paid` and `void` are stored lifecycle states. Overdue/due-soon are calculated from a sent invoice's due date at query time, so a stored status cannot go stale overnight. For example, in an authenticated member session:

```sql
select id, invoice_number, currency,
       total_amount_minor - paid_amount_minor as outstanding_minor,
       case
         when status = 'sent' and due_on < current_date then 'Overdue'
         when status = 'sent' and due_on <= current_date + 7 then 'Due soon'
         when status = 'sent' then 'Outstanding'
         else status::text
       end as display_status
from public.invoices;
```

RLS limits that query to the user's memberships. Future invoice dashboards should exclude drafts/voids from receivables and group sent balances by `currency`. The existing mock-data status labels are not migrated or connected yet.

Follow-up channels are `email`, `phone` and `manual`; outcomes are `logged`, `sent` and `failed`. These record a human-entered history, not delivery proof and not scheduled jobs. Nothing sends messages. Members can backdate `occurred_at` but cannot put it after the server's `recorded_at`. Recorder IDs and recording timestamps are server-controlled. History is append-only for API users; corrections require another record. Database administrators remain trusted and can perform separately reviewed maintenance.

## Access rules

RLS is enabled on every application table. Table grants also limit which columns and operations callers can use.

| Operation                                                           | Unauthenticated (`anon`) | Company member                   | Company owner            |
| ------------------------------------------------------------------- | ------------------------ | -------------------------------- | ------------------------ |
| Read a company's records and roster                                 | Denied                   | Their memberships only           | Their memberships only   |
| Create a new company                                                | Denied                   | Through `create_company`         | Through `create_company` |
| Edit company name/default currency                                  | Denied                   | Denied                           | Allowed                  |
| Admit/remove registered users                                       | Denied                   | Denied                           | Membership RPCs only     |
| Insert/edit clients and invoices                                    | Denied                   | Allowed within their memberships | Same as member           |
| Append follow-up history                                            | Denied                   | Allowed within their memberships | Same as member           |
| Rewrite/delete history or hard-delete business data                 | Denied                   | Denied                           | Denied through the API   |
| Change UUIDs, company IDs, owners, creator IDs or server timestamps | Denied                   | Denied                           | Denied through the API   |

A user without a membership sees zero rows. Updates to another company's records affect zero rows. Unauthorized inserts raise a permission/RLS error. Forbidden operations, including deletes, have no grant. This distinction is covered by the tests; an empty update is not mistaken for a successful edit.

### Company creation and membership

- `create_company(p_name, p_default_currency)` requires a real Auth subject (`auth.uid()`). It generates a fresh company UUID, binds ownership to that subject, and inserts the owner's seat in one transaction. Callers cannot choose an existing company ID or submit someone else's owner ID. A failed insert leaves neither a company nor a seat.
- `add_company_member(p_company_id, p_user_id)` checks the calling Auth user is that company's owner and takes a company-row lock. The target must already exist in Supabase Auth. Repeating the call returns the same membership ID. The owner must deliberately identify and authorize the registered person; invitation discovery/acceptance and an invitation UI are separate work.
- `remove_company_member(p_company_id, p_user_id)` has the same owner check, refuses to remove the owner, and is harmless if a seat is already absent. Members cannot invite, change roles, move seats, or enroll themselves in a company by guessing its UUID. Self-service departure and owner transfer are not exposed yet.

Members can belong to several companies. Even then, column permissions forbid changing an existing record's company or primary key. Composite foreign keys independently prevent attaching a company A invoice to a company B client, or an A follow-up to a B invoice. RLS alone would not prevent those invalid references.

Membership checks query database rows, not user-editable signup metadata or a company claim in a JWT. Removing a seat removes access on subsequent statements under normal PostgreSQL transaction visibility; a still-valid Auth JWT does not preserve membership. Anonymous API requests have no grants. Supabase Auth identities are the identity boundary; the database does not implement a separate password or login system.

### Privileged code and retention

RLS helpers live in `private`; keep this schema **out of Supabase's exposed API schemas**. Their `SECURITY DEFINER` functions avoid recursive membership RLS, use an empty `search_path` and fully qualified object references, and inspect only the current Auth identity. Public RPCs also fix their search path and explicitly revoke default `PUBLIC`/`anon` execution. Apply migrations as a trusted Supabase migration owner with `BYPASSRLS` (normally `postgres`), never as an application member.

Database administrators and Supabase's `service_role` are trusted and bypass RLS; their credentials must never be used in a browser or for testing tenant denial. The pgTAP tests deliberately switch to `authenticated`/`anon` instead. No service credential is needed for this proposal.

Company/record foreign keys use restrictive deletion so invoice history cannot disappear through a cascade. Archive clients and void unpaid invoices instead of deleting them. Deleting a non-owner Auth user cascades their memberships and clears nullable creator/recorder references while preserving records. Deleting the current owner is blocked until a separately reviewed ownership/offboarding operation is available.

Indexes cover membership checks in both directions, company owners, company/name client lists, company/status/due-date invoice lists, client invoice lists, history ordered per company/invoice, and creator/recorder foreign keys.

## Review and application procedure

The two ordered migration files are:

1. `supabase/migrations/20261103000100_company_invoice_schema.sql`: types, tables, foreign keys, checks, indexes, timestamp triggers, enabled RLS and revoked default API table grants. Even applying only this file leaves access closed.
2. `supabase/migrations/20261103000200_tenant_access_policies.sql`: narrowly scoped helper/RPC functions, tenant policies and explicit column permissions.

Both files are transactional. They expect Supabase's `auth.users`, `auth.uid()`, and standard API roles. This is not a standalone vanilla PostgreSQL bootstrap. Do not run it against a live project or an existing database with conflicting objects. Do not add it to an install/start script. CI only parses SQL and never applies these migrations.

### Checks that can run without a database

```sh
python3 -m venv /tmp/smartcollect-sql-tools
/tmp/smartcollect-sql-tools/bin/python -m pip install -r scripts/requirements-sql.txt
/tmp/smartcollect-sql-tools/bin/python scripts/check_database_sql.py
```

The pinned PostgreSQL 17 parser checks SQL grammar, SQL/PL/pgSQL function bodies and SQL embedded in pgTAP assertions. It makes no database connection and does not prove that grants, catalog references, or RLS behave correctly. GitHub Actions runs this check for database-related changes.

### Database execution after explicit approval

Use a **disposable local Supabase stack**, with Docker and Supabase CLI v2 installed (validated with CLI **2.122.1**). There is no linked cloud project or committed CLI configuration. Ensure Docker points to the local daemon. From this checkout, after approval to initialize/apply locally:

1. Run `supabase init` if `supabase/config.toml` is absent. If it already exists, reuse it only when it describes this disposable local stack.
2. In the ignored `supabase/config.toml`, set `project_id = "smartcollect-lite-db-test"`, `[db].major_version = 17`, and `[api].schemas = ["public"]`. Never expose `private`. Keep generated credentials and CLI linkage out of commits; this test setup has no `supabase/.temp/project-ref`.
3. Start/reset/test explicitly locally. This database-only profile skips long-running HTTP/UI services while the CLI still bootstraps the real Supabase service schemas, including Auth:

```sh
set -e
umask 077
# Local CLI status can contain generated credentials; keep it in a private log.
supabase start --exclude gotrue,realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor > /tmp/smartcollect-local-start.log 2>&1
supabase db reset --local --no-seed
supabase test db --local supabase/tests/database/tenant_isolation.test.sql
```

The managed environment used `DOCKER_HOST=unix:///var/run/docker.sock` to select its local daemon and `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` to use the CLI's supported Docker Hub mirror. Set those command-scoped variables when reproducing in the same environment. Keep inherited proxy settings and certificate verification enabled. Docker's `vfs` driver can require much more disk during image extraction than the final image sizes suggest; check free space first.

`start` initializes/applies migrations when it creates the local database. `db reset --local --no-seed` explicitly destroys/recreates **local** database contents and applies the migration files in timestamp order. Use only a disposable stack. `test db --local` also fixes the target to local; never add `--linked`, `--project-ref`, or a remote database URL. No `supabase login`, project linking, or remote `db push` is part of these steps. Do not paste generated local keys, passwords, status output, or private startup logs into chat, SQL, or Git.

After validation, dispose of only this test project's containers and data volumes:

```sh
supabase stop --project-id smartcollect-lite-db-test --no-backup
```

This leaves cached images and ignored local CLI configuration available for another fresh run. Do not use `stop --all` to clean up unrelated projects.

The SQL test runs inside a transaction and ends in `ROLLBACK`, including its fictional `auth.users` fixtures. It plans **117 pgTAP assertions**. Require the exact planned count, all passing, no skipped checks, and a successful test-runner exit before approving rollout. A syntax-only success is insufficient evidence of tenant isolation.

Coverage includes successful onboarding and member writes, atomic invalid onboarding, idempotent admission/removal, owner-seat protection, owner-only settings/membership administration, missing identities, outsiders/removed members, anonymous requests, cross-company reads/updates/inserts, direct self-enrollment attempts, spoofed actors/timestamps, immutable tenant IDs even for a user in both companies, cross-company foreign keys, append-only history, duplicate names versus stable IDs, payment states, currency formats, date and amount constraints, and per-company uniqueness.

After the local suite passes, review a schema/permission diff in an isolated staging project under a separate approved deployment task. Back up any existing data, verify migration ownership, exposed schemas and existing grants, and apply both reviewed migrations in order using that project's approved migration process. Re-run the tenant tests only in an isolated test database. This PR neither authorizes nor performs a cloud deployment. If release application fails, investigate and use a reviewed forward migration; do not drop live tables as a rollback strategy.

## Validation recorded for this change

Both migrations were applied successfully by `supabase start` and then by a fresh `supabase db reset --local --no-seed` against **smartcollect-lite-db-test**, using Supabase CLI **2.122.1**, PostgreSQL **17.11** (`supabase/postgres:17.11.0.006`), and the CLI's `supabase/pg_prove:3.36` runner. The local migration history recorded `20261103000100` and `20261103000200`.

| Check                                                                        | Result                                                                      |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Migration application and fresh local reset                                  | Passed, exit 0                                                              |
| `supabase test db --local supabase/tests/database/tenant_isolation.test.sql` | **117/117 passed**, 1 file, 0 failures, 0 skipped, exit 0                   |
| SQL/function-body and embedded-test SQL parsing                              | Passed                                                                      |
| `npm run lint`                                                               | Passed, exit 0                                                              |
| `npm test`                                                                   | **4/4 passed**, 0 skipped, exit 0                                           |
| `npm run typecheck`                                                          | Passed, exit 0                                                              |
| `npm run build`                                                              | Passed, exit 0                                                              |
| `npm run test:e2e -- --workers=2` with installed Chromium                    | **33/33 passed**, 0 skipped, exit 0; desktop 1440px, mobile 390px and 320px |

The pgTAP runner reported `Files=1, Tests=117` and `Result: PASS`. Cross-company reads/updates/inserts, self-enrollment, revocation, dual-company users and invalid cross-company foreign keys passed their explicit denial assertions. The local `anon` and `authenticated` roles were verified to have neither superuser nor `BYPASSRLS` privileges; all five application tables had RLS enabled. After the test transaction rolled back, the five application tables contained zero rows in total and the fictional Auth fixture users were absent.

The disposable project's containers and data volumes were removed after validation; cached images and ignored local CLI configuration remain for another fresh run.

No schema, permission or RLS correction was required. No test was disabled or weakened. For that database-only validation, frontend and dependency files were unchanged and no remote Supabase project was accessed. Phase 5 adds Auth application code separately without changing the schema. These are local database and application results; they do not claim a staging/production deployment or a GitHub Actions run.

## Issue #9 additive migration

The `20261104000100_atomic_invoice_creation.sql` migration was delivered in PR #10. The owner now reports that it, along with the two earlier migrations, was manually applied in the hosted project. Do not reapply it. It supplies an RLS-respecting invoker RPC for atomic client/invoice creation and durable idempotency. The two original migrations remain unchanged. Reconcile their existing manually applied cloud history before a separate authorized rollout of the new file. See [deployment and security details](fast-invoice-creation.md); local SQL checks now include 24 additional assertions alongside the original 117.
