begin;
-- Keep Auth inserts valid. Only an unexpired, server-reserved staff ticket
-- can create a staff role. The same transaction consumes the ticket.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  ticket_value text := new.raw_user_meta_data->>'cleverdog_staff_ticket';
  issued public.staff_registration_tickets;
begin
  if new.email is null or ticket_value is null or
     ticket_value !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return new; end if;
  delete from public.staff_registration_tickets t
    where t.email=lower(new.email) and t.ticket=ticket_value::uuid
      and t.expires_at>clock_timestamp()
      and exists (select 1 from public.admin_users a where a.id=t.requested_by and a.role='admin')
    returning t.* into issued;
  if issued.ticket is null then return new; end if;
  if exists (select 1 from public.customers c where lower(btrim(c.email))=issued.email) then
    raise exception 'Staff registration conflicts with an existing customer' using errcode='23505';
  end if;
  insert into public.admin_users(id,email,role) values (new.id,issued.email,issued.role);
  insert into public.employees(id,email,name,phone,role,is_active)
    values (new.id,issued.email,issued.name,issued.phone,issued.role,true);
  return new;
end;
$$;
create or replace trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
revoke execute on function public.handle_new_user() from public, anon, authenticated;
commit;
