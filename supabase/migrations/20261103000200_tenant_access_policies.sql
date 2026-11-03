begin;

-- These narrowly scoped definer functions bypass membership-table RLS to avoid
-- recursive policies. They inspect only the calling Auth identity, never a
-- caller-supplied user ID. Migration ownership must be a trusted BYPASSRLS role.
create function private.is_company_member(p_company_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_memberships m
    where m.company_id = p_company_id and m.user_id = (select auth.uid())
  );
$$;

create function private.is_company_owner(p_company_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.companies c
    where c.id = p_company_id and c.owner_user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_company_member(uuid), private.is_company_owner(uuid)
  from public, anon, authenticated;
grant execute on function private.is_company_member(uuid), private.is_company_owner(uuid)
  to authenticated;

-- The caller supplies neither a company UUID nor an owner UUID. Creation and
-- the owner's seat succeed or fail together in the same transaction.
create function public.create_company(p_name text, p_default_currency text default 'GBP')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_company_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  insert into public.companies (name, owner_user_id, default_currency)
    values (btrim(p_name), v_user_id, p_default_currency)
    returning id into v_company_id;
  insert into public.company_memberships (company_id, user_id)
    values (v_company_id, v_user_id);
  return v_company_id;
end;
$$;

-- Minimal membership administration: only the immutable owner can admit an
-- already registered user. There is no public "join by company ID" operation.
create function public.add_company_member(p_company_id uuid, p_user_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_membership_id uuid;
begin
  perform 1 from public.companies
    where id = p_company_id and owner_user_id = (select auth.uid())
    for update;
  if not found then
    raise exception 'Company owner access required' using errcode = '42501';
  end if;

  insert into public.company_memberships (company_id, user_id)
    values (p_company_id, p_user_id)
    on conflict (company_id, user_id) do nothing
    returning id into v_membership_id;
  if v_membership_id is null then
    select id into v_membership_id from public.company_memberships
      where company_id = p_company_id and user_id = p_user_id;
  end if;
  return v_membership_id;
end;
$$;

create function public.remove_company_member(p_company_id uuid, p_user_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  select owner_user_id into v_owner_id from public.companies
    where id = p_company_id and owner_user_id = (select auth.uid())
    for update;
  if not found then
    raise exception 'Company owner access required' using errcode = '42501';
  end if;
  if p_user_id = v_owner_id then
    raise exception 'The company owner cannot be removed' using errcode = '42501';
  end if;

  delete from public.company_memberships
    where company_id = p_company_id and user_id = p_user_id;
end;
$$;

revoke all on function public.create_company(text, text),
  public.add_company_member(uuid, uuid), public.remove_company_member(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.create_company(text, text),
  public.add_company_member(uuid, uuid), public.remove_company_member(uuid, uuid)
  to authenticated;

create policy companies_read on public.companies for select to authenticated
  using (private.is_company_member(id));
create policy companies_owner_update on public.companies for update to authenticated
  using (private.is_company_owner(id)) with check (private.is_company_owner(id));
create policy company_memberships_read on public.company_memberships for select to authenticated
  using (private.is_company_member(company_id));

create policy clients_read on public.clients for select to authenticated
  using (private.is_company_member(company_id));
create policy clients_insert on public.clients for insert to authenticated
  with check (private.is_company_member(company_id) and created_by = (select auth.uid()));
create policy clients_update on public.clients for update to authenticated
  using (private.is_company_member(company_id)) with check (private.is_company_member(company_id));

create policy invoices_read on public.invoices for select to authenticated
  using (private.is_company_member(company_id));
create policy invoices_insert on public.invoices for insert to authenticated
  with check (private.is_company_member(company_id) and created_by = (select auth.uid()));
create policy invoices_update on public.invoices for update to authenticated
  using (private.is_company_member(company_id)) with check (private.is_company_member(company_id));

create policy follow_up_history_read on public.follow_up_history for select to authenticated
  using (private.is_company_member(company_id));
create policy follow_up_history_insert on public.follow_up_history for insert to authenticated
  with check (private.is_company_member(company_id) and recorded_by = (select auth.uid()));

-- Grants and RLS are complementary: identity/company/audit columns cannot be
-- overwritten even by a caller who belongs to both the old and new company.
-- No API deletes, no direct company/membership inserts, no history updates.
grant select on table public.companies, public.company_memberships, public.clients,
  public.invoices, public.follow_up_history to authenticated;
grant update (name, default_currency) on public.companies to authenticated;
grant insert (company_id, name, billing_email, external_reference, archived_at)
  on public.clients to authenticated;
grant update (name, billing_email, external_reference, archived_at)
  on public.clients to authenticated;
grant insert (company_id, client_id, invoice_number, description, status, currency,
  total_amount_minor, paid_amount_minor, issued_on, due_on, paid_at)
  on public.invoices to authenticated;
grant update (client_id, invoice_number, description, status, currency,
  total_amount_minor, paid_amount_minor, issued_on, due_on, paid_at)
  on public.invoices to authenticated;
grant insert (company_id, invoice_id, channel, outcome, note, occurred_at)
  on public.follow_up_history to authenticated;

commit;
