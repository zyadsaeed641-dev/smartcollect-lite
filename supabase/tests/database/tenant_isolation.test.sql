-- Run only after approval, against a disposable local Supabase database.
-- All fixtures and assertions roll back. No real identities or credentials.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
set local request.jwt.claim.sub = '';
select plan(117);

create temporary table fixture_ids (key text primary key, id uuid not null);
grant select, insert on table pg_temp.fixture_ids to authenticated;
grant select on table pg_temp.fixture_ids to anon;
create function pg_temp.fixture_id(p_key text) returns uuid
language sql stable as $$ select id from pg_temp.fixture_ids where key = p_key $$;

insert into auth.users (id, aud, role, email) values
  ('00000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'owner-a@example.invalid'),
  ('00000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'owner-b@example.invalid'),
  ('00000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'member@example.invalid'),
  ('00000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'outsider@example.invalid'),
  ('00000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'dual-member@example.invalid');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';

select lives_ok($sql$insert into pg_temp.fixture_ids values ('a', public.create_company('Company A', 'GBP'))$sql$, 'authenticated user can create a company');

select is((select owner_user_id from public.companies where id = pg_temp.fixture_id('a')), '00000000-0000-4000-8000-000000000001'::uuid, 'onboarding binds ownership to Auth identity');

select is((select count(*) from public.company_memberships where company_id = pg_temp.fixture_id('a') and user_id = '00000000-0000-4000-8000-000000000001'), 1::bigint, 'onboarding creates the owner seat');

select lives_ok($sql$update public.companies set name = 'Company A renamed' where id = pg_temp.fixture_id('a')$sql$, 'owner can edit their company settings');

select is((select name from public.companies where id = pg_temp.fixture_id('a')), 'Company A renamed'::text, 'owner settings update is visible');

select lives_ok($sql$select public.add_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000003')$sql$, 'owner may add an existing registered user');

select is((select public.add_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000003')), (select id from public.company_memberships where company_id = pg_temp.fixture_id('a') and user_id = '00000000-0000-4000-8000-000000000003'), 'adding an existing member is idempotent');

select lives_ok($sql$select public.add_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000005')$sql$, 'owner may grant another membership');

select throws_ok($sql$select public.add_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000099')$sql$, '23503', null, 'unregistered identities cannot become members');

select throws_ok($sql$select public.remove_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000001')$sql$, '42501', null, 'the owner cannot remove the owner seat');

select throws_ok($sql$select public.create_company(' ', 'GBP')$sql$, '23514', null, 'blank companies are rejected');

select throws_ok($sql$select public.create_company('Invalid currency company', 'gbp')$sql$, '23514', null, 'company currency must be an uppercase code');

select is((select count(*) from public.companies), 1::bigint, 'failed onboarding leaves no partial company');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';

select lives_ok($sql$insert into pg_temp.fixture_ids values ('b', public.create_company('Company B', 'EUR'))$sql$, 'another user can independently onboard');

select lives_ok($sql$select public.add_company_member(pg_temp.fixture_id('b'), '00000000-0000-4000-8000-000000000005')$sql$, 'a user may legitimately belong to multiple companies');

reset role;

insert into public.clients (id, company_id, name, created_by)
  values ('10000000-0000-4000-8000-000000000001', pg_temp.fixture_id('a'), 'Shared client name', '00000000-0000-4000-8000-000000000001');
insert into public.invoices (id, company_id, client_id, invoice_number, status,
  currency, total_amount_minor, issued_on, due_on, created_by)
  values ('20000000-0000-4000-8000-000000000001', pg_temp.fixture_id('a'), '10000000-0000-4000-8000-000000000001', 'INV-001', 'sent', 'GBP', 10000,
    '2026-11-01', '2026-11-20', '00000000-0000-4000-8000-000000000001');
insert into public.follow_up_history (id, company_id, invoice_id, channel, note, recorded_by)
  values ('30000000-0000-4000-8000-000000000001', pg_temp.fixture_id('a'), '20000000-0000-4000-8000-000000000001', 'manual', 'Initial manual reminder', '00000000-0000-4000-8000-000000000001');

insert into public.clients (id, company_id, name, created_by)
  values ('10000000-0000-4000-8000-000000000002', pg_temp.fixture_id('b'), 'Shared client name', '00000000-0000-4000-8000-000000000002');
insert into public.invoices (id, company_id, client_id, invoice_number, status,
  currency, total_amount_minor, issued_on, due_on, created_by)
  values ('20000000-0000-4000-8000-000000000002', pg_temp.fixture_id('b'), '10000000-0000-4000-8000-000000000002', 'INV-001', 'sent', 'GBP', 10000,
    '2026-11-01', '2026-11-20', '00000000-0000-4000-8000-000000000002');
insert into public.follow_up_history (id, company_id, invoice_id, channel, note, recorded_by)
  values ('30000000-0000-4000-8000-000000000002', pg_temp.fixture_id('b'), '20000000-0000-4000-8000-000000000002', 'manual', 'Initial manual reminder', '00000000-0000-4000-8000-000000000002');

select is((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('companies','company_memberships','clients','invoices','follow_up_history') and c.relrowsecurity), 5::bigint, 'every exposed application table has RLS enabled');

select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where ((n.nspname = 'private' and p.proname in ('is_company_member', 'is_company_owner'))
    or (n.nspname = 'public' and p.proname in ('create_company', 'add_company_member', 'remove_company_member')))
    and (not p.prosecdef or not coalesce('search_path=""' = any(p.proconfig), false))
), 'all privileged helper and RPC functions fix an empty search path');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*) from public.companies where id = pg_temp.fixture_id('b')), 0::bigint, 'company A cannot read company B companies');

select is((select count(*) from public.company_memberships where company_id = pg_temp.fixture_id('b')), 0::bigint, 'company A cannot read company B company_memberships');

select is((select count(*) from public.clients where id = '10000000-0000-4000-8000-000000000002'), 0::bigint, 'company A cannot read company B clients');

select is((select count(*) from public.invoices where id = '20000000-0000-4000-8000-000000000002'), 0::bigint, 'company A cannot read company B invoices');

select is((select count(*) from public.follow_up_history where id = '30000000-0000-4000-8000-000000000002'), 0::bigint, 'company A cannot read company B follow_up_history');

select results_eq($sql$with changed as (update public.companies set name = 'stolen' where id = pg_temp.fixture_id('b') returning id) select count(*) from changed$sql$, $sql$values (0::bigint)$sql$, 'company A cannot update company B companies');

select results_eq($sql$with changed as (update public.clients set name = 'stolen' where id = '10000000-0000-4000-8000-000000000002' returning id) select count(*) from changed$sql$, $sql$values (0::bigint)$sql$, 'company A cannot update company B clients');

select results_eq($sql$with changed as (update public.invoices set description = 'stolen' where id = '20000000-0000-4000-8000-000000000002' returning id) select count(*) from changed$sql$, $sql$values (0::bigint)$sql$, 'company A cannot update company B invoices');

select throws_ok($sql$delete from public.companies$sql$, '42501', null, 'API deletes are denied for companies');

select throws_ok($sql$delete from public.company_memberships$sql$, '42501', null, 'API deletes are denied for company_memberships');

select throws_ok($sql$delete from public.clients$sql$, '42501', null, 'API deletes are denied for clients');

select throws_ok($sql$delete from public.invoices$sql$, '42501', null, 'API deletes are denied for invoices');

select throws_ok($sql$delete from public.follow_up_history$sql$, '42501', null, 'API deletes are denied for follow_up_history');

select throws_ok($sql$insert into public.clients (company_id, name) values (pg_temp.fixture_id('b'), 'Injected client')$sql$, '42501', null, 'cannot insert clients into another company');

select throws_ok($sql$insert into public.invoices (company_id, client_id, invoice_number, currency, total_amount_minor, due_on) values (pg_temp.fixture_id('b'), '10000000-0000-4000-8000-000000000002', 'ATTACK', 'GBP', 100, current_date)$sql$, '42501', null, 'cannot insert invoices into another company');

select throws_ok($sql$insert into public.follow_up_history (company_id, invoice_id, channel, note) values (pg_temp.fixture_id('b'), '20000000-0000-4000-8000-000000000002', 'manual', 'Injected history')$sql$, '42501', null, 'cannot append history to another company');

select throws_ok($sql$insert into public.companies (name, owner_user_id) values ('Forged company', '00000000-0000-4000-8000-000000000001')$sql$, '42501', null, 'direct company creation cannot bypass onboarding');

select throws_ok($sql$insert into public.company_memberships (company_id, user_id) values (pg_temp.fixture_id('b'), '00000000-0000-4000-8000-000000000001')$sql$, '42501', null, 'direct membership inserts cannot join another company');

select throws_ok($sql$select public.add_company_member(pg_temp.fixture_id('b'), '00000000-0000-4000-8000-000000000001')$sql$, '42501', null, 'an owner cannot add themselves to someone else company');

select throws_ok($sql$select public.remove_company_member(pg_temp.fixture_id('b'), '00000000-0000-4000-8000-000000000002')$sql$, '42501', null, 'an owner cannot remove members from someone else company');

select throws_ok($sql$update public.company_memberships set user_id = '00000000-0000-4000-8000-000000000001' where company_id = pg_temp.fixture_id('b')$sql$, '42501', null, 'direct membership updates are denied');

select throws_ok($sql$update public.companies set owner_user_id = '00000000-0000-4000-8000-000000000004' where id = pg_temp.fixture_id('a')$sql$, '42501', null, 'ownership is immutable through the API');

select throws_ok($sql$insert into public.invoices (company_id, client_id, invoice_number, currency, total_amount_minor, due_on) values (pg_temp.fixture_id('a'), '10000000-0000-4000-8000-000000000002', 'BAD-LINK', 'GBP', 100, current_date)$sql$, '23503', null, 'invoice cannot reference a different company client');

select throws_ok($sql$update public.invoices set client_id = '10000000-0000-4000-8000-000000000002' where id = '20000000-0000-4000-8000-000000000001'$sql$, '23503', null, 'invoice updates cannot attach a foreign client');

select throws_ok($sql$insert into public.follow_up_history (company_id, invoice_id, channel, note) values (pg_temp.fixture_id('a'), '20000000-0000-4000-8000-000000000002', 'manual', 'Bad reference')$sql$, '23503', null, 'history cannot reference a different company invoice');

select throws_ok($sql$insert into public.clients (company_id, name, created_by) values (pg_temp.fixture_id('a'), 'Fake actor', '00000000-0000-4000-8000-000000000002')$sql$, '42501', null, 'client creator cannot be impersonated');

select throws_ok($sql$insert into public.follow_up_history (company_id, invoice_id, channel, note, recorded_by) values (pg_temp.fixture_id('a'), '20000000-0000-4000-8000-000000000001', 'manual', 'Fake actor', '00000000-0000-4000-8000-000000000002')$sql$, '42501', null, 'history recorder cannot be impersonated');

select throws_ok($sql$insert into public.follow_up_history (company_id, invoice_id, channel, note, recorded_at) values (pg_temp.fixture_id('a'), '20000000-0000-4000-8000-000000000001', 'manual', 'Fake timestamp', now() - interval '1 day')$sql$, '42501', null, 'history recording timestamp is server controlled');

select throws_ok($sql$update public.follow_up_history set note = 'Rewritten' where id = '30000000-0000-4000-8000-000000000001'$sql$, '42501', null, 'follow-up history is append only');

select lives_ok($sql$insert into public.follow_up_history (company_id, invoice_id, channel, note) values (pg_temp.fixture_id('a'), '20000000-0000-4000-8000-000000000001', 'phone', 'Called client manually')$sql$, 'member can record their own company follow-up');

select is((select recorded_by from public.follow_up_history where note = 'Called client manually'), '00000000-0000-4000-8000-000000000001'::uuid, 'follow-up recorder defaults to the current Auth user');

select throws_ok($sql$insert into public.follow_up_history (company_id, invoice_id, channel, note, occurred_at) values (pg_temp.fixture_id('a'), '20000000-0000-4000-8000-000000000001', 'manual', 'Future event', now() + interval '1 day')$sql$, '23514', null, 'history cannot claim a future event');

select throws_ok($sql$update public.invoices set total_amount_minor = -1 where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject negative invoice totals');

select throws_ok($sql$update public.invoices set total_amount_minor = 0 where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject zero invoice totals');

select throws_ok($sql$update public.invoices set paid_amount_minor = 10001 where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject overpayments');

select throws_ok($sql$update public.invoices set paid_amount_minor = -1 where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject negative paid amounts');

select throws_ok($sql$update public.invoices set due_on = issued_on - 1 where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject due dates before issue dates');

select throws_ok($sql$update public.invoices set due_on = 'infinity'::date where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject infinite due dates');

select throws_ok($sql$update public.invoices set currency = 'gbp' where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject lowercase currency codes');

select throws_ok($sql$update public.invoices set status = 'paid' where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject paid status without settled amount and payment timestamp');

select throws_ok($sql$update public.invoices set paid_amount_minor = total_amount_minor where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject fully settled invoices without paid status');

select throws_ok($sql$update public.invoices set invoice_number = ' ' where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject blank invoice numbers');

select throws_ok($sql$update public.invoices set invoice_number = ' INV-001 ' where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'reject whitespace variants of invoice numbers');

select throws_ok($sql$update public.invoices set status = 'overdue' where id = '20000000-0000-4000-8000-000000000001'$sql$, '22P02', null, 'overdue is derived rather than a stored lifecycle state');

select lives_ok($sql$update public.invoices set paid_amount_minor = 500 where id = '20000000-0000-4000-8000-000000000001'$sql$, 'partial payments are allowed while sent');

select throws_ok($sql$update public.invoices set status = 'void' where id = '20000000-0000-4000-8000-000000000001'$sql$, '23514', null, 'paid money cannot silently disappear into a void invoice');

select lives_ok($sql$update public.invoices set status = 'paid', paid_amount_minor = total_amount_minor, paid_at = now() where id = '20000000-0000-4000-8000-000000000001'$sql$, 'paid status requires and accepts a settled amount and timestamp');

select lives_ok($sql$insert into public.clients (company_id, name) values (pg_temp.fixture_id('a'), 'Shared client name')$sql$, 'duplicate display names do not collapse client identities');

select lives_ok($sql$insert into public.clients (company_id, name, external_reference) values (pg_temp.fixture_id('a'), 'Imported client', 'EXT-1')$sql$, 'optional external client reference is supported');

select throws_ok($sql$insert into public.clients (company_id, name, external_reference) values (pg_temp.fixture_id('a'), 'Duplicate import', 'EXT-1')$sql$, '23505', null, 'external references are unique within a company');

select throws_ok($sql$insert into public.clients (company_id, name, external_reference) values (pg_temp.fixture_id('a'), 'Whitespace import', ' EXT-1 ')$sql$, '23514', null, 'external references must be canonical');

select throws_ok($sql$insert into public.invoices (company_id, client_id, invoice_number, currency, total_amount_minor, due_on) values (pg_temp.fixture_id('a'), '10000000-0000-4000-8000-000000000001', 'INV-001', 'GBP', 100, current_date)$sql$, '23505', null, 'invoice numbers are unique within a company');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000005","role":"authenticated"}';

select is((select count(*) from public.companies), 2::bigint, 'a legitimately invited multi-company user can read both companies');

select throws_ok($sql$insert into public.invoices (company_id, client_id, invoice_number, currency, total_amount_minor, due_on) values (pg_temp.fixture_id('a'), '10000000-0000-4000-8000-000000000002', 'DUAL-BAD-LINK', 'GBP', 100, current_date)$sql$, '23503', null, 'both memberships still cannot link an invoice to a foreign client');

select throws_ok($sql$insert into public.follow_up_history (company_id, invoice_id, channel, note) values (pg_temp.fixture_id('a'), '20000000-0000-4000-8000-000000000002', 'manual', 'Dual membership bad link')$sql$, '23503', null, 'both memberships still cannot link history to a foreign invoice');

select throws_ok($sql$update public.clients set company_id = pg_temp.fixture_id('b') where id = '10000000-0000-4000-8000-000000000001'$sql$, '42501', null, 'cannot reassign clients between companies even with both memberships');

select throws_ok($sql$update public.invoices set company_id = pg_temp.fixture_id('b') where id = '20000000-0000-4000-8000-000000000001'$sql$, '42501', null, 'cannot reassign invoices between companies even with both memberships');

select throws_ok($sql$update public.follow_up_history set company_id = pg_temp.fixture_id('b') where id = '30000000-0000-4000-8000-000000000001'$sql$, '42501', null, 'cannot reassign follow_up_history between companies even with both memberships');

select throws_ok($sql$update public.companies set id = gen_random_uuid() where id = pg_temp.fixture_id('a')$sql$, '42501', null, 'companies UUIDs cannot be rewritten by API clients');

select throws_ok($sql$update public.clients set id = gen_random_uuid() where id = '10000000-0000-4000-8000-000000000001'$sql$, '42501', null, 'clients UUIDs cannot be rewritten by API clients');

select throws_ok($sql$update public.invoices set id = gen_random_uuid() where id = '20000000-0000-4000-8000-000000000001'$sql$, '42501', null, 'invoices UUIDs cannot be rewritten by API clients');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}';

select is((select count(*) from public.clients where id = '10000000-0000-4000-8000-000000000001'), 1::bigint, 'ordinary member can read their company client');

select lives_ok($sql$update public.clients set name = 'Updated by member' where id = '10000000-0000-4000-8000-000000000001'$sql$, 'ordinary members can manage company client records');

select results_eq($sql$with changed as (update public.companies set name = 'Hijacked' where id = pg_temp.fixture_id('a') returning id) select count(*) from changed$sql$, $sql$values (0::bigint)$sql$, 'ordinary member cannot edit owner company settings');

select throws_ok($sql$select public.add_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000004')$sql$, '42501', null, 'ordinary members cannot invite anyone');

select throws_ok($sql$select public.remove_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000005')$sql$, '42501', null, 'ordinary members cannot remove anyone');

select throws_ok($sql$insert into public.company_memberships (company_id, user_id) values (pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000004')$sql$, '42501', null, 'ordinary members cannot bypass owner admission');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated"}';

select is((select count(*) from public.companies), 0::bigint, 'outsider cannot read any companies');

select is((select count(*) from public.company_memberships), 0::bigint, 'outsider cannot read any company_memberships');

select is((select count(*) from public.clients), 0::bigint, 'outsider cannot read any clients');

select is((select count(*) from public.invoices), 0::bigint, 'outsider cannot read any invoices');

select is((select count(*) from public.follow_up_history), 0::bigint, 'outsider cannot read any follow_up_history');

select throws_ok($sql$select public.add_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000004')$sql$, '42501', null, 'outsider cannot enroll themselves with a known company UUID');

select throws_ok($sql$insert into public.company_memberships (company_id, user_id) values (pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000004')$sql$, '42501', null, 'outsider cannot insert a membership directly');

select throws_ok($sql$insert into public.clients (company_id, name) values (pg_temp.fixture_id('a'), 'Outsider client')$sql$, '42501', null, 'outsider cannot write company data');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is((select count(*) from public.companies where id = pg_temp.fixture_id('a')), 0::bigint, 'company B cannot read company A companies');

select is((select count(*) from public.company_memberships where company_id = pg_temp.fixture_id('a')), 0::bigint, 'company B cannot read company A company_memberships');

select is((select count(*) from public.clients where id = '10000000-0000-4000-8000-000000000001'), 0::bigint, 'company B cannot read company A clients');

select is((select count(*) from public.invoices where id = '20000000-0000-4000-8000-000000000001'), 0::bigint, 'company B cannot read company A invoices');

select is((select count(*) from public.follow_up_history where id = '30000000-0000-4000-8000-000000000001'), 0::bigint, 'company B cannot read company A follow_up_history');

select lives_ok($sql$insert into public.clients (company_id, name, external_reference) values (pg_temp.fixture_id('b'), 'Company B import', 'EXT-1')$sql$, 'external references may be reused in a different company');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';

select lives_ok($sql$select public.remove_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000003')$sql$, 'owner can revoke a non-owner membership');

select lives_ok($sql$select public.remove_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000003')$sql$, 'repeated removal is harmless');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}';

select is((select count(*) from public.companies), 0::bigint, 'removed member loses access to companies without changing JWT');

select is((select count(*) from public.company_memberships), 0::bigint, 'removed member loses access to company_memberships without changing JWT');

select is((select count(*) from public.clients), 0::bigint, 'removed member loses access to clients without changing JWT');

select is((select count(*) from public.invoices), 0::bigint, 'removed member loses access to invoices without changing JWT');

select is((select count(*) from public.follow_up_history), 0::bigint, 'removed member loses access to follow_up_history without changing JWT');

select throws_ok($sql$insert into public.clients (company_id, name) values (pg_temp.fixture_id('a'), 'After removal')$sql$, '42501', null, 'removed member cannot write with their still valid Auth identity');

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok($sql$select * from public.companies$sql$, '42501', null, 'anonymous requests cannot read companies');

select throws_ok($sql$select * from public.company_memberships$sql$, '42501', null, 'anonymous requests cannot read company_memberships');

select throws_ok($sql$select * from public.clients$sql$, '42501', null, 'anonymous requests cannot read clients');

select throws_ok($sql$select * from public.invoices$sql$, '42501', null, 'anonymous requests cannot read invoices');

select throws_ok($sql$select * from public.follow_up_history$sql$, '42501', null, 'anonymous requests cannot read follow_up_history');

select throws_ok($sql$select public.create_company('Anonymous company')$sql$, '42501', null, 'anonymous users cannot onboard');

select throws_ok($sql$select public.add_company_member(pg_temp.fixture_id('a'), '00000000-0000-4000-8000-000000000004')$sql$, '42501', null, 'anonymous users cannot manage memberships');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';

select throws_ok($sql$select public.create_company('Missing identity')$sql$, '42501', null, 'authenticated role without an Auth subject cannot onboard');

select is((select count(*) from public.invoices), 0::bigint, 'missing identity grants no tenant access');

reset role;

select is((select name from public.companies where id = pg_temp.fixture_id('b')), 'Company B'::text, 'denied writes left the other company unchanged');

select is((select note from public.follow_up_history where id = '30000000-0000-4000-8000-000000000002'), 'Initial manual reminder'::text, 'denied writes left other company history unchanged');

select * from finish();
rollback;
