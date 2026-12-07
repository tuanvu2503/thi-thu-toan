-- v1.13.1: assistants can publish text theory and assign trusted bank exams, scoped to assigned classes.
-- Run AFTER upgrade-v1.13.sql. No existing owner-only policy or RPC is widened.
begin;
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
commit;
