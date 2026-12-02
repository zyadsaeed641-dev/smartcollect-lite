-- Share one installation-wide budget across reminders and Copilot.
create table private.free_inference_clock (
  singleton boolean primary key check (singleton),
  last_attempt timestamptz not null
);
revoke all on private.free_inference_clock from public, anon, authenticated;
alter table private.free_inference_clock enable row level security;

create function public.reserve_free_inference(p_company uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  attempted_at timestamptz := statement_timestamp();
  today date := (attempted_at at time zone 'UTC')::date;
  bucket record;
begin
  if auth.uid() is null or not private.is_company_member(p_company) then
    return false;
  end if;
  insert into private.free_inference_clock as clock values (true, attempted_at)
  on conflict (singleton) do update set last_attempt = attempted_at
  where clock.last_attempt <= attempted_at - interval '65 seconds';
  if not found then return false; end if;
  for bucket in select * from (values
    ('free/global', 48), ('free/company/' || p_company, 16), ('free/user/' || auth.uid(), 6)
  ) as limits(scope, maximum) order by scope loop
    insert into private.reminder_allowances as a values (bucket.scope, today, 1)
    on conflict (scope) do update set day = today,
      attempts = case when a.day = today then a.attempts + 1 else 1 end
    where a.day < today or (a.day = today and a.attempts < bucket.maximum);
    if not found then raise exception using errcode = 'SC002'; end if;
  end loop;
  return true;
exception when sqlstate 'SC002' then return false;
end $$;
revoke all on function public.reserve_free_inference(uuid) from public, anon;
grant execute on function public.reserve_free_inference(uuid) to authenticated;
