-- PR #14: additive proposal. Apply to a disposable local test stack only.
-- Hosted deployment is a separate reviewed step; reconcile manual cloud history.
begin;

alter table public.follow_up_history
  add column subject text,
  add column request_id uuid,
  add constraint follow_up_message_request check (
    (request_id is null and subject is null)
    or (request_id is not null and subject is not null
      and char_length(subject) between 1 and 200 and btrim(subject) <> ''
      and subject !~ '[[:cntrl:]]' and outcome = 'sent'
      and channel in ('email','manual') and occurred_at = recorded_at)
  );
create unique index follow_up_history_company_request_idx
  on public.follow_up_history(company_id, request_id);
create index follow_up_history_company_recorded_idx
  on public.follow_up_history(company_id, invoice_id, recorded_at desc, id desc);
-- Only the RPC's dedicated, non-login, RLS-bound owner may insert confirmations.
-- No API role can inherit or SET ROLE to it. Never own this function with a
-- table owner, postgres, service_role or any BYPASSRLS role.
create role smartcollect_follow_up_writer nologin nosuperuser nocreatedb
  nocreaterole noinherit noreplication nobypassrls;
grant smartcollect_follow_up_writer to current_user;
grant usage on schema public, private to smartcollect_follow_up_writer;
grant usage on type public.invoice_status, public.follow_up_channel,
  public.follow_up_outcome to smartcollect_follow_up_writer;
-- Resolve auth.uid at definition time. Supabase's postgres migration role has
-- USAGE but cannot delegate USAGE on the managed auth schema. A parsed SQL body
-- calls the existing Auth function without widening managed-schema grants or
-- copying JWT parsing. This helper is INVOKER, not another privileged definer.
create function private.follow_up_actor() returns uuid
language sql stable security invoker set search_path = ''
return auth.uid();
revoke all on function private.follow_up_actor() from public,anon,authenticated;
grant execute on function private.follow_up_actor() to smartcollect_follow_up_writer;
grant select on public.company_memberships, public.invoices, public.follow_up_history
  to smartcollect_follow_up_writer;
-- PostgreSQL requires an UPDATE privilege for SELECT FOR UPDATE. This single
-- metadata column grants row locking, never authority to alter payment fields.
grant update (updated_at) on public.invoices to smartcollect_follow_up_writer;
grant insert (company_id,invoice_id,channel,outcome,note,subject,request_id)
  on public.follow_up_history to smartcollect_follow_up_writer;
revoke insert (subject,request_id) on public.follow_up_history from authenticated;

-- Separate policies for the non-login writer; existing API policies stay intact.
-- The writer is neither a table owner nor BYPASSRLS. Its reads are restricted to
-- this Auth identity's earliest membership, matching requireWorkspace exactly.
create policy follow_up_writer_membership on public.company_memberships
  for select to smartcollect_follow_up_writer using (user_id=(select auth.uid()));
create policy follow_up_writer_invoice_read on public.invoices
  for select to smartcollect_follow_up_writer using (
    company_id=(select m.company_id from public.company_memberships m
      where m.user_id=(select auth.uid()) order by m.created_at,m.id limit 1));
create policy follow_up_writer_invoice_lock on public.invoices
  for update to smartcollect_follow_up_writer using (
    company_id=(select m.company_id from public.company_memberships m
      where m.user_id=(select auth.uid()) order by m.created_at,m.id limit 1))
  with check (
    company_id=(select m.company_id from public.company_memberships m
      where m.user_id=(select auth.uid()) order by m.created_at,m.id limit 1));
create policy follow_up_writer_history_read on public.follow_up_history
  for select to smartcollect_follow_up_writer using (
    company_id=(select m.company_id from public.company_memberships m
      where m.user_id=(select auth.uid()) order by m.created_at,m.id limit 1));
create policy follow_up_writer_history_insert on public.follow_up_history
  for insert to smartcollect_follow_up_writer with check (
    company_id=(select m.company_id from public.company_memberships m
      where m.user_id=(select auth.uid()) order by m.created_at,m.id limit 1)
    and recorded_by=(select auth.uid()) and outcome='sent'
    and subject is not null and request_id is not null
    and recorded_at=transaction_timestamp() and occurred_at=recorded_at);

-- The invoker trigger is a second boundary, including if an INSERT grant is
-- accidentally broadened later. Caller-set GUCs/JWT metadata cannot impersonate
-- current_user. Existing rows are untouched; legacy notes/failed logs still work.
create or replace function private.guard_manual_follow_up()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_company uuid;
  v_invoice public.invoices%rowtype;
