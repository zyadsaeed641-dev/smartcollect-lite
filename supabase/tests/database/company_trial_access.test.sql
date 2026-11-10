-- Disposable local database only. All fixtures roll back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
set local request.jwt.claim.sub = '';
set local request.jwt.claims = '{}';
select no_plan();
insert into auth.users (id, aud, role, email) values
 ('00000000-0000-4000-8000-000000000011','authenticated','authenticated','trial-a@example.invalid'),
 ('00000000-0000-4000-8000-000000000012','authenticated','authenticated','trial-b@example.invalid');
create temporary table trial_fixtures (key text primary key, id uuid not null);
grant select, insert on pg_temp.trial_fixtures to authenticated;
create function pg_temp.trial_id(text) returns uuid language sql as
 $$select id from pg_temp.trial_fixtures where key=$1$$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000011","role":"authenticated"}';
select lives_ok($q$insert into pg_temp.trial_fixtures values ('a',public.create_company('Trial A'))$q$,'onboarding provisions trial atomically');
select is((select trial_ends_at-trial_started_at from public.company_access where company_id=pg_temp.trial_id('a')), interval '7 days','exactly seven days');
select is((select can_write from public.get_company_access(pg_temp.trial_id('a'))),true,'trial is writable');
select is((select days_remaining from public.get_company_access(pg_temp.trial_id('a'))),7,'new trial shows seven days');
select lives_ok($q$insert into pg_temp.trial_fixtures values ('second',public.create_company('Second active workspace'))$q$,'same owner may create another workspace during trial');
select is((select trial_ends_at from public.company_access where company_id=pg_temp.trial_id('second')),(select trial_ends_at from public.company_access where company_id=pg_temp.trial_id('a')),'another company cannot restart owner trial clock');
select throws_ok($q$update public.company_access set paid_until='2099-01-01'$q$,'42501',null,'customer cannot activate paid access');
select throws_ok($q$update public.company_access set trial_ends_at='2099-01-01'$q$,'42501',null,'customer cannot extend trial');
select throws_ok($q$delete from public.company_access$q$,'42501',null,'customer cannot delete entitlement');
select throws_ok($q$select * from private.owner_trial_claims$q$,'42501',null,'owner trial claims are private');
select throws_ok($q$select * from private.company_access_audit$q$,'42501',null,'billing audit is private');
select lives_ok($q$insert into public.clients(company_id,name) values(pg_temp.trial_id('a'),'Trial client')$q$,'active trial allows direct API writes');
reset role;
insert into pg_temp.trial_fixtures select 'client',id from public.clients where company_id=pg_temp.trial_id('a');
insert into public.invoices(company_id,client_id,invoice_number,currency,total_amount_minor,issued_on,due_on)
 values(pg_temp.trial_id('a'),pg_temp.trial_id('client'),'TRIAL-1','GBP',1000,current_date,current_date);
insert into pg_temp.trial_fixtures select 'invoice',id from public.invoices where company_id=pg_temp.trial_id('a');
update private.owner_trial_claims set started_at=statement_timestamp()-interval '8 days',ends_at=statement_timestamp()-interval '1 day'
 where user_id='00000000-0000-4000-8000-000000000011';
update public.company_access set trial_started_at=statement_timestamp()-interval '8 days',trial_ends_at=statement_timestamp()-interval '1 day'
 where company_id in (pg_temp.trial_id('a'),pg_temp.trial_id('second'));
set local role authenticated;
select is((select can_write from public.get_company_access(pg_temp.trial_id('a'))),false,'expired trial is read-only');
select is((select access_state from public.get_company_access(pg_temp.trial_id('a'))),'expired','expired status is server-derived');
select is((select count(*) from public.clients where company_id=pg_temp.trial_id('a')),1::bigint,'expired clients remain readable/exportable');
select is((select count(*) from public.invoices where company_id=pg_temp.trial_id('a')),1::bigint,'expired invoices remain readable/exportable');
select throws_ok($q$insert into public.clients(company_id,name) values(pg_temp.trial_id('a'),'Blocked')$q$,'42501',null,'expired direct insert denied');
select throws_ok($q$update public.clients set name='Blocked' where id=pg_temp.trial_id('client')$q$,'42501',null,'expired update denied');
select throws_ok($q$update public.invoices set description='Blocked' where id=pg_temp.trial_id('invoice')$q$,'42501',null,'expired invoice edit denied');
select throws_ok($q$update public.companies set name='Blocked' where id=pg_temp.trial_id('a')$q$,'42501',null,'expired company update denied');
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,note) values(pg_temp.trial_id('a'),pg_temp.trial_id('invoice'),'manual','Blocked')$q$,'42501',null,'expired follow-up insertion denied');
select throws_ok($q$select public.add_company_member(pg_temp.trial_id('a'),'00000000-0000-4000-8000-000000000012')$q$,'42501',null,'SECURITY DEFINER membership RPC cannot bypass expiry');
select throws_ok($q$select * from public.create_invoice_with_client(gen_random_uuid(),jsonb_build_object('invoice_number','TRIAL-2','status','draft','currency','GBP','total_amount_minor',1000,'issued_on',current_date,'due_on',current_date),jsonb_build_object('name','Blocked RPC client'))$q$,'42501',null,'atomic creation RPC cannot bypass expiry');
select is((select count(*) from public.clients where company_id=pg_temp.trial_id('a')),1::bigint,'failed RPC leaves no partial client');
select throws_ok($q$select public.create_company('Another expired workspace')$q$,'42501',null,'new company cannot reset expired owner trial');
select is((select count(*) from public.companies),2::bigint,'failed expired onboarding leaves no partial company');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000012","role":"authenticated"}';
select is((select count(*) from public.company_access where company_id=pg_temp.trial_id('a')),0::bigint,'other tenant cannot see entitlements');
select is((select count(*) from public.get_company_access(pg_temp.trial_id('a'))),0::bigint,'RPC does not leak other tenant access');
set local role anon;
select throws_ok($q$select * from public.company_access$q$,'42501',null,'anonymous cannot read entitlements');
select throws_ok($q$select * from public.get_company_access('00000000-0000-4000-8000-000000000001')$q$,'42501',null,'anonymous cannot execute access RPC');
reset role;
update public.company_access set paid_until=statement_timestamp()+interval '30 days' where company_id=pg_temp.trial_id('a');
select ok(exists(select 1 from private.company_access_audit where company_id=pg_temp.trial_id('a') and new_access->>'paid_until' is not null),'manual activation is audited');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000011","role":"authenticated"}';
select is((select access_state from public.get_company_access(pg_temp.trial_id('a'))),'active','admin activation reopens access');
select lives_ok($q$update public.clients set name='Activated' where id=pg_temp.trial_id('client')$q$,'activated subscription permits updates');
reset role;
update public.company_access set paid_until=statement_timestamp()-interval '1 second' where company_id=pg_temp.trial_id('a');
set local role authenticated;
select throws_ok($q$update public.clients set name='Blocked again' where id=pg_temp.trial_id('client')$q$,'42501',null,'expired paid access becomes read-only again');
reset role;
select * from finish();
rollback;
