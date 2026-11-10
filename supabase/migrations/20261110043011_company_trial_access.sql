begin;
-- Additive rollout: existing companies receive seven complete days at rollout.
-- Deadlines are authoritative database timestamps, never JWT/user metadata.
create table private.owner_trial_claims (
  user_id uuid primary key references auth.users(id) on delete restrict,
  started_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at = started_at + interval '7 days')
);
alter table private.owner_trial_claims enable row level security;
revoke all on private.owner_trial_claims from public, anon, authenticated;

create table public.company_access (
  company_id uuid primary key references public.companies(id) on delete restrict,
  trial_started_at timestamptz not null,
  trial_ends_at timestamptz not null,
  paid_until timestamptz,
  check (trial_ends_at = trial_started_at + interval '7 days')
);
alter table public.company_access enable row level security;
revoke all on public.company_access from public, anon, authenticated;
grant select on public.company_access to authenticated;
grant all on public.company_access to service_role;
create policy company_access_read on public.company_access for select
  to authenticated using (private.is_company_member(company_id));

create table private.company_access_audit (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  changed_at timestamptz not null default clock_timestamp(),
  database_actor name not null,
  auth_actor uuid,
  old_access jsonb,
  new_access jsonb
);
alter table private.company_access_audit enable row level security;
revoke all on private.company_access_audit from public, anon, authenticated;

create function private.audit_company_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.company_access_audit
    (company_id, database_actor, auth_actor, old_access, new_access)
    values (coalesce(new.company_id, old.company_id), session_user, auth.uid(),
      case when tg_op <> 'INSERT' then to_jsonb(old) end,
      case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
revoke all on function private.audit_company_access() from public, anon, authenticated;
create trigger company_access_audit after insert or update or delete
  on public.company_access for each row execute function private.audit_company_access();

insert into private.owner_trial_claims (user_id, started_at, ends_at)
  select distinct owner_user_id, statement_timestamp(), statement_timestamp() + interval '7 days'
  from public.companies;
insert into public.company_access (company_id, trial_started_at, trial_ends_at)
  select c.id, t.started_at, t.ends_at from public.companies c
  join private.owner_trial_claims t on t.user_id = c.owner_user_id;

create function private.provision_company_access() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_started timestamptz; v_ends timestamptz;
begin
  -- Unique owner claim serializes simultaneous company creation. A second
  -- company owned by the same account inherits the first trial's deadline.
  insert into private.owner_trial_claims (user_id, started_at, ends_at)
    values (new.owner_user_id, statement_timestamp(), statement_timestamp() + interval '7 days')
    on conflict (user_id) do nothing;
  select started_at, ends_at into strict v_started, v_ends
    from private.owner_trial_claims where user_id = new.owner_user_id;
  insert into public.company_access (company_id, trial_started_at, trial_ends_at)
    values (new.id, v_started, v_ends);
  return new;
end $$;
revoke all on function private.provision_company_access() from public, anon, authenticated;
create trigger provision_company_access after insert on public.companies
  for each row execute function private.provision_company_access();

create function public.get_company_access(p_company_id uuid)
returns table (can_write boolean, access_state text, ends_at timestamptz, days_remaining integer)
language sql stable security invoker set search_path = '' as $$
  select (coalesce(a.paid_until > statement_timestamp(), false) or a.trial_ends_at > statement_timestamp()),
    case when a.paid_until > statement_timestamp() then 'active'
      when a.trial_ends_at > statement_timestamp() then 'trial' else 'expired' end,
    case when a.paid_until > statement_timestamp() then a.paid_until else a.trial_ends_at end,
    greatest(0, ceil(extract(epoch from ((case when a.paid_until > statement_timestamp()
      then a.paid_until else a.trial_ends_at end) - statement_timestamp())) / 86400)::integer)
  from public.company_access a where a.company_id = p_company_id;
$$;
revoke all on function public.get_company_access(uuid) from public, anon, authenticated;
grant execute on function public.get_company_access(uuid) to authenticated;

create function private.enforce_company_write_access() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_allowed boolean;
begin
  -- SQL-console/service maintenance is trusted. No application secret key is
  -- introduced; ordinary API requests still require the existing RLS grants.
  if (current_setting('role', true) = 'none' and session_user in ('postgres', 'supabase_admin'))
    or current_setting('role', true) in ('postgres', 'supabase_admin', 'service_role') then
    return coalesce(new, old);
  end if;
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if tg_table_name = 'companies' then v_company := coalesce(old.id, new.id);
  else v_company := coalesce(old.company_id, new.company_id); end if;
  if not (private.is_company_member(v_company) or private.is_company_owner(v_company)) then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  -- Prevent moving a record to another workspace, even if future grants change.
  if tg_op = 'UPDATE' and tg_table_name <> 'companies' then
    if new.company_id <> old.company_id then
      raise exception 'Workspace identity is immutable' using errcode = '42501';
    end if;
  end if;
  select (a.trial_ends_at > clock_timestamp() or coalesce(a.paid_until > clock_timestamp(), false))
    into v_allowed from public.company_access a where a.company_id = v_company for share;
  if v_allowed is distinct from true then
    raise exception 'Trial ended. Your workspace is read-only; viewing and exporting remain available.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function private.enforce_company_write_access() from public, anon, authenticated;
create trigger trial_write_access before update or delete on public.companies
  for each row execute function private.enforce_company_write_access();
create trigger trial_write_access before insert or update or delete on public.company_memberships
  for each row execute function private.enforce_company_write_access();
create trigger trial_write_access before insert or update or delete on public.clients
  for each row execute function private.enforce_company_write_access();
create trigger trial_write_access before insert or update or delete on public.invoices
  for each row execute function private.enforce_company_write_access();
create trigger trial_write_access before insert or update or delete on public.follow_up_history
  for each row execute function private.enforce_company_write_access();

commit;
