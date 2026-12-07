-- Run AFTER upgrade-v1.12.sql. Requires an existing teacher and student. Everything rolls back.
begin;
do $$
declare teacher_id uuid; student_id uuid; cls text; bid uuid; bid2 uuid; tid uuid; denied boolean; a public.ch1_learn_attempts; v jsonb; k text:='test-'||replace(gen_random_uuid()::text,'-',''); monday date:=date_trunc('week',current_date)::date; n int;
 d jsonb:='{"schema":1,"title":"__TEST v1.12__","timed":false,"minutes":null,"publicAnswers":true,"scoring":{"mc":0.25,"tf":[0.1,0.25,0.5,1],"short":0.5},"questions":[{"id":"q1","kind":"short","stem":[],"answer":"2"}]}';
 m jsonb:='{"questions":"questionFile123","review":"reviewFile123","assets":{"assets/aa.png":{"id":"questionImage123","public":true},"assets/bb.svg":{"id":"solutionImage123","public":false}}}';
begin
 select id into teacher_id from public.ch1_learn_members where is_teacher limit 1;
 select id,class_name into student_id,cls from public.ch1_learn_members where not is_teacher limit 1;
 if teacher_id is null or student_id is null then raise exception 'Need one teacher and one student'; end if;
 if has_function_privilege('authenticated','public.ch1_submit_private(uuid,jsonb)','EXECUTE') or has_function_privilege('anon','public.ch1_my_attempts()','EXECUTE') or has_function_privilege('anon','public.ch1_bank_manifest(uuid)','EXECUTE') then raise exception 'Unsafe RPC grants'; end if;
 perform set_config('request.jwt.claim.sub',teacher_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher_id,'role','authenticated')::text,true);
 bid:=public.ch1_drive_publish(k,d,m);
 bid2:=public.ch1_drive_publish(k||'-2',d,jsonb_set(m,'{review}','"reviewNew123"'));
 perform public.ch1_bank_topics(bid,'{"q1":"Toán 12 - Xác suất"}');
 tid:=public.ch1_homework_assign(bid,cls,monday,monday+6,'__TEST v1.12__','{"q1":"Toán 12 - Xác suất"}',45,false);
 if (select exam->>'minutes' from public.ch1_learn_tasks where id=tid)<>'45' then raise exception 'Assignment timer failed'; end if;
 perform public.ch1_bank_supplement(bid,bid2);
 if exists(select 1 from public.ch1_bank_list() where id=bid2) then raise exception 'Supplement copy not archived';end if;
 perform set_config('request.jwt.claim.sub',student_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',student_id,'role','authenticated')::text,true);
 a:=public.ch1_learn_submit(tid,'{"q1":"2"}');
 if a.points<>0.5 or a.review<>'[]'::jsonb or a.answers<>'{}'::jsonb then raise exception 'Hidden submit leaked or score wrong';end if;
 select * into a from public.ch1_my_attempts() where task_id=tid;
 if not found or a.points<>0.5 or a.review<>'[]'::jsonb then raise exception 'Hidden score history failed';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',tid,'review');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Hidden review leaked';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',tid,'assets/bb.svg');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Hidden solution image leaked';end if;
 denied:=false;begin perform public.ch1_homework_review(tid,true);exception when raise_exception then denied:=true;end;if not denied then raise exception 'Student can release review';end if;
 -- Simulate the actual API role, not SQL editor owner.
 execute 'set local role authenticated';
 select count(*) into n from public.ch1_learn_attempts where task_id=tid;
 if n<>0 then raise exception 'RLS leaked hidden attempt';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',teacher_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher_id,'role','authenticated')::text,true);
 perform public.ch1_homework_review(tid,true);
 perform public.ch1_bank_archive(bid);
 if exists(select 1 from public.ch1_bank_list() where id=bid) then raise exception 'Archive failed';end if;
 perform set_config('request.jwt.claim.sub',student_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',student_id,'role','authenticated')::text,true);
 select * into a from public.ch1_my_attempts() where task_id=tid;
 if a.points<>0.5 or jsonb_array_length(a.review)<>1 then raise exception 'Released history wrong';end if;
 if public.ch1_drive_resolve('task',tid,'review')->>'id'<>'reviewNew123' then raise exception 'Supplement not available for existing task';end if;
 if public.ch1_drive_resolve('task',tid,'questions')->>'id'<>'questionFile123' then raise exception 'Original questions changed';end if;
 execute 'set local role authenticated';
 select count(*) into n from public.ch1_learn_attempts where task_id=tid;
 if n<>1 then raise exception 'RLS denied released attempt';end if;
 execute 'reset role';
end $$;
do $$
declare u uuid; cls text; teacher_id uuid; d date; d2 date; sess jsonb; sid uuid; n int;
begin
 select id into teacher_id from public.ch1_learn_members where is_teacher limit 1;
 select id,class_name into u,cls from public.ch1_learn_members where not is_teacher limit 1;
 perform set_config('request.jwt.claim.sub',teacher_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher_id,'role','authenticated')::text,true);
 -- Find two unused historical days for this class; nothing is persisted.
 select x::date into d from generate_series(current_date-730,current_date-2,interval '1 day') x
 where not exists(select 1 from public.ch1_class_sessions s where s.class_name=cls and s.lesson_date=x::date)
 and not exists(select 1 from public.ch1_learn_attendance a join public.ch1_learn_members m on m.id=a.student_id where m.class_name=cls and a.lesson_date=x::date) limit 1;
 select x::date into d2 from generate_series(current_date-730,current_date-1,interval '1 day') x
 where x::date<>d and not exists(select 1 from public.ch1_class_sessions s where s.class_name=cls and s.lesson_date=x::date)
 and not exists(select 1 from public.ch1_learn_attendance a join public.ch1_learn_members m on m.id=a.student_id where m.class_name=cls and a.lesson_date=x::date) limit 1;
 if d is null or d2 is null then raise exception 'No empty dates for rollback attendance test';end if;
 sess:=public.ch1_classroom('create_session',jsonb_build_object('class',cls,'day',d,'time','17:55'));
 sid:=(sess->>'id')::uuid;
 sess:=public.ch1_classroom('save',jsonb_build_object('class',cls,'id',sid,'revision',0,'present',jsonb_build_array(u)));
 perform public.ch1_classroom('move_session',jsonb_build_object('class',cls,'id',sid,'revision',1,'day',d2,'time','18:05'));
 sess:=public.ch1_classroom('session',jsonb_build_object('class',cls,'id',sid));
 if sess->>'lesson_date'<>d2::text or not exists(select 1 from jsonb_array_elements(sess->'rows') r where r->>'id'=u::text and r->>'present'='true') then raise exception 'Attendance migration failed';end if;
 if exists(select 1 from public.ch1_learn_attendance a where a.student_id=u and a.lesson_date=d) then raise exception 'Old attendance remained';end if;
end $$;
select 'PASS: assignment timer, hidden score, RLS, review release, bank archive, supplement, move session' as result;
rollback;
