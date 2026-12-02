-- Itemized invoices must receive subsequent payments through the dated RPC.
-- Keep opening balances and lifecycle editing for invoices without a ledger.
create or replace function private.keep_invoice_payment_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  has_history boolean;
begin
  select exists (
    select 1 from public.invoice_payments
    where invoice_id = old.id and paid_after_minor <= old.paid_amount_minor
  ) into has_history;
  if not has_history then return new; end if;
  if new.currency <> old.currency or new.client_id <> old.client_id or
     new.paid_amount_minor < old.paid_amount_minor or new.status not in ('sent','paid') or
     (old.status = 'paid' and (new.status <> 'paid' or new.paid_at is distinct from old.paid_at)) or
     exists (select 1 from public.invoice_payments where invoice_id = old.id and payment_date < new.issued_on) then
    raise exception using errcode = 'SC003', message = 'Recorded payments must be preserved.';
  end if;
  if new.paid_amount_minor > old.paid_amount_minor and not exists (
    select 1 from public.invoice_payments
    where invoice_id = old.id and paid_after_minor = new.paid_amount_minor
      and amount_minor = new.paid_amount_minor - old.paid_amount_minor
  ) then
    raise exception using errcode = 'SC003', message = 'Use the payment recorder to update the balance.';
  end if;
  return new;
end $$;
