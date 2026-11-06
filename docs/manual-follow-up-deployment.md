# PR #14: manual follow-up SQL deployment plan

**Hosted Supabase was not accessed or changed by this work.** The proposed PR #14 migration was amended before merge to close the direct-insert bypass. The operator must review, deploy and verify the approved SQL before enabling persistent recording in the hosted app. The backup has already been prepared and verified separately; this task does not repeat it.

## What the amended proposal changes

Only [20261105000100_manual_follow_up_messages.sql](../supabase/migrations/20261105000100_manual_follow_up_messages.sql) is amended. Earlier migrations are unchanged. The proposal adds nullable subject/request metadata, company-scoped retry/paging indexes and one controlled recording RPC. It does not rewrite existing history, invoice records, balances, payment timestamps or company memberships.

Authenticated clients **cannot insert `subject` or `request_id`**. The invoker insert trigger also rejects every new `sent` entry unless it runs as the dedicated RPC owner, including null-metadata legacy-shaped inserts. It checks role identity, not a caller-set flag. Even accidentally restoring metadata INSERT grants does not reopen the bypass. Existing legacy entries, including historical `sent` entries, remain readable and unchanged. Legitimate legacy `logged`/`failed` inserts retain their existing grants, audit defaults and company RLS. New sent attestations must use the RPC with explicit confirmation and the current invoice version.

### Narrow privilege boundary, with RLS enforced

An invoker RPC has exactly the caller's privileges; granting it INSERT would also grant direct API INSERT. The replacement uses **SECURITY DEFINER owned only by `smartcollect_follow_up_writer`**, a dedicated `NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEROLE`, `NOCREATEDB`, `NOREPLICATION` role. This is not a postgres/service-role-owned bypass function.

- No API role is a member of this role or can `SET ROLE` to it. The executor’s self-granted SET/INHERIT membership is revoked after ownership and execution grants are finalized. PostgreSQL 17 retains a separate, automatic **ADMIN-only** creator grant from `supabase_admin` (INHERIT=false, SET=false). The trusted migration executor cannot directly assume the writer afterward, but ADMIN can deliberately regrant access. This is administrative authority, not an application permission. The [non-superuser rehearsal](migration-rehearsal.md) verifies and documents that distinction; do not assume all creator membership is removed.
- The writer owns no application table, cannot create functions, and has no history UPDATE/DELETE, company/membership writes, or invoice financial/status UPDATE privileges. It gets SELECT for membership/invoice/history, the necessary history INSERT columns, and UPDATE on **only `invoices.updated_at`**, because PostgreSQL requires an UPDATE privilege for `SELECT FOR UPDATE`. The function never performs an invoice UPDATE.
- Five writer-only RLS policies restrict membership reads to the Auth user and invoice/history access to their earliest company membership, exactly matching the app. Existing authenticated policies are unchanged. The RPC pins `row_security=on` and an empty search path. A regression test adds a restrictive writer policy and proves even committed retries cannot bypass it.
- The private invoker SQL helper `follow_up_actor()` resolves `auth.uid()` at definition time using PostgreSQL's parsed `RETURN` body. This avoids copying JWT parsing or granting access to the managed Auth schema. It has no elevated privileges and is executable only by the writer. Supabase's existing `auth.uid()` execution privilege is still required. No managed Auth grants are changed.
- The RPC derives the company and actor, validates message/channel/confirmation, locks the company/request key and invoice, checks the exact invoice version for a new event, and uses server audit defaults. Same-key replay compares the exact invoice, actor, subject, body and channel before returning the original record, even after payment. It never edits payment/history records.

`SC001` is an application-specific SQLSTATE raised only **after the request lock and a successful history lookup prove the key unused**, when the invoice is stale or no longer eligible. Only this response allows the UI to review/edit a rejected draft; the operation UUID is still retained. Missing/denied invoices, invalid/conflicting requests, timeouts and connection errors never clear an uncertain submission.

## Operator preflight — manual, read-only checks

1. Review the amended migration and security regressions. Adding constraints/indexes can lock the history table; choose the appropriate deployment window.
2. Compare actual schema and migration history separately. Earlier cloud migrations were executed manually and require history reconciliation before future automated deployments.
3. **Do not reset, replay earlier SQL, run `db push` against unreconciled history, or blindly mark versions applied.**
4. Confirm this proposal is unapplied. If its old columns/function already exist, **do not rerun the amended migration**: stop, compare actual grants/function/policies, and prepare a separately reviewed targeted repair. Rewriting migration history does not repair the old definitions. The fresh-install proposal deliberately fails on existing objects instead of silently accepting different definitions.
5. Use the trusted migration role with ownership of application objects and authority to create/manage the dedicated non-login role and transfer function ownership. Stop on any permission warning; never substitute a table-owner/BYPASSRLS function or grant the writer to `authenticated`, `anon`, `authenticator` or `service_role`. No passwords or secret keys belong in this repository or browser code.

