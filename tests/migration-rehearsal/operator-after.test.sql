begin;
set local search_path=public,extensions;
select plan(24);
select is(session_user::text,'smartcollect_rehearsal_operator','same bounded login verifies the completed migration');
select is(current_user::text,session_user::text,'postflight has no hidden superuser session');
select ok(not (select rolsuper from pg_roles where rolname=current_user),'operator remains NOSUPERUSER');
select ok((select count(*)=1 and bool_and(roleid='smartcollect_follow_up_writer'::regrole
  and grantor='supabase_admin'::regrole and admin_option and not inherit_option and not set_option)
  from pg_auth_members where member=(current_user::regrole)::oid),
  'only PostgreSQL 17 creator ADMIN remains; temporary SET/INHERIT grant was revoked');
select is((select count(*) from pg_class where oid in ('public.companies'::regclass,'public.company_memberships'::regclass,'public.clients'::regclass,'public.invoices'::regclass,'public.follow_up_history'::regclass) and relowner=(current_user::regrole)::oid),5::bigint,'baseline tables are owned by the non-superuser execution role');
select is((select count(*) from pg_class where oid in ('public.companies'::regclass,'public.company_memberships'::regclass,'public.clients'::regclass,'public.invoices'::regclass,'public.follow_up_history'::regclass) and relrowsecurity),5::bigint,'every application table retains RLS');
select ok((select prosecdef and proowner=(current_user::regrole)::oid from pg_proc where oid='public.create_company(text,text)'::regprocedure),'onboarding owner is the bounded BYPASSRLS migration operator');
select ok((select prosecdef and pg_get_userbyid(proowner)='smartcollect_follow_up_writer' and 'row_security=on'=any(proconfig) and 'search_path=""'=any(proconfig) from pg_proc where oid='public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)'::regprocedure),'actual RPC ownership transfer and pinned RLS/search path succeeded');
select ok((select not rolcanlogin and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication and not rolinherit from pg_roles where rolname='smartcollect_follow_up_writer'),'writer retains all seven restricted attributes');
select is((select count(*) from pg_auth_members where member='smartcollect_follow_up_writer'::regrole),0::bigint,'writer inherits no other role');
select ok(not pg_has_role('authenticated','smartcollect_follow_up_writer','MEMBER') and not pg_has_role('anon','smartcollect_follow_up_writer','MEMBER') and not pg_has_role('authenticator','smartcollect_follow_up_writer','MEMBER') and not pg_has_role('service_role','smartcollect_follow_up_writer','MEMBER'),'API roles cannot assume the writer');
select ok(not exists(select 1 from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p') and relowner='smartcollect_follow_up_writer'::regrole),'writer owns no application table');
select ok(not has_schema_privilege('smartcollect_follow_up_writer','public','CREATE'),'temporary writer CREATE privilege was revoked');
select ok(not has_schema_privilege('smartcollect_follow_up_writer','auth','USAGE'),'migration did not delegate managed Auth schema access');
select ok(has_function_privilege('smartcollect_follow_up_writer','auth.uid()','EXECUTE'),'writer can execute the existing Auth function through the parsed bridge');
select ok((select not prosecdef and prosqlbody is not null and proowner=(current_user::regrole)::oid from pg_proc where oid='private.follow_up_actor()'::regprocedure),'Auth bridge is parsed invoker SQL owned by the bounded operator');
select is((select count(*) from pg_policies where 'smartcollect_follow_up_writer'=any(roles)),5::bigint,'writer has exactly the five reviewed RLS policies');
select ok(not has_column_privilege('authenticated','public.follow_up_history','subject','INSERT') and not has_column_privilege('authenticated','public.follow_up_history','request_id','INSERT'),'API metadata INSERT privileges remain revoked');
select ok(not has_column_privilege('smartcollect_follow_up_writer','public.invoices','paid_amount_minor','UPDATE') and not has_column_privilege('smartcollect_follow_up_writer','public.invoices','paid_at','UPDATE') and not has_column_privilege('smartcollect_follow_up_writer','public.invoices','status','UPDATE'),'writer has no financial or status UPDATE privileges');
select ok(not has_table_privilege('smartcollect_follow_up_writer','public.follow_up_history','UPDATE') and not has_table_privilege('smartcollect_follow_up_writer','public.follow_up_history','DELETE'),'writer cannot rewrite or delete history');
select throws_ok('alter function public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean) set search_path=public','42501',null,'operator cannot alter the writer-owned RPC after revoking membership');
select throws_ok('set role smartcollect_follow_up_writer','42501',null,'creator ADMIN alone cannot SET ROLE to writer');
-- The trusted migration administrator can deliberately regrant access. Prove
-- this authority and roll it back; do not mislabel ADMIN as no membership.
select lives_ok('grant smartcollect_follow_up_writer to smartcollect_rehearsal_operator with set true','trusted creator ADMIN can deliberately regrant SET access');
select ok(pg_has_role(current_user,'smartcollect_follow_up_writer','SET'),'administrator authority is explicit rather than hidden in the equivalence claim');
select * from finish();
rollback;
