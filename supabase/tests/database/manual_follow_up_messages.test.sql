begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
select has_index('public','follow_up_history','follow_up_history_company_recorded_idx','invoice history cursor has a company-scoped recorded-time index');
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-4000-8000-000000000191','authenticated','authenticated','follow-a@example.invalid'),
 ('00000000-0000-4000-8000-000000000192','authenticated','authenticated','follow-b@example.invalid'),
 ('00000000-0000-4000-8000-000000000193','authenticated','authenticated','follow-c@example.invalid');
create temporary table follow_fixture(key text primary key,value uuid);
grant select,insert on pg_temp.follow_fixture to authenticated;
create function pg_temp.ff(k text) returns uuid language sql as $$select value from pg_temp.follow_fixture where key=k$$;
create temporary table follow_snapshot(value text);
grant select,insert on pg_temp.follow_snapshot to authenticated;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000191","role":"authenticated"}';
insert into pg_temp.follow_fixture values('a',public.create_company('Reminder A'));
insert into public.clients(company_id,name) values(pg_temp.ff('a'),'A customer');
insert into pg_temp.follow_fixture select 'a-client',id from public.clients where company_id=pg_temp.ff('a');
insert into public.invoices(company_id,client_id,invoice_number,status,currency,total_amount_minor,paid_amount_minor,paid_at,issued_on,due_on) values
 (pg_temp.ff('a'),pg_temp.ff('a-client'),'SENT','sent','GBP',10000,2000,null,'2026-01-01','2026-02-01'),
 (pg_temp.ff('a'),pg_temp.ff('a-client'),'PAID','paid','GBP',10000,10000,now(),'2026-01-01','2026-02-01'),
 (pg_temp.ff('a'),pg_temp.ff('a-client'),'DRAFT','draft','GBP',10000,0,null,'2026-01-01','2026-02-01'),
 (pg_temp.ff('a'),pg_temp.ff('a-client'),'VOID','void','GBP',10000,0,null,'2026-01-01','2026-02-01');
