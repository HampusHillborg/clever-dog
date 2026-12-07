begin;

-- Isolated source records, not a second facility. Do not feed attendance, box
-- planning, or capacity until the same stays can be de-duplicated across sources.
create table public.external_boarding_sync_stays (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id),
  calendar_id text not null check (calendar_id ~* '^[a-z0-9._-]{10,128}@group[.]calendar[.]google[.]com$'),
  google_event_id text not null check (length(google_event_id) between 8 and 1024 and google_event_id ~* '^[a-z0-9_-]+$'),
  label text not null check (length(label) between 1 and 160),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  last_start_date date not null,
  last_checkout_date date not null check (last_checkout_date >= last_start_date),
  enabled boolean not null default false,
  sync_status text not null default 'review'
    check (sync_status in ('synced','review','retry')),
  updated_at timestamptz not null default now(),
  unique (calendar_id, google_event_id)
);

alter table public.external_boarding_sync_stays enable row level security;
revoke all on public.external_boarding_sync_stays from public, anon, authenticated;
grant select (id,label,start_date,end_date,enabled,sync_status,updated_at) on public.external_boarding_sync_stays to authenticated;
grant select,insert,update on public.external_boarding_sync_stays to service_role;
create policy external_boarding_owner_read on public.external_boarding_sync_stays for select to authenticated
  using (owner_user_id = (select auth.uid()));

create function public.request_external_boarding_dates(
  p_id uuid,p_seen_start date,p_seen_checkout date,p_start date,p_checkout date
) returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or p_start is null or p_checkout is null or p_checkout < p_start
    or p_start < (current_timestamp at time zone 'Europe/Stockholm')::date
    or p_start > (current_timestamp at time zone 'Europe/Stockholm')::date + 366
    or p_checkout - p_start > 90 then
    return false;
  end if;
  update public.external_boarding_sync_stays
     set start_date=p_start,end_date=p_checkout,sync_status='retry',updated_at=now()
   where id=p_id and owner_user_id=auth.uid() and enabled and sync_status <> 'review'
     and start_date=p_seen_start and end_date=p_seen_checkout
     and start_date >= (current_timestamp at time zone 'Europe/Stockholm')::date;
  return found;
end;
$$;
revoke all on function public.request_external_boarding_dates(uuid,date,date,date,date) from public, anon, authenticated;
grant execute on function public.request_external_boarding_dates(uuid,date,date,date,date) to authenticated;

-- One compare-and-set statement protects against overwriting a staff edit
-- or acknowledging a Google change against the wrong previous snapshot.
create function public.ack_external_boarding_dates(
  p_id uuid,p_calendar text,p_event text,p_prior_start date,p_prior_checkout date,
  p_seen_start date,p_seen_checkout date,p_next_start date,p_next_checkout date,p_change_admin boolean
) returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_change_admin is null or p_next_start is null or p_next_checkout is null or p_next_checkout < p_next_start
    or p_next_start < (current_timestamp at time zone 'Europe/Stockholm')::date
    or p_next_start > (current_timestamp at time zone 'Europe/Stockholm')::date + 366
    or p_next_checkout - p_next_start > 90 then
    return false;
  end if;
  if not p_change_admin and (p_next_start is distinct from p_seen_start or p_next_checkout is distinct from p_seen_checkout) then
    return false;
  end if;
  if p_change_admin and (p_seen_start is distinct from p_prior_start or p_seen_checkout is distinct from p_prior_checkout) then
    return false;
  end if;
  update public.external_boarding_sync_stays
     set start_date=p_next_start,end_date=p_next_checkout,
         last_start_date=p_next_start,last_checkout_date=p_next_checkout,
         sync_status='synced',updated_at=now()
   where id=p_id and calendar_id=p_calendar and google_event_id=p_event and enabled
     and start_date=p_seen_start and end_date=p_seen_checkout
     and last_start_date=p_prior_start and last_checkout_date=p_prior_checkout;
  return found;
end;
$$;
revoke all on function public.ack_external_boarding_dates(uuid,text,text,date,date,date,date,date,date,boolean) from public, anon, authenticated;
grant execute on function public.ack_external_boarding_dates(uuid,text,text,date,date,date,date,date,date,boolean) to service_role;

commit;
