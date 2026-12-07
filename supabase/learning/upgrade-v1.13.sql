-- v1.13: one owner, restricted score-only assistant teachers. Run after v1.12.
begin;
alter table public.ch1_learn_members add column if not exists is_assistant boolean not null default false;
alter table public.ch1_learn_members add column if not exists assistant_classes text[] not null default '{}'::text[];
-- Do not silently choose an owner if there are several old teacher accounts.
do $$ begin
 if (select count(*) from public.ch1_learn_members where is_teacher and not is_assistant)<>1 then
  raise exception 'Cần đúng một tài khoản giáo viên chính hiện có. Dừng nâng cấp để kiểm tra tài khoản.';
 end if;
end $$;
create unique index if not exists ch1_single_owner on public.ch1_learn_members(is_teacher) where is_teacher and not is_assistant;
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.ch1_learn_members'::regclass and conname='ch1_assistant_role_check') then
 alter table public.ch1_learn_members add constraint ch1_assistant_role_check check ((is_assistant and is_teacher) or (not is_assistant and cardinality(assistant_classes)=0));
 end if;
end $$;
-- All pre-existing teacher-only policies/RPCs (including Drive and AI) now mean owner only.
create or replace function public.ch1_learn_teacher() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.ch1_learn_members where id=auth.uid() and is_teacher and not is_assistant);
$$;
-- Neither owner nor assistant may inherit student permissions via class_name.
create or replace function public.ch1_learn_class() returns text
language sql stable security definer set search_path='' as $$
 select class_name from public.ch1_learn_members where id=auth.uid() and not is_teacher;
$$;
revoke all on function public.ch1_learn_teacher(),public.ch1_learn_class() from public,anon,authenticated;
grant execute on function public.ch1_learn_teacher(),public.ch1_learn_class() to authenticated;
-- Account creation/edit remains service-side; allow only the service role to read class metadata for validation.
grant select on public.ch1_classrooms to service_role;
-- No direct RLS policy grants assistants access to other members or raw attempts.
-- Explicitly return only names and scores from dedicated security-definer endpoints.
create or replace function public.ch1_assistant_has_class(p_class text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.ch1_learn_members m where m.id=auth.uid() and m.is_teacher and m.is_assistant and p_class=any(m.assistant_classes));
$$;
create or replace function public.ch1_assistant_students(p_class text)
returns table(id uuid,display_name text)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ch1_assistant_has_class(p_class) then raise exception 'Không có quyền xem lớp.' using errcode='42501'; end if;
 return query select m.id,m.display_name from public.ch1_learn_members m where not m.is_teacher and m.class_name=p_class;
end $$;
create or replace function public.ch1_assistant_scores(p_class text,p_student uuid)
returns table(task_id uuid,title text,submitted_at timestamptz,points numeric,max_points numeric)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ch1_assistant_has_class(p_class) or not exists(select 1 from public.ch1_learn_members m where m.id=p_student and not m.is_teacher and m.class_name=p_class) then
 raise exception 'Không có quyền xem học sinh.' using errcode='42501'; end if;
 return query select a.task_id,t.title,a.submitted_at,a.points,a.max_points from public.ch1_learn_attempts a join public.ch1_learn_tasks t on t.id=a.task_id where a.student_id=p_student and t.class_name=p_class;
end $$;
revoke all on function public.ch1_assistant_has_class(text),public.ch1_assistant_students(text),public.ch1_assistant_scores(text,uuid) from public,anon,authenticated;
grant execute on function public.ch1_assistant_students(text),public.ch1_assistant_scores(text,uuid) to authenticated;
-- Ensure members cannot update their own role directly even if a broad grant was added previously.
revoke insert,update,delete,truncate,references,trigger on public.ch1_learn_members from public,anon,authenticated;
commit;