```sql
select column_name from information_schema.columns
where table_schema='public' and table_name='follow_up_history'
  and column_name in ('subject','request_id'); -- none before fresh deployment
select to_regprocedure('public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)'); -- null before fresh deployment
select rolname from pg_roles where rolname='smartcollect_follow_up_writer'; -- none
select relname,relrowsecurity from pg_class
where oid in ('public.company_memberships'::regclass,
  'public.invoices'::regclass,'public.follow_up_history'::regclass); -- all true
```

## Manual application and verification

After review/preflight, execute **only the approved new file**, once, in the trusted operator's normal deployment process. This task performs no hosted application or migration-history change. Allow the normal PostgREST schema-cache refresh and inspect the final privileges:

```sql
select has_function_privilege('authenticated',
  'public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)', 'EXECUTE'); -- true
select has_function_privilege('anon',
  'public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)', 'EXECUTE'); -- false
select has_column_privilege('authenticated','public.follow_up_history','subject','INSERT'),
       has_column_privilege('authenticated','public.follow_up_history','request_id','INSERT'); -- false, false
select prosecdef,pg_get_userbyid(proowner),proconfig from pg_proc where oid=
  'public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)'::regprocedure;
-- true, smartcollect_follow_up_writer, search_path="" and row_security=on
select rolcanlogin,rolsuper,rolbypassrls,rolcreaterole from pg_roles
where rolname='smartcollect_follow_up_writer'; -- all false
select has_function_privilege('smartcollect_follow_up_writer','auth.uid()','EXECUTE'); -- true
select has_schema_privilege('smartcollect_follow_up_writer','public','CREATE'); -- false
select pg_has_role('authenticated','smartcollect_follow_up_writer','MEMBER'),
       pg_has_role('authenticator','smartcollect_follow_up_writer','MEMBER'); -- false, false
select policyname,roles,cmd from pg_policies
where schemaname='public' and 'smartcollect_follow_up_writer'=any(roles); -- five policies
```

Run SQL and authenticated browser suites only in disposable local/staging infrastructure. Verify direct typed and legacy-shaped sent inserts fail, legacy notes still work, cross-company/dual-membership/revoked-member requests fail, exact same-key retries return one record, and retries recover after payment and temporary lookup failure. Do not manufacture test messages in customer history. Deploy the reviewed app only after schema verification. No SMTP, Auth URL, messaging provider, credential or environment-variable changes are needed.

The app requires tab session storage to retain submitted-but-unconfirmed requests across navigation/reload. Storage failures pause recording instead of submitting an operation that cannot be recovered. Successful recovery clears the pending entry. Unsaved drafts are not persisted, and no tokens/credentials are stored in the recovery entries. Closing the tab or clearing its storage removes local recovery data; review recorded activity before intentionally starting a new reminder.

Without the migration, history is reported unavailable and recording is disabled. Other workspace pages remain usable. The app does not treat a history-query failure as confirmed empty history.

## Local validation and recovery

The existing disposable local stack was resumed without reset. The security delta was applied there, preserving its existing records. A second brand-new disposable local PostgreSQL stack was initialized from all four migration files to verify the complete amended proposal, including ownership transfer and grants under Supabase's ordinary non-superuser `postgres` role. SQL tests roll back their fixtures. The browser fault injector creates only invoice/user-scoped **restrictive** local policies/functions and removes them in `finally`; it refuses hosted endpoints and linked projects. No application fault switch exists.

For rollout recovery, pause new recording and roll back the app. Leave schema and history intact. Do not delete events, drop populated columns, weaken RLS, change function ownership to a privileged role, replay historical migrations or reset a database. Reconcile tracking only after independently confirming the actual successful SQL execution.

## Independent non-superuser execution rehearsal

The [isolated CI/local rehearsal](migration-rehearsal.md) applies these exact files with real non-superuser logins, verifies ownership and effective memberships, preserves synthetic pre-existing records and runs all existing SQL/RLS tests. Its measured local privilege model is bounded and explicitly differs from an uninspected hosted project. Passing it does not authorize or establish production equivalence. No migration SQL was changed for the rehearsal.
