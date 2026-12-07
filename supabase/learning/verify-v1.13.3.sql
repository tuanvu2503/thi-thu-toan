-- Test only synthetic records. All changes rolled back; run as SQL Editor owner.
begin;
do $$
declare own uuid; aid uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); sn uuid:=gen_random_uuid(); c1 text:='__133A'||gen_random_uuid(); c2 text:='__133B'||gen_random_uuid(); mon date:=date_trunc('week',current_date)::date;
 bid uuid:=gen_random_uuid(); bid2 uuid:=gen_random_uuid(); t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); t3 uuid:=gen_random_uuid(); t4 uuid:=gen_random_uuid(); j jsonb; denied boolean;
 doc jsonb:='{"schema":1,"title":"Test","questions":[{"id":"q1","kind":"short","stem":[{"type":"text","text":"1+1"}],"answer":"2","solution":[{"type":"text","text":"2"}]}]}';
begin
 select id into own from public.ch1_learn_members where is_teacher and not is_assistant;
 if own is null then raise exception 'Missing owner';end if;
 insert into auth.users(id,email) values(aid,aid||'@test.invalid'),(sa,sa||'@test.invalid'),(sb,sb||'@test.invalid'),(sn,sn||'@test.invalid');
 insert into public.ch1_learn_members(id,display_name,class_name,is_teacher,is_assistant,assistant_classes) values(aid,'__TEST teacher','__assistant__',true,true,array[c1]),(sa,'__TEST student A',c1,false,false,'{}'),(sb,'__TEST student B',c2,false,false,'{}'),(sn,'__TEST not submitted',c1,false,false,'{}');
 insert into public.ch1_learn_bank(id,import_key,title,question_count,created_by,exam,assets,topics,archived,drive_manifest) values
 (bid,'test-'||replace(bid::text,'-',''),'__TEST Drive',1,own,doc,'{}','{}',false,'{"questions":"questionFile123","review":"reviewFile123","assets":{"assets/aa.png":{"id":"questionImage123","public":true},"assets/bb.png":{"id":"solutionImage123","public":false}}}'),
 (bid2,'test-'||replace(bid2::text,'-',''),'__TEST legacy',1,own,doc,'{"assets/bb.png":"YQ=="}','{}',false,null);
 insert into public.ch1_learn_tasks(id,class_name,week_start,due_on,title,exam_slug,exam,topics,show_review,bank_id) values
 (t1,c1,mon,mon+6,'__TEST A','test',jsonb_set(doc,'{questions,0}',(doc->'questions'->0)-'answer'-'solution'),'{}',false,bid),(t2,c2,mon,mon+6,'__TEST B','test',jsonb_set(doc,'{questions,0}',(doc->'questions'->0)-'answer'-'solution'),'{}',false,bid),(t3,c1,mon,mon+6,'__TEST unsubmitted','test',jsonb_set(doc,'{questions,0}',(doc->'questions'->0)-'answer'-'solution'),'{}',false,bid),(t4,c1,mon-7,mon-1,'__TEST legacy','test',jsonb_set(doc,'{questions,0}',(doc->'questions'->0)-'answer'-'solution'),'{}',false,bid2);
 insert into public.ch1_learn_keys(task_id,exam) values(t4,jsonb_set(doc,'{questions,0,solution}','[{"type":"image","src":"assets/bb.png"}]'));
 insert into public.ch1_learn_attempts(task_id,student_id,answers,review,points,max_points) values(t1,sa,'{"q1":"2"}',doc->'questions',0.5,0.5),(t2,sb,'{"q1":"1"}',doc->'questions',0,0.5),(t4,sa,'{"q1":"1"}',doc->'questions',0,0.5);
 perform set_config('request.jwt.claim.sub',aid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',aid,'role','authenticated')::text,true);execute 'set local role authenticated';
 j:=public.ch1_assistant_attempt_detail(t1,sa);
 if j->>'student_name' is distinct from '__TEST student A' or j->'attempt'->'answers'->>'q1' is distinct from '2' or (j->'attempt'->>'points')::numeric is distinct from 0.5 or j->'task'->>'show_review' is distinct from 'false' or j->'attempt'->'review'->0->>'answer' is distinct from '2' then raise exception 'Submitted review missing';end if;
 if (select count(*) from public.ch1_assistant_task_results(c1,t1))<>1 or (select count(*) from public.ch1_assistant_task_results(c1,t3))<>0 then raise exception 'Task results incorrect';end if;
 if not public.ch1_drive_task_mode(t1) or public.ch1_drive_task_mode(t2) or public.ch1_drive_task_mode(t3) or public.ch1_drive_task_mode(t4) then raise exception 'Drive mode scope incorrect';end if;
 if public.ch1_drive_resolve('task',t1,'questions')->>'id' is distinct from 'questionFile123' or public.ch1_drive_resolve('task',t1,'review')->>'id' is distinct from 'reviewFile123' or public.ch1_drive_resolve('task',t1,'assets/bb.png')->>'id' is distinct from 'solutionImage123' then raise exception 'Drive files missing';end if;
 if public.ch1_bank_task_assets(t4)->>'assets/bb.png' is distinct from 'YQ==' then raise exception 'Legacy solution asset missing';end if;
 denied:=false;begin perform public.ch1_assistant_attempt_detail(t2,sb);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross-class review leaked';end if;
 denied:=false;begin perform public.ch1_assistant_attempt_detail(t1,sn);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Unsubmitted student review leaked';end if;
 denied:=false;begin perform public.ch1_assistant_attempt_detail(t3,sa);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Unsubmitted task review leaked';end if;
 denied:=false;begin perform public.ch1_assistant_task_results(c1,t2);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross-class results leaked';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',t2,'review');exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross-class Drive review leaked';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',t3,'review');exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Unsubmitted Drive review leaked';end if;
 denied:=false;begin perform public.ch1_drive_resolve('bank',bid,'review');exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Bank review leaked';end if;
 if exists(select 1 from public.ch1_learn_attempts where task_id in(t1,t2,t3,t4)) then raise exception 'Raw table widened';end if;
 denied:=false;begin perform public.ch1_homework_review(t1,true);exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Can publish review';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',sa::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);execute 'set local role authenticated';
 denied:=false;begin perform public.ch1_assistant_attempt_detail(t1,sa);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Student bypassed review setting';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',t1,'review');exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Student hidden review leaked';end if;
 if not exists(select 1 from public.ch1_my_attempts() where task_id=t1 and answers='{}' and review='[]' and points=0.5) then raise exception 'Student score protection broken';end if;
 execute 'reset role';
 -- Revocation is effective for new requests even if the user already knows task IDs.
 update public.ch1_learn_members set assistant_classes='{}' where id=aid;
 perform set_config('request.jwt.claim.sub',aid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',aid,'role','authenticated')::text,true);execute 'set local role authenticated';
 denied:=false;begin perform public.ch1_assistant_attempt_detail(t1,sa);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Revoked detail access';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',t1,'review');exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Revoked Drive access';end if;
 execute 'reset role';
 if has_function_privilege('anon','public.ch1_assistant_attempt_detail(uuid,uuid)','EXECUTE') or has_function_privilege('anon','public.ch1_assistant_task_results(text,uuid)','EXECUTE') or has_function_privilege('authenticated','public.ch1_assistant_submitted_task(uuid)','EXECUTE') then raise exception 'Unsafe grants';end if;
 raise notice 'PASS v1.13.3: scoped submitted review, legacy and Drive assets, student restrictions, revocation';
end $$;
rollback;
