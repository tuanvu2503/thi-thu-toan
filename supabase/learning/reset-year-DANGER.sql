-- DESTRUCTIVE. END OF YEAR ONLY. Export/verify backup if desired; check student list first.
-- Do NOT run during initial install. All Learning assignments, theory assignments and
-- attempts are removed, plus all student memberships. Teacher accounts and bank remain.
-- Auth users are only removed when the second option is explicitly enabled.
begin;
do $$
declare confirmation text:='NOT CONFIRMED'; delete_auth_students boolean:=false; n integer;
begin
 if confirmation<>'DELETE ALL LEARNING STUDENT DATA' then raise exception 'Reset locked. Read instructions and review preview-reset-year.sql first.';end if;
 lock table public.ch1_learn_members,public.ch1_learn_tasks,public.ch1_learn_attempts,public.ch1_learn_theory in access exclusive mode;
 create temporary table old_student_ids on commit drop as select id from public.ch1_learn_members where not is_teacher;
 select count(*) into n from old_student_ids;
 delete from public.ch1_learn_attempts;
 delete from public.ch1_learn_tasks; -- answer keys cascade
 delete from public.ch1_learn_theory;
 -- v1.11 classroom sessions/rates reset only after the same explicit confirmation.
 delete from public.ch1_class_sessions;
 delete from public.ch1_class_rates;
 delete from public.ch1_classrooms;
 delete from public.ch1_learn_members where not is_teacher;
 if delete_auth_students then delete from auth.users where id in (select id from old_student_ids);end if;
 raise notice 'Removed Learning access for % students; bank, Drive and teacher accounts retained',n;
end $$;
commit;
