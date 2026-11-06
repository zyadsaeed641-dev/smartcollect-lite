-- Synthetic legacy data BEFORE the PR #14 migration, never customer data.
begin;
insert into auth.users(id,aud,role,email) values
 ('f0000000-0000-4000-8000-000000000001','authenticated','authenticated','rehearsal-a@example.invalid'),
 ('f0000000-0000-4000-8000-000000000002','authenticated','authenticated','rehearsal-b@example.invalid');
insert into public.companies(id,name,owner_user_id) values
 ('c1000000-0000-4000-8000-000000000001','Rehearsal A','f0000000-0000-4000-8000-000000000001'),
 ('c1000000-0000-4000-8000-000000000002','Rehearsal B','f0000000-0000-4000-8000-000000000002');
insert into public.company_memberships(company_id,user_id) values
 ('c1000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000001'),
 ('c1000000-0000-4000-8000-000000000002','f0000000-0000-4000-8000-000000000002');
insert into public.clients(id,company_id,name) values
 ('c2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','Synthetic Client A'),
 ('c2000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000002','Synthetic Client B');
insert into public.invoices(id,company_id,client_id,invoice_number,status,currency,total_amount_minor,paid_amount_minor,paid_at,issued_on,due_on,updated_at) values
 ('d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','c2000000-0000-4000-8000-000000000001','REHEARSAL-PARTIAL','sent','GBP',10000,2000,null,'2026-01-01','2026-02-01','2026-01-01T12:00:00Z'),
 ('d1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000002','c2000000-0000-4000-8000-000000000002','REHEARSAL-PAID','paid','USD',15000,15000,'2026-02-02T10:00:00Z','2026-01-01','2026-02-01','2026-01-01T12:00:00Z');
insert into public.follow_up_history(id,company_id,invoice_id,channel,outcome,note,recorded_by,recorded_at,occurred_at) values
 ('e1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','email','sent','Existing synthetic sent history','f0000000-0000-4000-8000-000000000001','2026-01-02T10:00:00Z','2026-01-02T09:00:00Z'),
 ('e1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000002','phone','failed','Existing synthetic failed history','f0000000-0000-4000-8000-000000000002','2026-01-02T10:00:00Z','2026-01-02T09:00:00Z');
create function rehearsal.snapshot() returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object(
  'companies',(select jsonb_agg(to_jsonb(t) order by id) from public.companies t),
  'memberships',(select jsonb_agg(to_jsonb(t) order by id) from public.company_memberships t),
  'clients',(select jsonb_agg(to_jsonb(t) order by id) from public.clients t),
  'invoices',(select jsonb_agg(to_jsonb(t) order by id) from public.invoices t),
  'history',(select jsonb_agg(to_jsonb(t)-'subject'-'request_id' order by id) from public.follow_up_history t));
$$;
revoke all on function rehearsal.snapshot() from public;
create table rehearsal.before_proposal as select rehearsal.snapshot() as data;
commit;
