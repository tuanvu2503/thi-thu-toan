-- Read-only. Review counts before year reset.
select 'students' as item,count(*) as total from public.ch1_learn_members where not is_teacher
union all select 'teachers',count(*) from public.ch1_learn_members where is_teacher
union all select 'attempts',count(*) from public.ch1_learn_attempts
union all select 'assignments',count(*) from public.ch1_learn_tasks
union all select 'theory assignments',count(*) from public.ch1_learn_theory
union all select 'exam bank (retained)',count(*) from public.ch1_learn_bank;
select pg_size_pretty(pg_database_size(current_database())) as database_size;
