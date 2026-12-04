-- Structural guarantees: every public table is tenant-scoped and RLS-protected.
begin;
select plan(5);

select is(
  (select array_agg(c.relname::text order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  null,
  'every table in public has row level security enabled'
);

select is(
  (select array_agg(t.table_name::text order by t.table_name)
     from information_schema.tables t
    where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and not exists (select 1 from information_schema.columns c
                       where c.table_schema = 'public' and c.table_name = t.table_name
                         and c.column_name = 'hotel_id')),
  null,
  'every table in public has a hotel_id column'
);

select is(
  (select array_agg(distinct table_name::text)
     from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated')
      and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')),
  null,
  'client roles hold no TRUNCATE / REFERENCES / TRIGGER privileges (TRUNCATE bypasses RLS)'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'robot_credentials'
      and grantee in ('anon', 'authenticated')),
  0,
  'client roles have no privileges at all on robot_credentials'
);

select is(
  (select array_agg(p.proname::text order by p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))),
  null,
  'every SECURITY DEFINER function in public pins its search_path'
);

select * from finish();
rollback;
