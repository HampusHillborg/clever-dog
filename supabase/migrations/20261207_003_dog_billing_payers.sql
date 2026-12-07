-- A billing association is separate from customer portal access.
begin;
create table public.dog_billing_payers (
  dog_id uuid primary key,
  customer_id uuid not null,
  foreign key (customer_id, dog_id)
    references public.customer_dogs(customer_id, dog_id) on delete cascade
);
alter table public.dog_billing_payers enable row level security;
revoke all on table public.dog_billing_payers from public, anon, authenticated;
grant select, insert, update on table public.dog_billing_payers to authenticated;
create policy billing_payers_managers_only on public.dog_billing_payers
  for all to authenticated
  using (exists (select 1 from public.admin_users
    where id = auth.uid() and role in ('admin','platschef')))
  with check (exists (select 1 from public.admin_users
    where id = auth.uid() and role in ('admin','platschef')));
commit;
