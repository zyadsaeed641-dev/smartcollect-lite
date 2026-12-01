-- Isolated CLI-created database only. Trusted local bootstrap, not migration execution.
create function pg_temp.bootstrap_rehearsal() returns void
language plpgsql security invoker set search_path='' as $$
declare r pg_catalog.pg_roles%rowtype;
begin
  if session_user <> 'supabase_admin' or not (select rolsuper from pg_catalog.pg_roles where rolname=current_user)
      or current_database()<>'postgres' or to_regclass('public.companies') is not null
      or exists(select 1 from pg_catalog.pg_roles where rolname in ('smartcollect_rehearsal_operator','smartcollect_follow_up_writer')) then
    raise exception 'Rehearsal requires a brand-new disposable local Supabase database';
  end if;
  select * into strict r from pg_catalog.pg_roles where rolname='postgres';
  if r.rolsuper or not r.rolinherit or not r.rolcreaterole or not r.rolcreatedb
      or not r.rolcanlogin or not r.rolreplication or not r.rolbypassrls then
    raise exception 'Unexpected local postgres reference attributes; review the profile rather than widening it';
  end if;
  create role smartcollect_rehearsal_operator login nosuperuser inherit
    createrole createdb replication bypassrls;
end;
$$;
select pg_temp.bootstrap_rehearsal();
alter database postgres owner to smartcollect_rehearsal_operator;
alter schema public owner to smartcollect_rehearsal_operator;
grant usage on schema auth,extensions to smartcollect_rehearsal_operator;
grant references(id) on auth.users to smartcollect_rehearsal_operator;
-- Mirror the measured local postgres public-schema defaults. The application
-- migrations must revoke their own broad API defaults, as on ordinary Supabase.
alter default privileges for role smartcollect_rehearsal_operator in schema public
  grant all on tables to anon,authenticated,service_role;
alter default privileges for role smartcollect_rehearsal_operator in schema public
  grant execute on functions to anon,authenticated,service_role;
alter default privileges for role smartcollect_rehearsal_operator in schema public
  grant all on sequences to anon,authenticated,service_role;
create extension if not exists pgtap with schema extensions;
create schema rehearsal;
revoke all on schema rehearsal from public,anon,authenticated,service_role;
-- Existing pgTAP files need fixture/ownership administration and SET ROLE to
-- API roles. Use Supabase's NOSUPERUSER postgres harness, never session_superuser.
-- This outgoing grant gives the harness application ownership, not vice versa.
grant smartcollect_rehearsal_operator to postgres with inherit true, set true;
