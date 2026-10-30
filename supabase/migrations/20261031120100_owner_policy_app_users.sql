-- owner whitelist now comes from public.app_users, so adding a user needs no code change
-- note: a fresh database has no app_users rows, so all RLS access stays closed until users are inserted

do $$
declare p record;
begin
  for p in
    select policyname, tablename, cmd
    from pg_policies
    where schemaname = 'public'
      and tablename in ('categories', 'transactions', 'user_budgets')
  loop
    execute format(
      'alter policy %I on public.%I to anon, authenticated%s',
      p.policyname,
      p.tablename,
      case p.cmd
        when 'INSERT' then ' with check (public.is_app_owner(owner))'
        when 'UPDATE' then ' using (public.is_app_owner(owner)) with check (public.is_app_owner(owner))'
        else ' using (public.is_app_owner(owner))'
      end
    );
  end loop;
end $$;
