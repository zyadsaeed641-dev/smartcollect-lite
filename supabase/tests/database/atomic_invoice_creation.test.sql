begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(24);
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-4000-8000-000000000091','authenticated','authenticated','atomic-a@example.invalid'),
 ('00000000-0000-4000-8000-000000000092','authenticated','authenticated','atomic-b@example.invalid');
create temporary table atomic_fixture(key text primary key,value uuid);
grant select,insert on pg_temp.atomic_fixture to authenticated;
create function pg_temp.f(k text) returns uuid language sql as $$ select value from pg_temp.atomic_fixture where key=k $$;
create function pg_temp.payload(n text,c uuid default null) returns jsonb language sql as $$
 select jsonb_build_object('invoice_number',n,'client_id',c,'description','Atomic test','status','sent','currency','GBP','total_amount_minor',12345,'issued_on','2026-01-01','due_on','2026-02-01')
$$;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000091","role":"authenticated"}';
insert into pg_temp.atomic_fixture values('a',public.create_company('Atomic A'));
-- now() is transaction-stable: make the intended first membership unambiguous.
reset role;
update public.company_memberships set created_at=now()-interval '1 minute'
  where company_id=pg_temp.f('a') and user_id='00000000-0000-4000-8000-000000000091';
set local role authenticated;

select lives_ok($q$insert into pg_temp.atomic_fixture select 'invoice',r.id from public.create_invoice_with_client('90000000-0000-4000-8000-000000000001',pg_temp.payload('INV-0001'),'{"name":"Inline client","billing_email":"billing@example.invalid"}',true) r$q$,'transaction creates invoice and client');
select is((select count(*) from public.clients),1::bigint,'one client exists');
select is((select count(*) from public.invoices),1::bigint,'one invoice exists');
select is((select company_id from public.invoices where id=pg_temp.f('invoice')),pg_temp.f('a'),'company is derived from membership');
select is((select created_by from public.invoices where id=pg_temp.f('invoice')),'00000000-0000-4000-8000-000000000091'::uuid,'auth.uid records author');
select is((select id from public.create_invoice_with_client('90000000-0000-4000-8000-000000000001',pg_temp.payload('INV-0001'),'{"name":"Inline client","billing_email":"billing@example.invalid"}',true)),pg_temp.f('invoice'),'identical retry returns same invoice');
select is((select count(*) from public.clients),1::bigint,'retry does not duplicate client');
select throws_ok($q$select * from public.create_invoice_with_client('90000000-0000-4000-8000-000000000001',pg_temp.payload('DIFFERENT'),'{"name":"Inline client"}',true)$q$,'22023',null,'changed retry is rejected');
select throws_ok($q$select * from public.create_invoice_with_client('90000000-0000-4000-8000-000000000002',pg_temp.payload('INV-0001'),'{"name":"Rolled back client"}',false)$q$,'23505',null,'manual duplicate number fails');
select is((select count(*) from public.clients),1::bigint,'invoice failure rolls back inline client');
select is((select invoice_number from public.create_invoice_with_client('90000000-0000-4000-8000-000000000003',pg_temp.payload('INV-0001'),'{"name":"Second client"}',true)),'INV-0002','automatic collision chooses next number');
select throws_ok($q$select * from public.create_invoice_with_client('90000000-0000-4000-8000-000000000004',pg_temp.payload('BAD')||'{"total_amount_minor":-1}', '{"name":"Bad client"}',false)$q$,'22023',null,'negative amount rejected');
select is((select count(*) from public.clients),2::bigint,'validation does not persist a client');
select throws_ok($q$update public.invoices set creation_request_id=gen_random_uuid()$q$,'42501',null,'request key cannot be overwritten');
select throws_ok($q$update public.invoices set creation_request_fingerprint=repeat('a',64)$q$,'42501',null,'request fingerprint cannot be overwritten');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000092","role":"authenticated"}';
insert into pg_temp.atomic_fixture values('b',public.create_company('Atomic B'));
insert into public.clients(company_id,name) values(pg_temp.f('b'),'Private B client');
insert into pg_temp.atomic_fixture select 'b-client',id from public.clients where company_id=pg_temp.f('b');
select is((select count(*) from public.invoices),0::bigint,'B cannot read A creation');
select throws_ok($q$select * from public.create_invoice_with_client('90000000-0000-4000-8000-000000000010',pg_temp.payload('OTHER',(select client_id from public.invoices where id=pg_temp.f('invoice'))),null,false)$q$,'42501',null,'unavailable foreign client is denied');
select lives_ok($q$select public.add_company_member(pg_temp.f('b'),'00000000-0000-4000-8000-000000000091')$q$,'A can be legitimately invited to B');
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000091","role":"authenticated"}';
select throws_ok($q$select * from public.create_invoice_with_client('90000000-0000-4000-8000-000000000011',pg_temp.payload('CROSS',pg_temp.f('b-client')),null,false)$q$,'42501',null,'dual member cannot select B client from active A');
select lives_ok($q$select * from public.create_invoice_with_client('90000000-0000-4000-8000-000000000012',pg_temp.payload('OWN')||jsonb_build_object('company_id',pg_temp.f('b'),'created_by','00000000-0000-4000-8000-000000000092'),'{"name":"Own A client"}',false)$q$,'forged selectors do not prevent own-company creation');
select is((select company_id from public.invoices where invoice_number='OWN'),pg_temp.f('a'),'forged company selector is ignored');
select is((select count(*) from public.invoices where company_id=pg_temp.f('b')),0::bigint,'no invoice was written to B');
reset role;
set local role anon;
select throws_ok($q$select * from public.create_invoice_with_client('90000000-0000-4000-8000-000000000019',pg_temp.payload('ANON'),'{"name":"Anonymous"}',false)$q$,'42501',null,'anonymous callers cannot execute RPC');
reset role;
select is((select prosecdef from pg_proc where oid='public.create_invoice_with_client(uuid,jsonb,jsonb,boolean)'::regprocedure),false,'RPC is security invoker and retains RLS');
select * from finish();
rollback;
