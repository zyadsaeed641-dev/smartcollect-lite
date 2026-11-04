-- Additive proposal: apply locally for tests only. Review cloud migration history
-- and this migration before a separate, manually authorized deployment.
begin;

alter table public.invoices
  add column creation_request_id uuid,
  add column creation_request_fingerprint text,
  add constraint invoices_creation_request_pair check (
    (creation_request_id is null and creation_request_fingerprint is null)
    or (creation_request_id is not null and creation_request_fingerprint ~ '^[0-9a-f]{64}$'
        and creation_request_fingerprint is not null)
  );
create unique index invoices_company_creation_request_idx
  on public.invoices(company_id, creation_request_id);
-- Request metadata is insert-only, just like existing identity/audit columns.
grant insert (creation_request_id, creation_request_fingerprint)
  on public.invoices to authenticated;

create function public.create_invoice_with_client(
  p_request_id uuid,
  p_invoice jsonb,
  p_new_client jsonb default null,
  p_auto_number boolean default false
) returns table (id uuid, invoice_number text)
language plpgsql security invoker
set search_path = ''
as $$
declare
  v_company uuid;
  v_client uuid;
  v_invoice uuid;
  v_number text;
  v_fingerprint text;
  v_existing public.invoices%rowtype;
  v_status public.invoice_status;
  v_amount bigint;
  v_currency text;
  v_issue date;
  v_due date;
  v_next numeric;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  select m.company_id into v_company from public.company_memberships m
    where m.user_id=auth.uid() order by m.created_at,m.id limit 1;
  if v_company is null then
    raise exception 'Company membership required' using errcode='42501';
  end if;
  if p_request_id is null or jsonb_typeof(p_invoice) is distinct from 'object'
      or p_auto_number is null
      or (p_new_client is not null and jsonb_typeof(p_new_client) is distinct from 'object') then
    raise exception 'Invalid creation request' using errcode='22023';
  end if;
  -- Serializes number allocation and retries inside this company, not globally.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_company::text, 9));
  v_fingerprint := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    jsonb_build_object('invoice',p_invoice,'client',p_new_client,'auto',p_auto_number)::text,'UTF8')),'hex');
  select i.* into v_existing from public.invoices i
    where i.company_id=v_company and i.creation_request_id=p_request_id;
  if found then
    if v_existing.creation_request_fingerprint is distinct from v_fingerprint then
      raise exception 'Creation request changed; start a new invoice' using errcode='22023';
    end if;
    return query select v_existing.id,v_existing.invoice_number;
    return;
  end if;

  v_number := btrim(p_invoice->>'invoice_number');
  v_status := (p_invoice->>'status')::public.invoice_status;
  v_amount := (p_invoice->>'total_amount_minor')::bigint;
  v_currency := p_invoice->>'currency';
  v_issue := (p_invoice->>'issued_on')::date;
  v_due := (p_invoice->>'due_on')::date;
  if v_number is null or char_length(v_number) not between 1 and 100
      or v_status is null or v_amount is null or v_amount<=0 or v_amount>9007199254740991
      or v_currency is null or v_currency !~ '^[A-Z]{3}$'
      or v_issue is null or v_due is null or not isfinite(v_issue) or not isfinite(v_due)
      or v_due<v_issue or char_length(coalesce(p_invoice->>'description',''))>10000 then
    raise exception 'Invalid invoice fields' using errcode='22023';
  end if;
  if p_auto_number and exists(select 1 from public.invoices i where i.company_id=v_company and i.invoice_number=v_number) then
    select coalesce(max(substring(i.invoice_number from '^INV-([0-9]+)$')::numeric),0)+1
      into v_next from public.invoices i where i.company_id=v_company;
    v_number := 'INV-'||lpad(v_next::text,greatest(4,char_length(v_next::text)),'0');
    if char_length(v_number)>100 then
      raise exception 'Choose an invoice number manually' using errcode='22023';
    end if;
  end if;

  if p_new_client is not null then
    if p_invoice->>'client_id' is not null then
      raise exception 'Choose one client mode' using errcode='22023';
    end if;
    if p_new_client->>'billing_email' is not null and
        (p_new_client->>'billing_email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'Invalid billing email' using errcode='22023';
    end if;
    insert into public.clients(company_id,name,billing_email,external_reference)
      values(v_company,btrim(p_new_client->>'name'),nullif(btrim(p_new_client->>'billing_email'),''),nullif(btrim(p_new_client->>'external_reference'),''))
      returning public.clients.id into v_client;
  else
    select c.id into v_client from public.clients c
      where c.id=(p_invoice->>'client_id')::uuid and c.company_id=v_company and c.archived_at is null;
    if v_client is null then
      raise exception 'Choose an active client in your company' using errcode='42501';
    end if;
  end if;
  -- Constraint/permission errors roll back BOTH inserts, including a new client.
  insert into public.invoices(company_id,client_id,invoice_number,description,status,currency,
      total_amount_minor,paid_amount_minor,issued_on,due_on,paid_at,creation_request_id,creation_request_fingerprint)
    values(v_company,v_client,v_number,coalesce(p_invoice->>'description',''),v_status,v_currency,
      v_amount,case when v_status='paid' then v_amount else 0 end,v_issue,v_due,
      case when v_status='paid' then now() else null end,p_request_id,v_fingerprint)
    returning public.invoices.id into v_invoice;
  return query select v_invoice,v_number;
end;
$$;
revoke all on function public.create_invoice_with_client(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.create_invoice_with_client(uuid,jsonb,jsonb,boolean) to authenticated;

commit;