insert into pg_temp.follow_fixture select invoice_number,id from public.invoices where company_id=pg_temp.ff('a');
insert into public.follow_up_history(company_id,invoice_id,channel,note) values(pg_temp.ff('a'),pg_temp.ff('SENT'),'manual','Legacy note stays intact');
insert into pg_temp.follow_snapshot select row_to_json(i)::text from public.invoices i where id=pg_temp.ff('SENT');
select lives_ok($q$insert into pg_temp.follow_fixture select 'record',id from public.record_manual_follow_up('91000000-0000-4000-8000-000000000001',pg_temp.ff('SENT'),now(),'Edited subject',E'Hello O’Neil,\n\nThe remaining balance is £80.00. <b>Plain text</b>','email',true)$q$,'confirmed manual message is recorded');
select is((select count(*) from public.follow_up_history where request_id is not null),1::bigint,'exactly one typed reminder');
select is((select subject from public.follow_up_history where id=pg_temp.ff('record')),'Edited subject','exact subject retained');
select is((select note from public.follow_up_history where id=pg_temp.ff('record')),E'Hello O’Neil,\n\nThe remaining balance is £80.00. <b>Plain text</b>','exact Unicode body retained');
select is((select recorded_by from public.follow_up_history where id=pg_temp.ff('record')),'00000000-0000-4000-8000-000000000191'::uuid,'actor is Auth identity');
select is((select recorded_at from public.follow_up_history where id=pg_temp.ff('record')),now(),'recording timestamp is server time');
select is((select occurred_at from public.follow_up_history where id=pg_temp.ff('record')),now(),'new event occurrence is server time');
select is((select outcome::text from public.follow_up_history where id=pg_temp.ff('record')),'sent','record reflects explicit sent confirmation');
select is((select channel::text from public.follow_up_history where id=pg_temp.ff('record')),'email','channel retained');
select is((select row_to_json(i)::text from public.invoices i where id=pg_temp.ff('SENT')),(select value from pg_temp.follow_snapshot),'recording does not modify invoice/payment fields or timestamps');
select is((select id from public.record_manual_follow_up('91000000-0000-4000-8000-000000000001',pg_temp.ff('SENT'),now(),'Edited subject',E'Hello O’Neil,\n\nThe remaining balance is £80.00. <b>Plain text</b>','email',true)),pg_temp.ff('record'),'same request replay returns same record');
select is((select count(*) from public.follow_up_history where request_id is not null),1::bigint,'replay does not duplicate history');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000001',pg_temp.ff('SENT'),now(),'Changed','Changed body','email',true)$q$,'22023',null,'retry cannot silently change message');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),'Subject','Body','email',false)$q$,'22023',null,'confirmation is mandatory');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),'Subject','Body','email',null)$q$,'22023',null,'null confirmation denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now()-interval '1 day','Subject','Body','email',true)$q$,'SC001',null,'stale invoice version denied');
select throws_ok($q$select * from public.record_manual_follow_up(null,pg_temp.ff('SENT'),now(),'Subject','Body','email',true)$q$,'22023',null,'missing retry key denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),repeat('a',201),'Body','email',true)$q$,'22023',null,'long subject denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),E'Bad\nSubject','Body','email',true)$q$,'22023',null,'subject header injection denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),'Subject',repeat('a',10001),'email',true)$q$,'22023',null,'long body denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),'Subject',E' \n\t ','email',true)$q$,'22023',null,'whitespace-only body denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),'Subject','Bad'||chr(1),'email',true)$q$,'22023',null,'unsupported body controls denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('SENT'),now(),'Subject','Body','phone',true)$q$,'22023',null,'only supported manual message channels accepted');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('PAID'),now(),'Subject','Body','email',true)$q$,'SC001',null,'new reminder for paid invoice denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('DRAFT'),now(),'Subject','Body','email',true)$q$,'SC001',null,'new reminder for draft denied');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000002',pg_temp.ff('VOID'),now(),'Subject','Body','email',true)$q$,'SC001',null,'new reminder for void denied');
-- An otherwise valid same-company record must NOT bypass confirmation/version.
select ok(not has_column_privilege('authenticated','public.follow_up_history','subject','INSERT'),'API cannot insert subject');
select ok(not has_column_privilege('authenticated','public.follow_up_history','request_id','INSERT'),'API cannot insert a confirmation key');
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note,subject,request_id) values(pg_temp.ff('a'),pg_temp.ff('SENT'),'email','sent','Body','Fake confirmed','91000000-0000-4000-8000-000000000003')$q$,'42501',null,'direct valid typed INSERT cannot bypass confirmation or version checks');
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note) values(pg_temp.ff('a'),pg_temp.ff('SENT'),'email','sent','Fake legacy sent')$q$,'42501',null,'null metadata cannot disguise a new sent confirmation as legacy');
select throws_ok($q$set local role smartcollect_follow_up_writer$q$,'42501',null,'authenticated cannot assume the RPC owner role');
select lives_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note) values(pg_temp.ff('a'),pg_temp.ff('DRAFT'),'phone','failed','Legitimate legacy failed attempt')$q$,'legacy failed-attempt logging is preserved');
-- Even accidental re-granting of metadata columns cannot defeat the trigger.
reset role;
grant insert(subject,request_id) on public.follow_up_history to authenticated;
set local role authenticated;
set local app.confirmed='true';
set local app.invoice_version='2026-01-01';
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note,subject,request_id) values(pg_temp.ff('a'),pg_temp.ff('SENT'),'email','sent','Body','Spoofed flags','91000000-0000-4000-8000-000000000003')$q$,'42501',null,'caller-controlled flags and broadened grants cannot impersonate the controlled path');
reset role;
revoke insert(subject,request_id) on public.follow_up_history from authenticated;
set local role authenticated;
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note,subject,request_id,occurred_at) values(pg_temp.ff('a'),pg_temp.ff('SENT'),'email','sent','Body','Subject','91000000-0000-4000-8000-000000000003',now()-interval '1 day')$q$,'42501',null,'direct typed insert cannot forge occurrence time');
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note,subject,request_id,recorded_at) values(pg_temp.ff('a'),pg_temp.ff('SENT'),'email','sent','Body','Subject','91000000-0000-4000-8000-000000000003',now()-interval '1 day')$q$,'42501',null,'recorded timestamp column remains inaccessible');
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note,subject,request_id,recorded_by) values(pg_temp.ff('a'),pg_temp.ff('SENT'),'email','sent','Body','Subject','91000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000192')$q$,'42501',null,'actor cannot be forged');
select throws_ok($q$update public.follow_up_history set subject='Rewrite' where id=pg_temp.ff('record')$q$,'42501',null,'confirmed history remains append only');
select throws_ok($q$delete from public.follow_up_history where id=pg_temp.ff('record')$q$,'42501',null,'history deletion denied');
update public.invoices set status='paid',paid_amount_minor=10000,paid_at=now() where id=pg_temp.ff('SENT');
select is((select id from public.record_manual_follow_up('91000000-0000-4000-8000-000000000001',pg_temp.ff('SENT'),now(),'Edited subject',E'Hello O’Neil,\n\nThe remaining balance is £80.00. <b>Plain text</b>','email',true)),pg_temp.ff('record'),'lost-response replay still recovers original record after payment');
select is((select count(*) from public.follow_up_history where invoice_id=pg_temp.ff('SENT')),2::bigint,'paid invoice retains legacy and confirmed history');
select is((select note from public.follow_up_history where invoice_id=pg_temp.ff('SENT') and request_id is null),'Legacy note stays intact','legacy record not rewritten');
reset role;
update public.company_memberships set created_at=now()-interval '1 minute' where company_id=pg_temp.ff('a');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000192","role":"authenticated"}';
insert into pg_temp.follow_fixture values('b',public.create_company('Reminder B'));
insert into public.clients(company_id,name) values(pg_temp.ff('b'),'B customer');
insert into public.invoices(company_id,client_id,invoice_number,status,currency,total_amount_minor,issued_on,due_on)
 select pg_temp.ff('b'),id,'B-SENT','sent','USD',10000,'2026-01-01','2026-02-01' from public.clients where company_id=pg_temp.ff('b');
