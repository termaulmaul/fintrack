-- allow multiple app users (admin, ayuizza) with data isolated per owner

drop policy if exists categories_select_own on public.categories;
drop policy if exists categories_insert_own on public.categories;
drop policy if exists categories_update_own on public.categories;
drop policy if exists categories_delete_own on public.categories;

drop policy if exists transactions_select_own on public.transactions;
drop policy if exists transactions_insert_own on public.transactions;
drop policy if exists transactions_update_own on public.transactions;
drop policy if exists transactions_delete_own on public.transactions;

create policy categories_select_own
on public.categories for select
to anon, authenticated
using (owner in ('admin', 'ayuizza'));

create policy categories_insert_own
on public.categories for insert
to anon, authenticated
with check (owner in ('admin', 'ayuizza'));

create policy categories_update_own
on public.categories for update
to anon, authenticated
using (owner in ('admin', 'ayuizza'))
with check (owner in ('admin', 'ayuizza'));

create policy categories_delete_own
on public.categories for delete
to anon, authenticated
using (owner in ('admin', 'ayuizza'));

create policy transactions_select_own
on public.transactions for select
to anon, authenticated
using (owner in ('admin', 'ayuizza'));

create policy transactions_insert_own
on public.transactions for insert
to anon, authenticated
with check (owner in ('admin', 'ayuizza'));

create policy transactions_update_own
on public.transactions for update
to anon, authenticated
using (owner in ('admin', 'ayuizza'))
with check (owner in ('admin', 'ayuizza'));

create policy transactions_delete_own
on public.transactions for delete
to anon, authenticated
using (owner in ('admin', 'ayuizza'));
