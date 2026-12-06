-- v1.9.1: teacher-only deletion of an assignment and its submitted results.
-- Installing this function does not delete existing data.
begin;
create or replace function public.ch1_learn_delete_task(p_task uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or not public.ch1_learn_teacher() then
  raise exception 'Chỉ giáo viên được xóa bài tập' using errcode='42501';
 end if;
 -- Lock the assignment before deleting attempts: concurrent submissions cannot
 -- acquire the foreign-key lock until this transaction finishes.
 perform 1 from public.ch1_learn_tasks where id=p_task for update;
 if not found then
  raise exception 'Bài tập không còn tồn tại. Hãy tải lại trang.';
 end if;
 delete from public.ch1_learn_attempts where task_id=p_task;
 -- Answer-key rows are removed by the existing ON DELETE CASCADE constraint.
 delete from public.ch1_learn_tasks where id=p_task;
 -- Do not delete bank entries, Drive files, accounts, attendance or fees.
end $$;
revoke all on function public.ch1_learn_delete_task(uuid) from public,anon,authenticated;
grant execute on function public.ch1_learn_delete_task(uuid) to authenticated;
commit;
