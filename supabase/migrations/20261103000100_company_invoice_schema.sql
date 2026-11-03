-- Reviewed database foundation only. Do not apply without explicit approval.
-- Requires a Supabase PostgreSQL database (auth.users, auth.uid(), API roles).
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create type public.invoice_status as enum ('draft', 'sent', 'paid', 'void');
create type public.follow_up_channel as enum ('email', 'phone', 'manual');
create type public.follow_up_outcome as enum ('logged', 'sent', 'failed');
revoke all on type public.invoice_status, public.follow_up_channel,
  public.follow_up_outcome from public, anon, authenticated;
grant usage on type public.invoice_status, public.follow_up_channel,
  public.follow_up_outcome to authenticated, service_role;

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 200),
  -- Ownership is authoritative here, never inferred from user-editable JWT metadata.
  -- Owner transfer and company deletion are deliberately outside this first release.
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  default_currency text not null default 'GBP'
    check (default_currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index companies_owner_user_idx on public.companies (owner_user_id);

create table public.company_memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);
-- Owner/member is derived from companies.owner_user_id; there is no second role
-- field to drift out of sync. Only the onboarding/membership RPCs can write seats.
create index company_memberships_user_company_idx
  on public.company_memberships (user_id, company_id);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 200),
  billing_email text check (
    billing_email is null or (billing_email = btrim(billing_email)
      and char_length(billing_email) between 3 and 320)
  ),
  external_reference text check (
    external_reference is null or (external_reference = btrim(external_reference)
      and char_length(external_reference) between 1 and 200)
  ),
  archived_at timestamptz check (archived_at is null or isfinite(archived_at)),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, external_reference)
);
-- Neither names nor email addresses are reliable unique identities.
create index clients_company_name_idx on public.clients (company_id, name, id);
create index clients_created_by_idx on public.clients (created_by);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  client_id uuid not null,
  invoice_number text not null check (invoice_number = btrim(invoice_number)
    and char_length(invoice_number) between 1 and 100),
  description text not null default '' check (char_length(description) <= 10000),
  status public.invoice_status not null default 'draft',
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- Integer minor units avoid rounding drift. Interpret using the currency's
  -- exponent (e.g. pence for GBP); never sum different currencies together.
  total_amount_minor bigint not null check (
    total_amount_minor > 0 and total_amount_minor <= 9007199254740991
  ),
  paid_amount_minor bigint not null default 0 check (
    paid_amount_minor >= 0 and paid_amount_minor <= total_amount_minor
  ),
  issued_on date not null default current_date check (isfinite(issued_on)),
  due_on date not null check (isfinite(due_on) and due_on >= issued_on),
  paid_at timestamptz check (paid_at is null or isfinite(paid_at)),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id),
  unique (company_id, invoice_number),
  foreign key (company_id, client_id)
    references public.clients(company_id, id) on delete restrict,
  constraint invoice_payment_state_check check (
    (status = 'paid' and paid_amount_minor = total_amount_minor and paid_at is not null)
    or (status in ('draft', 'sent') and paid_amount_minor < total_amount_minor and paid_at is null)
    or (status = 'void' and paid_amount_minor = 0 and paid_at is null)
  )
);
create index invoices_company_status_due_idx
  on public.invoices (company_id, status, due_on, id);
create index invoices_company_client_idx on public.invoices (company_id, client_id);
create index invoices_created_by_idx on public.invoices (created_by);

create table public.follow_up_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  invoice_id uuid not null,
  channel public.follow_up_channel not null,
  outcome public.follow_up_outcome not null default 'logged',
  note text not null check (btrim(note) <> '' and char_length(note) <= 10000),
  occurred_at timestamptz not null default now() check (isfinite(occurred_at)),
  recorded_by uuid default auth.uid() references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  constraint follow_up_not_in_future check (occurred_at <= recorded_at),
  foreign key (company_id, invoice_id)
    references public.invoices(company_id, id) on delete restrict
);
create index follow_up_history_company_invoice_time_idx
  on public.follow_up_history (company_id, invoice_id, occurred_at desc, id);
create index follow_up_history_recorded_by_idx on public.follow_up_history (recorded_by);

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;

create trigger companies_updated_at before update on public.companies
  for each row execute function private.set_updated_at();
create trigger clients_updated_at before update on public.clients
  for each row execute function private.set_updated_at();
create trigger invoices_updated_at before update on public.invoices
  for each row execute function private.set_updated_at();

-- Fail closed even if only this first migration has been applied: RLS is on,
-- there are no policies yet, and Supabase's default API grants are removed.
alter table public.companies enable row level security;
alter table public.company_memberships enable row level security;
alter table public.clients enable row level security;
alter table public.invoices enable row level security;
alter table public.follow_up_history enable row level security;
revoke all on table public.companies, public.company_memberships, public.clients,
  public.invoices, public.follow_up_history from public, anon, authenticated;

commit;