begin
  if new.request_id is null and new.subject is null and new.outcome <> 'sent' then
    return new;
  end if;
  if current_user <> 'smartcollect_follow_up_writer' then
    raise exception 'Use the confirmed recording RPC for sent reminders' using errcode='42501';
  end if;
  select m.company_id into v_company from public.company_memberships m
    where m.user_id=private.follow_up_actor() order by m.created_at,m.id limit 1;
  if private.follow_up_actor() is null or v_company is null or new.company_id <> v_company
      or new.recorded_by is distinct from private.follow_up_actor()
      or new.recorded_at is distinct from transaction_timestamp()
      or new.occurred_at is distinct from transaction_timestamp() then
    raise exception 'Use authenticated active-company server audit fields' using errcode='42501';
  end if;
  select i.* into v_invoice from public.invoices i
    where i.company_id=v_company and i.id=new.invoice_id for update;
  if not found or v_invoice.status <> 'sent'
      or v_invoice.total_amount_minor <= v_invoice.paid_amount_minor then
    raise exception 'An unpaid sent invoice is required' using errcode='22023';
  end if;
  if new.note !~ '[^[:space:]]' or new.note ~ ('['||chr(1)||'-'||chr(8)||chr(11)||chr(12)||chr(14)||'-'||chr(31)||chr(127)||']') then
    raise exception 'Unsupported message characters' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_manual_follow_up() from public,anon,authenticated;
create or replace trigger guard_manual_follow_up before insert on public.follow_up_history
  for each row execute function private.guard_manual_follow_up();

create or replace function public.record_manual_follow_up(
  p_request_id uuid,
  p_invoice_id uuid,
  p_invoice_version timestamptz,
  p_subject text,
  p_body text,
  p_channel public.follow_up_channel,
  p_confirmed boolean default false
) returns setof public.follow_up_history
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  v_company uuid;
  v_invoice public.invoices%rowtype;
  v_existing public.follow_up_history%rowtype;
begin
  if private.follow_up_actor() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  select m.company_id into v_company from public.company_memberships m
    where m.user_id=private.follow_up_actor() order by m.created_at,m.id limit 1;
  if v_company is null then
    raise exception 'Company membership required' using errcode='42501';
  end if;
  if p_confirmed is distinct from true or p_request_id is null or p_invoice_id is null
      or p_invoice_version is null or not isfinite(p_invoice_version)
      or p_subject is null or char_length(p_subject) not between 1 and 200 or btrim(p_subject)=''
      or p_subject ~ '[[:cntrl:]]'
      or p_body is null or char_length(p_body) not between 1 and 10000 or p_body !~ '[^[:space:]]'
      or p_channel is null or p_channel not in ('email','manual') then
    raise exception 'Confirm valid message details' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_company::text||p_request_id::text,14));
  select i.* into v_invoice from public.invoices i
    where i.company_id=v_company and i.id=p_invoice_id for update;
  if not found then
    raise exception 'Invoice unavailable in active company' using errcode='42501';
  end if;
  select h.* into v_existing from public.follow_up_history h
    where h.company_id=v_company and h.request_id=p_request_id;
  if found then
    if v_existing.invoice_id is distinct from p_invoice_id
        or v_existing.subject is distinct from p_subject or v_existing.note is distinct from p_body
        or v_existing.channel is distinct from p_channel or v_existing.recorded_by is distinct from private.follow_up_actor() then
      raise exception 'Recorded request details changed' using errcode='22023';
    end if;
    -- A response lost after commit remains recoverable after the invoice is paid.
    return next v_existing;
    return;
  end if;
  if v_invoice.status <> 'sent' or v_invoice.paid_amount_minor >= v_invoice.total_amount_minor
      or v_invoice.updated_at is distinct from p_invoice_version then
    -- This code alone proves, under the request lock, that no row for this key
    -- exists. The UI may refresh/edit its draft but must retain the same key.
    raise exception 'Invoice changed or is no longer unpaid' using errcode='SC001';
  end if;
  return query insert into public.follow_up_history
    (company_id,invoice_id,channel,outcome,note,subject,request_id)
    values(v_company,p_invoice_id,p_channel,'sent',p_body,p_subject,p_request_id)
    returning *;
end;
$$;
-- Ownership transfer needs CREATE only during this transaction.
grant create on schema public to smartcollect_follow_up_writer;
alter function public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)
  owner to smartcollect_follow_up_writer;
revoke create on schema public from smartcollect_follow_up_writer;
revoke all on function public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)
  from public,anon,authenticated;
grant execute on function public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)
  to authenticated;
revoke smartcollect_follow_up_writer from current_user;
comment on column public.follow_up_history.request_id is 'A manual sent-confirmation retry key; null for legacy log entries.';
comment on column public.follow_up_history.subject is 'Exact recorded subject for a manual sent confirmation; note retains the exact body.';
commit;
