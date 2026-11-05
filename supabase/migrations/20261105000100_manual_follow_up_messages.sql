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
grant insert (subject, request_id) on public.follow_up_history to authenticated;

-- Legacy log entries remain unchanged. Typed confirmations have stricter
-- guards even when submitted directly through PostgREST instead of the RPC.
create function private.guard_manual_follow_up()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_company uuid;
  v_invoice public.invoices%rowtype;
begin
  if new.request_id is null then return new; end if;
  select m.company_id into v_company from public.company_memberships m
    where m.user_id=auth.uid() order by m.created_at,m.id limit 1;
  if auth.uid() is null or v_company is null or new.company_id <> v_company
      or new.recorded_by is distinct from auth.uid()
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
create trigger guard_manual_follow_up before insert on public.follow_up_history
  for each row execute function private.guard_manual_follow_up();

create function public.record_manual_follow_up(
  p_request_id uuid,
  p_invoice_id uuid,
  p_invoice_version timestamptz,
  p_subject text,
  p_body text,
  p_channel public.follow_up_channel,
  p_confirmed boolean default false
) returns setof public.follow_up_history
language plpgsql security invoker set search_path = '' as $$
declare
  v_company uuid;
  v_invoice public.invoices%rowtype;
  v_existing public.follow_up_history%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  select m.company_id into v_company from public.company_memberships m
    where m.user_id=auth.uid() order by m.created_at,m.id limit 1;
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
        or v_existing.channel is distinct from p_channel or v_existing.recorded_by is distinct from auth.uid() then
      raise exception 'Recorded request details changed' using errcode='22023';
    end if;
    -- A response lost after commit remains recoverable after the invoice is paid.
    return next v_existing;
    return;
  end if;
  if v_invoice.status <> 'sent' or v_invoice.paid_amount_minor >= v_invoice.total_amount_minor
      or v_invoice.updated_at is distinct from p_invoice_version then
    raise exception 'Invoice changed or is no longer unpaid' using errcode='22023';
  end if;
  return query insert into public.follow_up_history
    (company_id,invoice_id,channel,outcome,note,subject,request_id)
    values(v_company,p_invoice_id,p_channel,'sent',p_body,p_subject,p_request_id)
    returning *;
end;
$$;
revoke all on function public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)
  from public,anon,authenticated;
grant execute on function public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)
  to authenticated;
comment on column public.follow_up_history.request_id is 'A manual sent-confirmation retry key; null for legacy log entries.';
comment on column public.follow_up_history.subject is 'Exact recorded subject for a manual sent confirmation; note retains the exact body.';
commit;
