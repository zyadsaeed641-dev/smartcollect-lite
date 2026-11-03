# Proposed Supabase database foundation

This is a reviewable SQL proposal. No database has been connected, no migrations have been applied, and the frontend still uses `src/lib/data.ts`. There are no Supabase URLs, passwords, keys, authentication clients, payment integrations, or email senders in this change.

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

| Table | Purpose | Important relationships |
| --- | --- | --- |
| `companies` | Name, default currency, owner and timestamps | One `owner_user_id` references `auth.users.id` |
| `company_memberships` | Which users can access a company | Unique `(company_id, user_id)`; users may join multiple companies |
| `clients` | Client identity, billing email, optional external reference, archive timestamp | Belongs to one company |
| `invoices` | Number, description, status, amounts, currency, issue/due/payment dates | `(company_id, client_id)` must reference a client in that same company |
| `follow_up_history` | Channel, outcome, note, event time, recording time and actor | `(company_id, invoice_id)` must reference an invoice in that same company |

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

| Operation | Unauthenticated (`anon`) | Company member | Company owner |
| --- | --- | --- | --- |
| Read a company's records and roster | Denied | Their memberships only | Their memberships only |
| Create a new company | Denied | Through `create_company` | Through `create_company` |
| Edit company name/default currency | Denied | Denied | Allowed |
| Admit/remove registered users | Denied | Denied | Membership RPCs only |
| Insert/edit clients and invoices | Denied | Allowed within their memberships | Same as member |
| Append follow-up history | Denied | Allowed within their memberships | Same as member |
| Rewrite/delete history or hard-delete business data | Denied | Denied | Denied through the API |
| Change UUIDs, company IDs, owners, creator IDs or server timestamps | Denied | Denied | Denied through the API |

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

Use a **disposable local Supabase stack**, with Docker and Supabase CLI v2 installed. There is intentionally no linked cloud project or committed CLI configuration. From this checkout, only after approval to initialize/apply locally:

```sh
supabase init
# Review generated config.toml: use PostgreSQL 17, expose public only, not private.
# Keep local CLI artifacts and credentials out of commits.
supabase start
supabase db reset --local --no-seed
supabase test db supabase/tests/database/tenant_isolation.test.sql
```

`start` may initialize/apply migrations when it creates the local database. `db reset --local --no-seed` explicitly destroys/recreates **local** database contents and applies the migration files in timestamp order. Use only a disposable stack. `test db` targets the local stack by default; never add `--linked` or a remote database URL. No `supabase login`, project linking, or remote `db push` is part of these steps. Do not paste local keys or passwords into chat, SQL, or Git.

The SQL test runs inside a transaction and ends in `ROLLBACK`, including its fictional `auth.users` fixtures. It plans **117 pgTAP assertions**. Require the exact planned count, all passing, no skipped checks, and a successful test-runner exit before approving rollout. A syntax-only success is insufficient evidence of tenant isolation.

Coverage includes successful onboarding and member writes, atomic invalid onboarding, idempotent admission/removal, owner-seat protection, owner-only settings/membership administration, missing identities, outsiders/removed members, anonymous requests, cross-company reads/updates/inserts, direct self-enrollment attempts, spoofed actors/timestamps, immutable tenant IDs even for a user in both companies, cross-company foreign keys, append-only history, duplicate names versus stable IDs, payment states, currency formats, date and amount constraints, and per-company uniqueness.

After the local suite passes, review a schema/permission diff in an isolated staging project under a separate approved deployment task. Back up any existing data, verify migration ownership, exposed schemas and existing grants, and apply both reviewed migrations in order using that project's approved migration process. Re-run the tenant tests only in an isolated test database. This PR neither authorizes nor performs a cloud deployment. If release application fails, investigate and use a reviewed forward migration; do not drop live tables as a rollback strategy.

## Validation recorded for this change

SQL and function-body parsing is performed without a database. The 117 pgTAP assertions are supplied but **not executed** because executing them requires applying the migrations first, which this task explicitly does not authorize automatically. Runtime tenant isolation remains a required pre-deployment check. The frontend and its data source are unchanged.
