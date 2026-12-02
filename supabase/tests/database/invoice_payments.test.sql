begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-4000-8000-000000000301','authenticated','authenticated','payment-a@example.invalid'),
 ('00000000-0000-4000-8000-000000000302','authenticated','authenticated','payment-b@example.invalid');
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000301","role":"authenticated"}';
create temporary table payment_company as select public.create_company('Payment test') id;
insert into public.clients(company_id,name) select id,'Payment fixture' from payment_company;
insert into public.invoices(company_id,client_id,invoice_number,status,currency,total_amount_minor,paid_amount_minor,issued_on,due_on)
  select company_id,id,'PAY-1','sent','KWD',10000,1000,'2025-01-01','2025-02-01'
  from public.clients where name='Payment fixture';
create temporary table payment_fixture as select id,company_id,updated_at from invoices where invoice_number='PAY-1';
select lives_ok($$select record_invoice_payment('00000000-0000-4000-8000-000000000331',company_id,id,updated_at,2345,'2025-01-03') from payment_fixture$$,'partial payment records');
select is((select paid_amount_minor from invoices where invoice_number='PAY-1'),3345::bigint,'opening balance preserved');
select is((select status::text from invoices where invoice_number='PAY-1'),'sent','partially paid invoice remains sent');
select lives_ok($$select record_invoice_payment('00000000-0000-4000-8000-000000000331',company_id,id,updated_at,2345,'2025-01-03') from payment_fixture$$,'same request replays');
select is((select count(*) from invoice_payments),1::bigint,'replay creates no extra payment');
select throws_ok($$select record_invoice_payment('00000000-0000-4000-8000-000000000331',company_id,id,updated_at,2346,'2025-01-03') from payment_fixture$$,'22023',null,'changed replay is denied');
select throws_ok($$select record_invoice_payment('00000000-0000-4000-8000-000000000332',company_id,id,updated_at,6656,'2025-01-05') from payment_fixture$$,'22023',null,'overpayment is denied');
select throws_ok($$update invoices set paid_amount_minor=0 where invoice_number='PAY-1'$$,'SC003',null,'direct updates cannot erase history');
select throws_ok($$update invoices set status='paid',paid_at=now(),paid_amount_minor=total_amount_minor where invoice_number='PAY-1'$$,'SC003',null,'direct settlement cannot invent payment history');
select throws_ok($$update invoices set issued_on='2025-01-04' where invoice_number='PAY-1'$$,'SC003',null,'issue date cannot invalidate a payment');
select lives_ok($$select record_invoice_payment('00000000-0000-4000-8000-000000000332',company_id,id,updated_at,6655,'2025-01-05') from payment_fixture$$,'exact settlement records');
select is((select paid_at from invoices where invoice_number='PAY-1'),'2025-01-05T00:00:00Z'::timestamptz,'settlement uses supplied date');
select ok(not has_table_privilege('authenticated','invoice_payments','INSERT'),'direct payment inserts forbidden');
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000302","role":"authenticated"}';
select is((select count(*) from invoice_payments),0::bigint,'foreign payment history hidden');
select throws_ok($$select record_invoice_payment('00000000-0000-4000-8000-000000000333',company_id,id,updated_at,1,'2025-01-04') from payment_fixture$$,'42501',null,'foreign payment RPC denied');
select * from finish();
rollback;
