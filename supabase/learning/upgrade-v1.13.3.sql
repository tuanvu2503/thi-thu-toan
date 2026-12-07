-- v1.13.3 cumulative from v1.12 (also safe to rerun after v1.13/1.13.1/1.13.2).
-- Run as the project database owner in SQL Editor, during a quiet period.
-- One transaction; no live homework, key or submission is altered by this upgrade.
begin;
set local lock_timeout = '10s';
lock table public.ch1_learn_tasks, public.ch1_learn_keys, public.ch1_learn_attempts in share row exclusive mode;
-- Fingerprint every existing homework, key and submission, including all scores and JSON.
-- Temporary tables are scoped to the transaction; no personal data is returned to the editor.
create temporary table ch1_guard_tasks on commit drop as select t.id, md5(to_jsonb(t)::text) as digest from public.ch1_learn_tasks t;
create temporary table ch1_guard_keys on commit drop as select k.task_id, md5(to_jsonb(k)::text) as digest from public.ch1_learn_keys k;
create temporary table ch1_guard_attempts on commit drop as select a.task_id,a.student_id,md5(to_jsonb(a)::text) as digest from public.ch1_learn_attempts a;
-- v1.13: one owner, restricted score-only assistant teachers. Run after v1.12.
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

-- v1.13.1: assistants can publish text theory and assign trusted bank exams, scoped to assigned classes.
-- Run AFTER upgrade-v1.13.sql. No existing owner-only policy or RPC is widened.
-- Serialize authorization against updates/deletion of the assistant's member row for writes.
create or replace function public.ch1_assistant_assert_write_class(p_class text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.ch1_learn_members m where m.id=auth.uid() and m.is_teacher and m.is_assistant and p_class=any(m.assistant_classes) for share;
 if not found then raise exception 'Không có quyền quản lý lớp này.' using errcode='42501'; end if;
 if not exists(select 1 from public.ch1_learn_members m where m.class_name=p_class and not m.is_teacher) then raise exception 'Lớp chưa có học sinh.'; end if;
end $$;
create or replace function public.ch1_assistant_add_theory(p_class text,p_week date,p_title text,p_body text) returns uuid
language plpgsql security definer set search_path='' as $$
declare tid uuid;
begin
 perform public.ch1_assistant_assert_write_class(p_class);
 if p_week is null or extract(isodow from p_week)<>1 or length(btrim(coalesce(p_title,''))) not between 1 and 160 or length(btrim(coalesce(p_body,''))) not between 1 and 30000 then raise exception 'Tuần, tiêu đề hoặc nội dung không hợp lệ.'; end if;
 insert into public.ch1_learn_theory(class_name,week_start,title,body) values(p_class,p_week,btrim(p_title),btrim(p_body)) returning id into tid;
 return tid;
end $$;
-- Only a catalogue of assignable exams, never grading keys, raw exam JSON or Drive IDs.
create or replace function public.ch1_assistant_catalog(p_class text)
returns table(id uuid,title text,question_count integer,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ch1_assistant_has_class(p_class) then raise exception 'Không có quyền xem lớp.' using errcode='42501'; end if;
 return query select b.id,b.title,b.question_count,b.created_at from public.ch1_learn_bank b where not b.archived order by b.created_at desc,b.id;
end $$;
create or replace function public.ch1_assistant_assign(p_bank uuid,p_class text,p_week date,p_due date,p_title text,p_minutes integer,p_show boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare b public.ch1_learn_bank; doc jsonb; clean jsonb; tid uuid;
begin
 perform public.ch1_assistant_assert_write_class(p_class);
 if p_week is null or extract(isodow from p_week)<>1 or p_due is null or p_due<p_week or length(btrim(coalesce(p_title,''))) not between 1 and 160 or p_show is null or (p_minutes is not null and p_minutes not between 1 and 300) then raise exception 'Thiết lập bài tập không hợp lệ.'; end if;
 select * into b from public.ch1_learn_bank where id=p_bank and not archived for share;
 if not found then raise exception 'Đề không còn trong kho.'; end if;
 -- The exam and topics come exclusively from the owner-managed database, not the client.
 doc:=b.exam||jsonb_build_object('timed',p_minutes is not null,'minutes',p_minutes);
 perform public.ch1_bank_validate(doc);
 doc:=doc||jsonb_build_object('title',btrim(p_title),'scoring',coalesce(doc->'scoring','{"mc":0.25,"tf":[0.1,0.25,0.5,1],"short":0.5}'::jsonb));
 select jsonb_agg(q.value-'answer'-'solution' order by q.ord) into clean from jsonb_array_elements(doc->'questions') with ordinality q(value,ord);
 insert into public.ch1_learn_tasks(class_name,week_start,due_on,title,exam_slug,exam,topics,bank_id,show_review)
 values(p_class,p_week,p_due,btrim(p_title),b.import_key,doc||jsonb_build_object('questions',clean,'publicAnswers',false),b.topics,b.id,p_show) returning id into tid;
 insert into public.ch1_learn_keys(task_id,exam) values(tid,doc);
 return tid;
end $$;
-- Return only class-scoped titles/dates/status, not student answers or file identifiers.
create or replace function public.ch1_assistant_week_content(p_class text,p_week date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ch1_assistant_has_class(p_class) then raise exception 'Không có quyền xem lớp.' using errcode='42501'; end if;
 if p_week is null or extract(isodow from p_week)<>1 then raise exception 'Tuần không hợp lệ.'; end if;
 return jsonb_build_object('theory',coalesce((select jsonb_agg(jsonb_build_object('title',t.title,'created_at',t.created_at) order by t.created_at,t.id) from public.ch1_learn_theory t where t.class_name=p_class and t.week_start=p_week),'[]'::jsonb),
 'tasks',coalesce((select jsonb_agg(jsonb_build_object('title',t.title,'due_on',t.due_on,'show_review',t.show_review,'minutes',t.exam->'minutes','submitted',(select count(*) from public.ch1_learn_attempts a join public.ch1_learn_members m on m.id=a.student_id where a.task_id=t.id and m.class_name=p_class and not m.is_teacher)) order by t.created_at,t.id) from public.ch1_learn_tasks t where t.class_name=p_class and t.week_start=p_week),'[]'::jsonb));
end $$;
revoke all on function public.ch1_assistant_assert_write_class(text),public.ch1_assistant_add_theory(text,date,text,text),public.ch1_assistant_catalog(text),public.ch1_assistant_assign(uuid,text,date,date,text,integer,boolean),public.ch1_assistant_week_content(text,date) from public,anon,authenticated;
grant execute on function public.ch1_assistant_add_theory(text,date,text,text),public.ch1_assistant_catalog(text),public.ch1_assistant_assign(uuid,text,date,date,text,integer,boolean),public.ch1_assistant_week_content(text,date) to authenticated;

-- v1.13.2: paginatable, safe homework history. No raw exam or key in these results.
create or replace function public.ch1_owner_homework_counts()
returns table(task_id uuid,submitted bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ch1_learn_teacher() then raise exception 'Tài khoản không có quyền xem toàn bộ bài tập.' using errcode='42501';end if;
 return query select t.id,count(m.id) from public.ch1_learn_tasks t
 left join public.ch1_learn_attempts a on a.task_id=t.id
 left join public.ch1_learn_members m on m.id=a.student_id and not m.is_teacher and m.class_name=t.class_name
 group by t.id;
end $$;
create or replace function public.ch1_assistant_homework_history(p_class text)
returns table(id uuid,class_name text,week_start date,due_on date,title text,show_review boolean,minutes integer,submitted bigint,total bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ch1_assistant_has_class(p_class) then raise exception 'Không có quyền xem lớp này.' using errcode='42501';end if;
 return query select t.id,t.class_name,t.week_start,t.due_on,t.title,t.show_review,
 case when t.exam->>'timed'='true' and t.exam->>'minutes' ~ '^[0-9]{1,3}$' then (t.exam->>'minutes')::integer else null end,
 (select count(*) from public.ch1_learn_attempts a join public.ch1_learn_members m on m.id=a.student_id and not m.is_teacher and m.class_name=p_class where a.task_id=t.id),
 (select count(*) from public.ch1_learn_members m where not m.is_teacher and m.class_name=p_class)
 from public.ch1_learn_tasks t where t.class_name=p_class;
end $$;
revoke all on function public.ch1_owner_homework_counts(),public.ch1_assistant_homework_history(text) from public,anon,authenticated;
grant execute on function public.ch1_owner_homework_counts(),public.ch1_assistant_homework_history(text) to authenticated;
-- v1.13.3: read-only submitted attempts in assigned classes, never raw table access.
-- Check BOTH the assignment class and the student's current class.
create or replace function public.ch1_assistant_submitted_task(p_task uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.ch1_learn_tasks t
 join public.ch1_learn_attempts a on a.task_id=t.id
 join public.ch1_learn_members s on s.id=a.student_id and not s.is_teacher and s.class_name=t.class_name
 where t.id=p_task and public.ch1_assistant_has_class(t.class_name));
$$;
create or replace function public.ch1_assistant_attempt_detail(p_task uuid,p_student uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 select jsonb_build_object('student_name',s.display_name,'task',jsonb_build_object('id',t.id,'exam_slug',t.exam_slug,'exam',t.exam,'bank_id',t.bank_id,'show_review',t.show_review),'attempt',to_jsonb(a)) into result
 from public.ch1_learn_tasks t join public.ch1_learn_attempts a on a.task_id=t.id
 join public.ch1_learn_members s on s.id=a.student_id and not s.is_teacher and s.class_name=t.class_name
 where t.id=p_task and s.id=p_student and public.ch1_assistant_has_class(t.class_name);
 if result is null then raise exception 'Không có quyền xem bài làm hoặc học sinh chưa nộp.' using errcode='42501'; end if;
 return result;
end $$;
create or replace function public.ch1_assistant_task_results(p_class text,p_task uuid)
returns table(student_id uuid,display_name text,submitted_at timestamptz,points numeric,max_points numeric)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ch1_assistant_has_class(p_class) or not exists(select 1 from public.ch1_learn_tasks t where t.id=p_task and t.class_name=p_class) then raise exception 'Không có quyền xem bài tập.' using errcode='42501'; end if;
 return query select s.id,s.display_name,a.submitted_at,a.points,a.max_points from public.ch1_learn_attempts a join public.ch1_learn_members s on s.id=a.student_id and not s.is_teacher and s.class_name=p_class where a.task_id=p_task;
end $$;
revoke all on function public.ch1_assistant_submitted_task(uuid),public.ch1_assistant_attempt_detail(uuid,uuid),public.ch1_assistant_task_results(text,uuid) from public,anon,authenticated;
grant execute on function public.ch1_assistant_attempt_detail(uuid,uuid),public.ch1_assistant_task_results(text,uuid) to authenticated;
-- Existing Drive Worker uses these RPCs. Keep owner/student rules unchanged;
-- only task files with a submitted attempt in the assigned class gain access.
create or replace function public.ch1_drive_task_mode(p_task uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.ch1_learn_tasks t join public.ch1_learn_bank b on b.id=t.bank_id where t.id=p_task and auth.uid() is not null and (public.ch1_learn_teacher() or t.class_name=public.ch1_learn_class() or public.ch1_assistant_submitted_task(t.id)) and b.drive_manifest is not null);
$$;
create or replace function public.ch1_bank_task_assets(p_task uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.ch1_learn_tasks; doc jsonb; result jsonb; refs text[];
begin
 if auth.uid() is null then raise exception 'Cần đăng nhập'; end if;
 select * into t from public.ch1_learn_tasks where id=p_task and (public.ch1_learn_teacher() or class_name=public.ch1_learn_class() or public.ch1_assistant_submitted_task(p_task));
 if not found then raise exception 'Không có quyền xem bài'; end if;
 if t.bank_id is null then return '{}'::jsonb; end if;
 doc:=t.exam->'questions';
 if public.ch1_learn_teacher() or public.ch1_assistant_submitted_task(t.id) then select exam->'questions' into doc from public.ch1_learn_keys where task_id=t.id;
 else select review into doc from public.ch1_learn_attempts where task_id=t.id and student_id=auth.uid() and t.show_review;
  if not found then doc:=t.exam->'questions'; end if;
 end if;
 refs:=public.ch1_bank_image_refs(doc);
 select coalesce(jsonb_object_agg(a.key,a.value),'{}'::jsonb) into result
 from public.ch1_learn_bank b cross join lateral jsonb_each(b.assets) a
 where b.id=t.bank_id and a.key=any(refs);
 return result;
end $$;
create or replace function public.ch1_drive_resolve(p_kind text,p_id uuid,p_path text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m jsonb; a jsonb; fid text; mime text; can_review boolean:=false; t public.ch1_learn_tasks;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_kind='theory' then
  if p_path<>'pdf' then raise exception 'Access denied'; end if;
  select drive_file into fid from public.ch1_learn_theory where id=p_id and (public.ch1_learn_teacher() or class_name=public.ch1_learn_class());
  mime:='application/pdf';
 else
  if p_kind='bank' and public.ch1_learn_teacher() then
   select drive_manifest into m from public.ch1_learn_bank where id=p_id; can_review:=true;
  elsif p_kind='task' then
   select * into t from public.ch1_learn_tasks where id=p_id and (public.ch1_learn_teacher() or class_name=public.ch1_learn_class() or public.ch1_assistant_submitted_task(p_id));
   if not found then raise exception 'Access denied'; end if;
   select drive_manifest into m from public.ch1_learn_bank where id=t.bank_id;
   can_review:=public.ch1_learn_teacher() or public.ch1_assistant_submitted_task(t.id) or (t.show_review and exists(select 1 from public.ch1_learn_attempts where task_id=t.id and student_id=auth.uid()));
  else raise exception 'Access denied'; end if;
  if p_path='questions' then fid:=m->>'questions';mime:='application/json';
  elsif p_path='review' and can_review then fid:=m->>'review';mime:='application/json';
  elsif p_path ~ '^assets/[a-f0-9]+\.(svg|png|jpe?g|webp)$' then
   a:=m->'assets'->p_path;
   if can_review or a->>'public'='true' then fid:=a->>'id'; end if;
   mime:=case regexp_replace(p_path,'^.*\.','') when 'svg' then 'image/svg+xml' when 'png' then 'image/png' when 'webp' then 'image/webp' else 'image/jpeg' end;
  end if;
 end if;
 if fid is null or fid !~ '^[A-Za-z0-9_-]{8,200}$' then raise exception 'Access denied or file not found'; end if;
 return jsonb_build_object('id',fid,'mime',mime);
end $$;
revoke all on function public.ch1_drive_task_mode(uuid),public.ch1_bank_task_assets(uuid),public.ch1_drive_resolve(text,uuid,text) from public,anon,authenticated;
grant execute on function public.ch1_drive_task_mode(uuid),public.ch1_bank_task_assets(uuid),public.ch1_drive_resolve(text,uuid,text) to authenticated;

-- Any mismatch aborts the ENTIRE transaction, including the permission upgrade.
do $$ begin
 if (select count(*) from pg_temp.ch1_guard_tasks)<>(select count(*) from public.ch1_learn_tasks) or exists(select 1 from pg_temp.ch1_guard_tasks g left join public.ch1_learn_tasks t on t.id=g.id where g.digest is distinct from md5(to_jsonb(t)::text)) then raise exception 'DỪNG: dữ liệu bài tập đã thay đổi; hủy nâng cấp.'; end if;
 if (select count(*) from pg_temp.ch1_guard_keys)<>(select count(*) from public.ch1_learn_keys) or exists(select 1 from pg_temp.ch1_guard_keys g left join public.ch1_learn_keys k on k.task_id=g.task_id where g.digest is distinct from md5(to_jsonb(k)::text)) then raise exception 'DỪNG: dữ liệu đáp án đã thay đổi; hủy nâng cấp.'; end if;
 if (select count(*) from pg_temp.ch1_guard_attempts)<>(select count(*) from public.ch1_learn_attempts) or exists(select 1 from pg_temp.ch1_guard_attempts g left join public.ch1_learn_attempts a on a.task_id=g.task_id and a.student_id=g.student_id where g.digest is distinct from md5(to_jsonb(a)::text)) then raise exception 'DỪNG: dữ liệu bài nộp/điểm đã thay đổi; hủy nâng cấp.'; end if;
 raise notice 'PASS: giữ nguyên % bài tập, % bộ đáp án, % bài nộp và điểm.', (select count(*) from pg_temp.ch1_guard_tasks),(select count(*) from pg_temp.ch1_guard_keys),(select count(*) from pg_temp.ch1_guard_attempts);
end $$;
commit;
