-- Read-only schema and policy checks, after upgrade-v1.9.sql.
select table_name,column_name,data_type from information_schema.columns
where table_schema='public' and (table_name in ('ch1_learn_attendance','ch1_learn_fees') or (table_name='ch1_learn_members' and column_name='login_id')) order by table_name,ordinal_position;
select c.relname as table_name,c.relrowsecurity as rls_enabled from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('ch1_learn_members','ch1_learn_attendance','ch1_learn_fees');
select tablename,policyname,cmd,qual,with_check from pg_policies where schemaname='public' and tablename in ('ch1_learn_attendance','ch1_learn_fees') order by tablename,policyname;
