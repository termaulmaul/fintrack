-- app users live in the database, not in the client bundle
-- password_hash is a bcrypt digest (pgcrypto crypt), never plaintext

create extension if not exists "pgcrypto";

create table if not exists public.app_users (
  username text primary key,
  password_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.app_users enable row level security;

revoke all on public.app_users from anon, authenticated;

-- owner whitelist for RLS, readable without exposing the table itself
create or replace function public.is_app_owner(p_owner text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.app_users where username = p_owner);
$$;

-- verifies credentials server-side and returns the canonical username, or null
create or replace function public.app_login(p_username text, p_password text)
returns text
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select u.username
  from public.app_users u
  where u.username = lower(trim(p_username))
    and u.password_hash = crypt(p_password, u.password_hash);
$$;

revoke all on function public.is_app_owner(text) from public;
revoke all on function public.app_login(text, text) from public;
grant execute on function public.is_app_owner(text) to anon, authenticated;
grant execute on function public.app_login(text, text) to anon, authenticated;