insert into pg_temp.follow_fixture select 'b-invoice',id from public.invoices where company_id=pg_temp.ff('b');
select is((select count(*) from public.follow_up_history),0::bigint,'B cannot read A message history');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000004',pg_temp.ff('SENT'),now(),'Stolen','Body','email',true)$q$,'42501',null,'B cannot record against A invoice ID');
select lives_ok($q$select public.add_company_member(pg_temp.ff('b'),'00000000-0000-4000-8000-000000000191')$q$,'legitimate second membership can be added');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000191","role":"authenticated"}';
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000004',pg_temp.ff('b-invoice'),now(),'Cross-active','Body','email',true)$q$,'42501',null,'dual member cannot use other-company invoice from active A');
select throws_ok($q$insert into public.follow_up_history(company_id,invoice_id,channel,outcome,note,subject,request_id) values(pg_temp.ff('b'),pg_temp.ff('b-invoice'),'email','sent','Body','Cross-active','91000000-0000-4000-8000-000000000004')$q$,'42501',null,'direct typed insert also enforces active company for dual members');
select is((select count(*) from public.follow_up_history where company_id=pg_temp.ff('b')),0::bigint,'failed forged writes leave B unchanged');
select lives_ok($q$select public.add_company_member(pg_temp.ff('a'),'00000000-0000-4000-8000-000000000193')$q$,'owner can add a real team member');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000193","role":"authenticated"}';
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000001',pg_temp.ff('SENT'),now(),'Edited subject',E'Hello O’Neil,\n\nThe remaining balance is £80.00. <b>Plain text</b>','email',true)$q$,'22023',null,'another actor cannot replay a teammate’s confirmation as their own');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000191","role":"authenticated"}';
select lives_ok($q$select public.remove_company_member(pg_temp.ff('a'),'00000000-0000-4000-8000-000000000193')$q$,'owner can revoke the team member');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000193","role":"authenticated"}';
select is((select count(*) from public.follow_up_history),0::bigint,'removed member cannot read history with their old JWT');
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000004',pg_temp.ff('b-invoice'),now(),'Outsider','Body','email',true)$q$,'42501',null,'removed member cannot append with their old JWT');
reset role;
set local role anon;
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000004',pg_temp.ff('b-invoice'),now(),'Anonymous','Body','email',true)$q$,'42501',null,'anonymous RPC denied');
select throws_ok($q$select * from public.follow_up_history$q$,'42501',null,'anonymous history reads denied');
reset role;
select ok((select prosecdef and pg_get_userbyid(proowner)='smartcollect_follow_up_writer'
  and 'search_path=""'=any(proconfig) and 'row_security=on'=any(proconfig)
  from pg_proc where oid='public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)'::regprocedure),
  'RPC uses only the dedicated RLS-bound owner, empty search path and forced row security');
