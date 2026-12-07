-- Additive, single-facility shared planning draft. No writes to customer schedules.
begin;

create function public.valid_daycare_week_rows(p_rows jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog, public as $$
declare
  item jsonb;
  weekday jsonb;
  seen_ids text[] := '{}';
  seen_dogs text[] := '{}';
  seen_days jsonb;
  uuid_pattern constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_rows) > 300 then return false; end if;

  for item in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(item) is distinct from 'object' then return false; end if;
    if item - array['id','name','plan','days','dogId'] <> '{}'::jsonb
      or jsonb_typeof(item->'id') is distinct from 'string'
      or coalesce(item->>'id', '') !~ uuid_pattern
      or jsonb_typeof(item->'name') is distinct from 'string'
      or coalesce(length(btrim(item->>'name')), 0) not between 1 and 80
      or jsonb_typeof(item->'plan') is distinct from 'string'
      or coalesce(item->>'plan', '') not in ('fulltime','parttime-2','parttime-3','parttime')
      or jsonb_typeof(item->'days') is distinct from 'array' then return false; end if;
    if item->>'id' = any(seen_ids) then return false; end if;
    seen_ids := array_append(seen_ids, item->>'id');
    if item ? 'dogId' then
      if jsonb_typeof(item->'dogId') is distinct from 'string'
        or coalesce(item->>'dogId', '') !~ uuid_pattern
        or item->>'dogId' = any(seen_dogs) then return false; end if;
      seen_dogs := array_append(seen_dogs, item->>'dogId');
    end if;
    seen_days := '[]'::jsonb;
    for weekday in select value from jsonb_array_elements(item->'days') loop
      if weekday not in ('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb)
        or seen_days @> jsonb_build_array(weekday) then return false; end if;
      seen_days := seen_days || jsonb_build_array(weekday);
    end loop;
  end loop;
  return true;
end;
$$;

create table public.daycare_week_plan (
  id smallint primary key default 1 check (id = 1),
  entries jsonb not null default '[]'::jsonb check (public.valid_daycare_week_rows(entries)),
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);

insert into public.daycare_week_plan (id) values (1);
alter table public.daycare_week_plan enable row level security;
revoke all on table public.daycare_week_plan from public, anon, authenticated;
grant select on table public.daycare_week_plan to authenticated;
create policy daycare_week_staff_read on public.daycare_week_plan for select to authenticated
  using (public.is_admin_user());

create function public.save_daycare_week_plan(p_expected_revision bigint, p_entries jsonb)
returns table(revision bigint, updated_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if not exists (
    select 1 from public.admin_users
    where id = auth.uid() and role in ('admin','platschef')
  ) then raise exception 'Daycare week planning requires a manager' using errcode = '42501'; end if;
  if not public.valid_daycare_week_rows(p_entries) then
    raise exception 'Invalid daycare week rows' using errcode = '22023';
  end if;
  return query
    update public.daycare_week_plan as plan
    set entries = p_entries, revision = plan.revision + 1, updated_at = clock_timestamp()
    where plan.id = 1 and plan.revision = p_expected_revision
    returning plan.revision, plan.updated_at;
end;
$$;

revoke all on function public.save_daycare_week_plan(bigint,jsonb) from public, anon, authenticated;
grant execute on function public.save_daycare_week_plan(bigint,jsonb) to authenticated;
commit;
