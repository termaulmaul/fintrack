-- allow hipsterweeds as an app user (same isolation model as admin/ayuizza)

do $$
declare
  expr constant text := 'owner in (''admin'',''ayuizza'',''hipsterweeds'')';
  p record;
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
        when 'INSERT' then ' with check (' || expr || ')'
        when 'UPDATE' then ' using (' || expr || ') with check (' || expr || ')'
        else ' using (' || expr || ')'
      end
    );
  end loop;
end $$;