select ok((select not rolcanlogin and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication
  from pg_roles where rolname='smartcollect_follow_up_writer'),'writer has no login, superuser, bypass or role-management powers');
select ok(not exists(select 1 from pg_class where relname in ('company_memberships','invoices','follow_up_history') and relowner='smartcollect_follow_up_writer'::regrole),'writer owns no application table');
select ok(not pg_has_role('authenticated','smartcollect_follow_up_writer','MEMBER') and not pg_has_role('anon','smartcollect_follow_up_writer','MEMBER') and not pg_has_role('authenticator','smartcollect_follow_up_writer','MEMBER') and not pg_has_role('service_role','smartcollect_follow_up_writer','MEMBER'),'API roles cannot inherit or SET ROLE to the writer');
select ok(not pg_has_role('smartcollect_follow_up_writer','authenticated','MEMBER'),'writer cannot inherit broad authenticated policies or privileges');
select ok(not has_schema_privilege('smartcollect_follow_up_writer','public','CREATE'),'writer cannot create or replace public functions');
select ok(not has_column_privilege('smartcollect_follow_up_writer','public.invoices','paid_at','UPDATE')
  and not has_column_privilege('smartcollect_follow_up_writer','public.invoices','paid_amount_minor','UPDATE')
  and not has_column_privilege('smartcollect_follow_up_writer','public.invoices','status','UPDATE'),'writer cannot update payment or invoice status fields');
select ok(not has_table_privilege('smartcollect_follow_up_writer','public.follow_up_history','UPDATE')
  and not has_table_privilege('smartcollect_follow_up_writer','public.follow_up_history','DELETE'),'writer cannot change or delete history');
select ok(not has_column_privilege('smartcollect_follow_up_writer','public.follow_up_history','recorded_at','INSERT')
  and not has_column_privilege('smartcollect_follow_up_writer','public.follow_up_history','recorded_by','INSERT')
  and not has_column_privilege('smartcollect_follow_up_writer','public.follow_up_history','occurred_at','INSERT'),'writer cannot override server audit defaults');
select is((select count(*) from pg_policies where 'smartcollect_follow_up_writer'=any(roles)),5::bigint,'dedicated writer policies cover membership, invoice locks and history');
select ok(not has_function_privilege('anon','public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)','EXECUTE'),'anonymous RPC execution remains denied');

select is((select relrowsecurity from pg_class where oid='public.follow_up_history'::regclass),true,'history RLS remains enabled');
select ok((select not prosecdef and prosqlbody is not null and 'search_path=""'=any(proconfig)
  from pg_proc where oid='private.follow_up_actor()'::regprocedure),'Auth identity bridge is parsed SQL and security invoker, with no elevated access');
select ok(not has_function_privilege('authenticated','private.follow_up_actor()','EXECUTE')
  and not has_function_privilege('anon','private.follow_up_actor()','EXECUTE'),'private identity bridge is not callable by API roles');
set local role authenticated;
set local request.jwt.claims='{"role":"authenticated"}';
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000004',pg_temp.ff('SENT'),now(),'No identity','Body','email',true)$q$,'42501',null,'authenticated role without a real Auth subject cannot record');
reset role;
-- A restrictive writer-only policy simulates a future RLS denial. A broad
-- postgres-owned definer would bypass it and make this assertion fail.
create policy follow_up_test_deny_writer on public.invoices as restrictive
  for select to smartcollect_follow_up_writer using(false);
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000191","role":"authenticated"}';
select throws_ok($q$select * from public.record_manual_follow_up('91000000-0000-4000-8000-000000000001',pg_temp.ff('SENT'),now(),'Edited subject',E'Hello O’Neil,\n\nThe remaining balance is £80.00. <b>Plain text</b>','email',true)$q$,'42501',null,'RPC cannot bypass a restrictive RLS policy even on a committed retry');
reset role;
drop policy follow_up_test_deny_writer on public.invoices;
select * from finish();
rollback;
