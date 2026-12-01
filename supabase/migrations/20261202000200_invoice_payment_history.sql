create table public.invoice_payments (
  id uuid primary key,
  company_id uuid not null,
  invoice_id uuid not null,
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  paid_after_minor bigint not null check (paid_after_minor >= amount_minor),
  payment_date date not null,
  recorded_at timestamptz not null default now(),
  recorded_by uuid not null,
  foreign key (company_id, invoice_id) references public.invoices(company_id, id) on delete restrict,
  unique (invoice_id, paid_after_minor)
);
alter table public.invoice_payments enable row level security;
revoke all on public.invoice_payments from public, anon, authenticated;
grant select on public.invoice_payments to authenticated;
create policy invoice_payments_read on public.invoice_payments for select to authenticated
  using (private.is_company_member(company_id));

-- Keep original invoice balances as opening data. Once a payment is recorded,
-- preserve its currency, client and cumulative balance. Existing full-settlement
-- paths append the outstanding difference without changing historical entries.
create function private.keep_invoice_payment_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous_total bigint;
begin
  select max(paid_after_minor) into previous_total
    from public.invoice_payments where invoice_id = old.id and paid_after_minor <= old.paid_amount_minor;
  if previous_total is not null and
    (new.currency <> old.currency or new.client_id <> old.client_id
      or new.paid_amount_minor < old.paid_amount_minor or new.status not in ('sent','paid')
      or (old.status = 'paid' and (new.status <> 'paid' or new.paid_at is distinct from old.paid_at))) then
    raise exception using errcode = 'SC003', message = 'Recorded payments must be preserved.';
  end if;
  if new.paid_amount_minor > old.paid_amount_minor and not exists (
    select 1 from public.invoice_payments
    where invoice_id = old.id and paid_after_minor = new.paid_amount_minor
      and amount_minor = new.paid_amount_minor - old.paid_amount_minor
  ) then
    if previous_total is not null and new.status = 'paid' and old.status = 'sent' and auth.uid() is not null
       and new.currency = old.currency and new.client_id = old.client_id then
      insert into public.invoice_payments (id, company_id, invoice_id, amount_minor, paid_after_minor, payment_date, recorded_by)
      values (gen_random_uuid(), old.company_id, old.id, new.paid_amount_minor - old.paid_amount_minor,
        new.paid_amount_minor, (new.paid_at at time zone 'UTC')::date, auth.uid());
    elsif previous_total is not null then
      raise exception using errcode = 'SC003', message = 'Use the payment recorder to update the balance.';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.keep_invoice_payment_history() from public, anon, authenticated;
create trigger invoice_payment_history_guard before update on public.invoices
  for each row execute function private.keep_invoice_payment_history();

create function public.record_invoice_payment(
  p_request uuid, p_company uuid, p_invoice uuid, p_version timestamptz, p_amount bigint, p_date date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  invoice public.invoices%rowtype;
  previous public.invoice_payments%rowtype;
  paid_total bigint;
begin
  if actor is null or not private.is_company_member(p_company) then
    raise exception using errcode = '42501', message = 'Invoice unavailable.';
  end if;
  select * into invoice from public.invoices where id = p_invoice and company_id = p_company for update;
  if not found or not private.is_company_member(p_company) then
    raise exception using errcode = '42501', message = 'Invoice unavailable.';
  end if;
  select * into previous from public.invoice_payments where id = p_request and invoice_id = p_invoice;
  if found then
    if previous.amount_minor = p_amount and previous.payment_date = p_date and previous.recorded_by = actor then return previous.id; end if;
    raise exception using errcode = '22023', message = 'Payment reference already used.';
  end if;
  if p_request is null or p_amount is null or p_amount < 1 or p_date is null or
    p_date > (statement_timestamp() at time zone 'UTC')::date or p_date < invoice.issued_on then
    raise exception using errcode = '22023', message = 'Invalid payment details.';
  end if;
  if invoice.status <> 'sent' or invoice.updated_at is distinct from p_version then
    raise exception using errcode = 'SC003', message = 'Invoice changed. Refresh before recording.';
  end if;
  if p_amount > invoice.total_amount_minor - invoice.paid_amount_minor then
    raise exception using errcode = '22023', message = 'Payment exceeds the remaining balance.';
  end if;
  paid_total := invoice.paid_amount_minor + p_amount;
  insert into public.invoice_payments (id, company_id, invoice_id, amount_minor, paid_after_minor, payment_date, recorded_by)
    values (p_request, p_company, p_invoice, p_amount, paid_total, p_date, actor);
  update public.invoices set paid_amount_minor = paid_total,
    status = case when paid_total = total_amount_minor then 'paid'::public.invoice_status else status end,
    paid_at = case when paid_total = total_amount_minor then p_date::timestamp at time zone 'UTC' else null end
    where id = p_invoice and company_id = p_company;
  return p_request;
end $$;
revoke all on function public.record_invoice_payment(uuid,uuid,uuid,timestamptz,bigint,date) from public, anon;
grant execute on function public.record_invoice_payment(uuid,uuid,uuid,timestamptz,bigint,date) to authenticated;
