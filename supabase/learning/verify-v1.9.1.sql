-- Transactional test: requires one teacher and one student; no real Drive files.
-- All test inserts/deletions are rolled back.
begin;
do $$
declare teacher_id uuid; student_id uuid; cls text; bid uuid; tid uuid; other_id uuid; denied boolean; res public.ch1_learn_attempts;
 k text:='test-'||replace(gen_random_uuid()::text,'-','');
 d jsonb:='{"schema":1,"title":"__TEST v1.9.1__","timed":false,"minutes":null,"publicAnswers":true,"scoring":{"mc":0.25,"tf":[0.1,0.25,0.5,1],"short":0.5},"questions":[{"id":"q1","kind":"short","stem":[],"answer":"2"}]}'::jsonb;
 m jsonb:='{"questions":"questionFile123","review":"reviewFile123","assets":{}}'::jsonb;
 monday date:=date_trunc('week',current_date)::date;
begin
 select id into teacher_id from public.ch1_learn_members where is_teacher limit 1;
 select id,class_name into student_id,cls from public.ch1_learn_members where not is_teacher limit 1;
 if teacher_id is null or student_id is null then raise exception 'Need one teacher and one student'; end if;
 if has_function_privilege('anon','public.ch1_learn_delete_task(uuid)','EXECUTE') or not has_function_privilege('authenticated','public.ch1_learn_delete_task(uuid)','EXECUTE') then raise exception 'Unsafe function privileges'; end if;
 perform set_config('request.jwt.claim.sub',teacher_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher_id,'role','authenticated')::text,true);
 bid:=public.ch1_drive_publish(k,d,m);
 tid:=public.ch1_bank_assign(bid,cls,monday,monday+6,'__TEST v1.9.1__','{}');
 other_id:=public.ch1_bank_assign(bid,cls,monday,monday+6,'__TEST v1.9.1__','{}');
 perform set_config('request.jwt.claim.sub',student_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',student_id,'role','authenticated')::text,true);
 res:=public.ch1_learn_submit(tid,'{"q1":"2"}');
 res:=public.ch1_learn_submit(other_id,'{"q1":"2"}');
 denied:=false;begin perform public.ch1_learn_delete_task(tid);exception when insufficient_privilege then denied:=true;end;
 if not denied or not exists(select 1 from public.ch1_learn_attempts where task_id=tid) then raise exception 'Student delete not denied';end if;
 perform set_config('request.jwt.claim.sub',teacher_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher_id,'role','authenticated')::text,true);
 perform public.ch1_learn_delete_task(tid);
 if exists(select 1 from public.ch1_learn_tasks where id=tid) or exists(select 1 from public.ch1_learn_attempts where task_id=tid) or exists(select 1 from public.ch1_learn_keys where task_id=tid) then raise exception 'Assignment deletion incomplete';end if;
 if not exists(select 1 from public.ch1_learn_bank where id=bid) or not exists(select 1 from public.ch1_learn_tasks where id=other_id) or not exists(select 1 from public.ch1_learn_attempts where task_id=other_id) then raise exception 'Unrelated data removed';end if;
 perform set_config('request.jwt.claim.sub',student_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',student_id,'role','authenticated')::text,true);
 denied:=false;begin perform public.ch1_learn_submit(tid,'{"q1":"2"}');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Deleted assignment accepts submission';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',tid,'review');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Deleted assignment exposes review';end if;
 raise notice 'PASS: teacher-only deletion, score cleanup, bank preservation, same-title assignment preservation, deleted task access denied';
end $$;
rollback;
