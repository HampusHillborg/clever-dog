begin;
create table public.staff_registration_tickets (
  email text primary key,
  ticket uuid not null unique,
  role text not null check (role in ('admin','platschef','employee')),
  name text not null,
  phone text,
  requested_by uuid not null,
  expires_at timestamptz not null
);
alter table public.staff_registration_tickets enable row level security;
revoke all on public.staff_registration_tickets from public, anon, authenticated;

create function public.reserve_cleverdog_staff(p_actor uuid,p_email text,p_name text,p_phone text,p_role text)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  addr text := lower(btrim(p_email));
  nonce uuid := gen_random_uuid();
begin
  if not exists (select 1 from public.admin_users a where a.id=p_actor and a.role='admin') then
    raise exception 'Staff registration unavailable' using errcode='42501';
  end if;
  if addr is null or length(addr)>254 or addr !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or coalesce(length(btrim(p_name)),0) not between 1 and 120
     or length(coalesce(p_phone,'')) > 40
     or p_role is null or p_role not in ('admin','platschef','employee') then
    raise exception 'Staff registration unavailable' using errcode='22023';
  end if;
  if exists (select 1 from auth.users u where lower(u.email)=addr)
     or exists (select 1 from public.customers c where lower(btrim(c.email))=addr)
     or exists (select 1 from public.admin_users a where lower(a.email)=addr)
     or exists (select 1 from public.employees e where lower(e.email)=addr) then
    raise exception 'Staff registration unavailable' using errcode='23505';
  end if;
  delete from public.staff_registration_tickets where expires_at <= clock_timestamp();
  insert into public.staff_registration_tickets(email,ticket,role,name,phone,requested_by,expires_at)
  values (addr,nonce,p_role,btrim(p_name),nullif(btrim(p_phone),''),p_actor,clock_timestamp()+interval '3 minutes')
  on conflict (email) do nothing;
  if not found then return null; end if;
  return nonce;
end;
$$;
revoke all on function public.reserve_cleverdog_staff(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.reserve_cleverdog_staff(uuid,text,text,text,text) to service_role;

create function public.release_cleverdog_staff(p_ticket uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  delete from public.staff_registration_tickets where ticket=p_ticket;
$$;
revoke all on function public.release_cleverdog_staff(uuid) from public, anon, authenticated;
grant execute on function public.release_cleverdog_staff(uuid) to service_role;
commit;
