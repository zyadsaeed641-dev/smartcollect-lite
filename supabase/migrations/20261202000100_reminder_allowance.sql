-- One bounded row per scope. Lock in a fixed order, rolling back on refusal.
create table private.reminder_allowances (
  scope text primary key,
  day date not null,
  attempts integer not null check (attempts > 0)
);
revoke all on private.reminder_allowances from public, anon, authenticated;
alter table private.reminder_allowances enable row level security;

create function public.reserve_reminder_attempt(p_company uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'UTC')::date;
  bucket record;
begin
  if auth.uid() is null or not private.is_company_member(p_company) then
    return false;
  end if;
  for bucket in select * from (values
    ('global', 200), ('company/' || p_company, 40), ('user/' || auth.uid(), 10)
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
revoke all on function public.reserve_reminder_attempt(uuid) from public, anon;
grant execute on function public.reserve_reminder_attempt(uuid) to authenticated;
