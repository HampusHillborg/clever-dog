begin;
-- Resolve an account through a confirmed server identity. No credentials or contact
-- details are returned. Customer invitations never select a staff account by email.
create function public.cleverdog_activation_account() returns text
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  uid uuid := auth.uid();
  confirmed_email text;
  candidate_count integer;
  is_staff boolean;
begin
  if uid is null then raise exception 'Activation unavailable' using errcode = '42501'; end if;
  select lower(u.email) into confirmed_email from auth.users as u
    where u.id = uid and u.email_confirmed_at is not null;
  if confirmed_email is null then raise exception 'Activation unavailable' using errcode = '42501'; end if;
  select count(*) into candidate_count from public.customers as c where lower(c.email) = confirmed_email;
  select exists (
    select 1 from public.admin_users a left join public.employees e on e.id=a.id
    where a.id=uid and a.role in ('admin','platschef','employee')
      and (a.role = 'admin' or e.is_active is true)
      and e.is_active is distinct from false
  ) into is_staff;
  if candidate_count = 0 and is_staff then return 'staff'; end if;
  if candidate_count = 1 and not is_staff and exists (
    select 1 from public.customers c where lower(c.email)=confirmed_email
      and ((c.invite_status='invited' and (c.auth_user_id is null or c.auth_user_id=uid))
        or (c.invite_status='accepted' and c.auth_user_id=uid))
  ) then return 'customer'; end if;
  raise exception 'Activation unavailable' using errcode = '42501';
end;
$$;
revoke all on function public.cleverdog_activation_account() from public, anon, authenticated;
grant execute on function public.cleverdog_activation_account() to authenticated;

-- Preserve the existing RPC contract used by already released clients.
create or replace function public.claim_customer_invite() returns public.customers
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  uid uuid := auth.uid();
  normalized_email text;
  claimed public.customers;
begin
  if public.cleverdog_activation_account() <> 'customer' then
    raise exception 'Activation unavailable' using errcode = '42501';
  end if;
  select lower(u.email) into normalized_email from auth.users u
    where u.id = uid and u.email_confirmed_at is not null;
  update public.customers c
  set auth_user_id=uid, invite_status='accepted', accepted_at=coalesce(c.accepted_at,now())
  where lower(c.email)=normalized_email and c.invite_status='invited'
    and (c.auth_user_id is null or c.auth_user_id=uid)
  returning * into claimed;
  if claimed.id is null then
    select c.* into claimed from public.customers c where lower(c.email)=normalized_email
      and c.invite_status='accepted' and c.auth_user_id=uid;
  end if;
  if claimed.id is null then raise exception 'Activation unavailable' using errcode = '42501'; end if;
  return claimed;
end;
$$;
revoke all on function public.claim_customer_invite() from public, anon, authenticated;
grant execute on function public.claim_customer_invite() to authenticated;

-- A short lease prevents parallel sends or automatic retrial after an
-- ambiguous provider response. Keep attempts separate from invite_status.
create table public.customer_invite_send_claims (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  request_id uuid not null,
  retry_after timestamptz not null
);
alter table public.customer_invite_send_claims enable row level security;
revoke all on public.customer_invite_send_claims from public, anon, authenticated;

create function public.reserve_cleverdog_invite(p_customer uuid, p_sender uuid, p_resend boolean)
returns table (request_id uuid, recipient text)
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  ticket uuid := gen_random_uuid();
  customer_row public.customers;
begin
  if not exists (select 1 from public.admin_users a where a.id=p_sender and a.role in ('admin','platschef')) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  select c.* into customer_row from public.customers c where c.id=p_customer for update;
  if customer_row.id is null or customer_row.auth_user_id is not null or customer_row.email is null or
     (p_resend is true and customer_row.invite_status is distinct from 'invited') or
     (p_resend is not true and customer_row.invite_status is distinct from 'not_invited') then
    raise exception 'Invitation unavailable' using errcode = '22023';
  end if;
  if customer_row.email <> lower(btrim(customer_row.email)) or
    (select count(*) from public.customers c where lower(btrim(c.email))=customer_row.email) <> 1 or
    exists (select 1 from public.admin_users a where lower(a.email) = customer_row.email) then
    raise exception 'Invitation unavailable' using errcode = '22023';
  end if;
  insert into public.customer_invite_send_claims as claims (customer_id,request_id,retry_after)
  values (p_customer,ticket,clock_timestamp()+interval '3 minutes')
  on conflict (customer_id) do update set request_id=ticket,retry_after=excluded.retry_after
  where claims.retry_after<=clock_timestamp();
  if not found then return; end if;
  return query select ticket, customer_row.email;
end;
$$;
revoke all on function public.reserve_cleverdog_invite(uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.reserve_cleverdog_invite(uuid,uuid,boolean) to service_role;
commit;
