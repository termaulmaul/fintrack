-- Fintrack Supabase schema + RLS

create extension if not exists "pgcrypto";

create table if not exists public.categories (
  id text not null,
  owner text not null,
  name text not null,
  type text not null check (type in ('income','expense')),
  color text not null,
  icon text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, owner)
);

create table if not exists public.transactions (
  id text not null,
  owner text not null,
  date date not null,
  type text not null check (type in ('income','expense')),
  amount numeric(18,2) not null check (amount >= 0),
  category text not null,
  subcategory text null,
  description text not null,
  merchant text null,
  merchant_normalized text null,
  payment_method text null,
  payment_channel text null,
  institution text null,
  counterparty text null,
  parser_confidence text null,
  parser_evidence text[] null,
  parser_version text null,
  merchant_source text null,
  payment_method_source text null,
  raw_remarks text null,
  source text not null check (source in ('manual','pdf-import')),
  import_session_id text null,
  running_balance numeric(18,2) null,
  account_number text null,
  bank_name text null,
  reference_number text null,
  confidence numeric(6,5) null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, owner),
  foreign key (category, owner) references public.categories(id, owner)
);

create index if not exists idx_transactions_owner_date on public.transactions(owner, date desc);
create index if not exists idx_transactions_owner_category on public.transactions(owner, category);
create index if not exists idx_transactions_owner_type on public.transactions(owner, type);

alter table public.categories enable row level security;
alter table public.transactions enable row level security;

drop policy if exists categories_select_own on public.categories;
drop policy if exists categories_insert_own on public.categories;
drop policy if exists categories_update_own on public.categories;
drop policy if exists categories_delete_own on public.categories;

create policy categories_select_own
on public.categories for select
to anon, authenticated
using (owner = 'admin');

create policy categories_insert_own
on public.categories for insert
to anon, authenticated
with check (owner = 'admin');

create policy categories_update_own
on public.categories for update
to anon, authenticated
using (owner = 'admin')
with check (owner = 'admin');

create policy categories_delete_own
on public.categories for delete
to anon, authenticated
using (owner = 'admin');

drop policy if exists transactions_select_own on public.transactions;
drop policy if exists transactions_insert_own on public.transactions;
drop policy if exists transactions_update_own on public.transactions;
drop policy if exists transactions_delete_own on public.transactions;

create policy transactions_select_own
on public.transactions for select
to anon, authenticated
using (owner = 'admin');

create policy transactions_insert_own
on public.transactions for insert
to anon, authenticated
with check (owner = 'admin');

create policy transactions_update_own
on public.transactions for update
to anon, authenticated
using (owner = 'admin')
with check (owner = 'admin');

create policy transactions_delete_own
on public.transactions for delete
to anon, authenticated
using (owner = 'admin');
