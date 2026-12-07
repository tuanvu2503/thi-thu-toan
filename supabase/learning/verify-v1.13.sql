-- Run after upgrade-v1.13. Uses synthetic users/rows, rolled back. No real data changed.
begin;
do $$
declare owner_id uuid; assistant_id uuid:=gen_random_uuid(); student_a uuid:=gen_random_uuid(); student_b uuid:=gen_random_uuid();
 c1 text:='__v113_A_'||gen_random_uuid()::text; c2 text:='__v113_B_'||gen_random_uuid()::text;
 t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); mon date:=date_trunc('week',current_date)::date;
 n int; denied boolean; j jsonb;
begin
 select id into owner_id from public.ch1_learn_members where is_teacher and not is_assistant;
 if owner_id is null then raise exception 'Missing owner'; end if;
 insert into auth.users(id,email) values(assistant_id,assistant_id||'@test.invalid'),(student_a,student_a||'@test.invalid'),(student_b,student_b||'@test.invalid');
 insert into public.ch1_learn_members(id,display_name,class_name,is_teacher,is_assistant,assistant_classes) values
 (assistant_id,'__TEST assistant','__assistant__',true,true,array[c1]),(student_a,'__TEST A',c1,false,false,'{}'),(student_b,'__TEST B',c2,false,false,'{}');
 insert into public.ch1_learn_tasks(id,class_name,week_start,due_on,title,exam_slug,exam,topics,show_review) values
 (t1,c1,mon,mon+1,'__TEST A','test','{}','{}',false),(t2,c2,mon,mon+1,'__TEST B','test','{}','{}',true);
 insert into public.ch1_learn_attempts(task_id,student_id,answers,review,points,max_points) values
 (t1,student_a,'{"secret":"a"}','[]',6.25,10),(t2,student_b,'{"secret":"b"}','[]',9,10);
 perform set_config('request.jwt.claim.sub',assistant_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',assistant_id,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if public.ch1_learn_teacher() or public.ch1_learn_class() is not null then raise exception 'Assistant inherited teacher/student role';end if;
 select count(*) into n from public.ch1_assistant_students(c1);if n<>1 then raise exception 'Allowed class failed';end if;
 select to_jsonb(s) into j from public.ch1_assistant_scores(c1,student_a) s;
 if j is null or (j->>'points')::numeric<>6.25 or j ? 'answers' or j ? 'review' then raise exception 'Score-only API failed';end if;
 denied:=false;begin perform public.ch1_assistant_students(c2);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Other class leaked';end if;
 denied:=false;begin perform public.ch1_assistant_scores(c1,student_b);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Other student leaked';end if;
 select count(*) into n from public.ch1_learn_members where id in (student_a,student_b);if n<>0 then raise exception 'Raw student records leaked';end if;
 select count(*) into n from public.ch1_learn_attempts where task_id in(t1,t2);if n<>0 then raise exception 'Raw attempt leaked';end if;
 select count(*) into n from public.ch1_learn_tasks where id in(t1,t2);if n<>0 then raise exception 'Raw task leaked';end if;
 denied:=false;begin perform public.ch1_classroom('classes','{}');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Classroom admin allowed';end if;
 denied:=false;begin perform public.ch1_bank_list();exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Bank access allowed';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',t1,'review');exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Drive review leaked';end if;
 denied:=false;begin perform public.ch1_learn_delete_task(t1);exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Assistant can delete task';end if;
 denied:=false;begin update public.ch1_learn_members set is_assistant=false where id=assistant_id;exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Assistant can change role';end if;
 execute 'reset role';
 update public.ch1_learn_members set assistant_classes='{}' where id=assistant_id;
 execute 'set local role authenticated';
 denied:=false;begin perform public.ch1_assistant_scores(c1,student_a);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Revoked class still accessible';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',owner_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 execute 'set local role authenticated';if not public.ch1_learn_teacher() then raise exception 'Owner lost permissions';end if;
 select count(*) into n from public.ch1_learn_attempts where task_id in(t1,t2);if n<>2 then raise exception 'Owner lost scores';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',student_a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',student_a,'role','authenticated')::text,true);
 execute 'set local role authenticated';if public.ch1_learn_class() is distinct from c1 then raise exception 'Student role changed';end if;
 denied:=false;begin perform public.ch1_assistant_students(c1);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Student can use assistant API';end if;
 execute 'reset role';
 if has_function_privilege('anon','public.ch1_assistant_students(text)','EXECUTE') or has_function_privilege('anon','public.ch1_assistant_scores(text,uuid)','EXECUTE') then raise exception 'Anonymous RPC allowed';end if;
 raise notice 'PASS v1.13: owner, student, assistant scope, score-only, direct RLS, revocation';
end $$;
rollback;
