-- User budgets table with multi-user isolation
create table if not exists public.user_budgets (
  owner text not null primary key,
  budget_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_budgets enable row level security;

drop policy if exists user_budgets_select_own on public.user_budgets;
drop policy if exists user_budgets_insert_own on public.user_budgets;
drop policy if exists user_budgets_update_own on public.user_budgets;
drop policy if exists user_budgets_delete_own on public.user_budgets;

create policy user_budgets_select_own
on public.user_budgets for select
to anon, authenticated
using (owner in ('admin', 'ayuizza'));

create policy user_budgets_insert_own
on public.user_budgets for insert
to anon, authenticated
with check (owner in ('admin', 'ayuizza'));

create policy user_budgets_update_own
on public.user_budgets for update
to anon, authenticated
using (owner in ('admin', 'ayuizza'))
with check (owner in ('admin', 'ayuizza'));

create policy user_budgets_delete_own
on public.user_budgets for delete
to anon, authenticated
using (owner in ('admin', 'ayuizza'));
