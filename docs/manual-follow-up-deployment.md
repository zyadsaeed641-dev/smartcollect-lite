# PR #14: manual follow-up SQL deployment plan

**The proposed migration has not been applied to hosted Supabase.** This feature’s persistent sent-record workflow must not be described as ready on the hosted database until this SQL has been reviewed, deployed and verified there by the project operator. No hosted connection or hosted SQL execution is part of this development task.

## Reviewable change

Only [20261105000100_manual_follow_up_messages.sql](../supabase/migrations/20261105000100_manual_follow_up_messages.sql) is new. It adds nullable `subject` and `request_id` columns to the existing `follow_up_history`, company-scoped request/paging indexes, a constraint for new confirmed-message records, an insert guard and the `record_manual_follow_up` RPC. It does not create a separate CRM/history table, backfill or rewrite existing notes, change invoice/payment fields, alter membership/RLS policies or add API history updates/deletes.

Legacy rows keep null subject/request fields and their original outcome, body and dates. New typed records contain the exact subject/body, supported manual channel, explicit sent outcome, authenticated actor and server recording time. The RPC is **security invoker**; real RLS and existing grants still apply. The new trigger also guards typed direct inserts, including dual-membership active-company scope, audit timestamps and invoice eligibility. New metadata is insert-only. Actor deletion retains the existing `ON DELETE SET NULL` audit behaviour; history is not deleted.

## Before any hosted deployment

1. Review the migration, tests and application PR. Arrange the normal database backup/recovery procedure. Adding a constraint/index can acquire table locks; choose an appropriate deployment window for the real table size.
2. Verify the existing schema and migration tracking separately. The project has had SQL applied manually. The application expects the existing company/schema, tenant-policy and atomic-invoice migrations, but their tracking must not be assumed synchronized.
3. **Do not replay previous SQL, reset a database, run `db push` against an unreconciled history or blindly mark migrations applied.** Reconcile previously executed versions only after comparing the actual deployed definitions with the approved files, as a separate operator-reviewed task.
4. Check whether this new change already exists. If any expected object is present, stop and compare definitions instead of rerunning the file. The proposal is a single transaction, deliberately not an `IF NOT EXISTS` script that could conceal a partial/different deployment.

Read-only operator checks (not executed against hosted Supabase by this task):

```sql
select column_name from information_schema.columns
where table_schema='public' and table_name='follow_up_history'
  and column_name in ('subject','request_id');
select to_regprocedure('public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)');
select relrowsecurity from pg_class where oid='public.follow_up_history'::regclass;
select policyname,cmd from pg_policies
where schemaname='public' and tablename='follow_up_history';
```

## Manual application and verification

After review and the preflight, the operator may execute **only the new file**, unchanged, once, with the trusted migration/database owner through their approved SQL deployment process. This task performs no automated hosted application. Do not supply passwords or secret keys to this repository or browser code.

After commit, allow PostgREST’s schema cache to refresh through the normal Supabase deployment process and verify the new columns/RPC are exposed to authenticated clients. Confirm:

```sql
select has_function_privilege('authenticated',
  'public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)', 'EXECUTE'); -- true
select has_function_privilege('anon',
  'public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)', 'EXECUTE'); -- false
select prosecdef from pg_proc where oid=
  'public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)'::regprocedure; -- false
select relrowsecurity from pg_class where oid='public.follow_up_history'::regclass; -- true
```

Run the SQL and authenticated browser suites in disposable local/staging infrastructure, including two-company denial and retry-after-commit checks. Never point automated E2E tests at hosted production or fabricate sent messages in customer history. Deploy the reviewed application after the schema is verified. No new environment variables, SMTP/provider keys, Auth redirect configuration or messaging integration are required: customers send externally through their own email/messaging application.

Without the migration, Follow-ups reports history unavailable and disables recording, while other workspace pages remain usable. Draft preparation does not claim that history was checked; it warns the user to review previous contact externally. The app never silently treats a history-query failure as a successful empty-history lookup.

## Recovery

Prefer rolling the application back and pausing new follow-up recording. The schema is additive and compatible with the previous app; leave recorded events and their metadata intact. Do not delete history, drop populated columns, replay historical migrations or reset a database to undo an application release. Record/reconcile the new migration version only after confirming its actual successful execution; any older cloud-history reconciliation remains a separate reviewed operation.
