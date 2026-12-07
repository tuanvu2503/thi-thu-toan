-- Synthetic records only. Run after upgrade-v1.13.2. Always rolled back.
begin;
do $$
declare own uuid; aid uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); c1 text:='__132A'||gen_random_uuid(); c2 text:='__132B'||gen_random_uuid(); mon date:=date_trunc('week',current_date)::date; oldid uuid:=gen_random_uuid(); newid uuid:=gen_random_uuid(); otherid uuid:=gen_random_uuid(); j jsonb; denied boolean;
begin
 select id into own from public.ch1_learn_members where is_teacher and not is_assistant;
 if own is null then raise exception 'Missing owner';end if;
 insert into auth.users(id,email) values(aid,aid||'@test.invalid'),(sa,sa||'@test.invalid'),(sb,sb||'@test.invalid');
 insert into public.ch1_learn_members(id,display_name,class_name,is_teacher,is_assistant,assistant_classes) values(aid,'__TEST assistant','__assistant__',true,true,array[c1]),(sa,'__TEST student A',c1,false,false,'{}'),(sb,'__TEST student B',c2,false,false,'{}');
 insert into public.ch1_learn_tasks(id,class_name,week_start,due_on,title,exam_slug,exam,topics,show_review) values(oldid,c1,mon-7,mon-1,'__TEST old','test','{}','{}',false),(newid,c1,mon,mon+6,'__TEST new','test','{}','{}',true),(otherid,c2,mon,mon+6,'__TEST other','test','{}','{}',false);
 insert into public.ch1_learn_attempts(task_id,student_id,answers,review,points,max_points) values(oldid,sa,'{}','[]',8,10);
 perform set_config('request.jwt.claim.sub',own::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',own,'role','authenticated')::text,true);execute 'set local role authenticated';
 if (select submitted from public.ch1_owner_homework_counts() where task_id=oldid) is distinct from 1::bigint or (select submitted from public.ch1_owner_homework_counts() where task_id=newid) is distinct from 0::bigint then raise exception 'Owner counts wrong';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',aid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',aid,'role','authenticated')::text,true);execute 'set local role authenticated';
 if (select count(*) from public.ch1_assistant_homework_history(c1))<>2 then raise exception 'Old homework missing';end if;
 select to_jsonb(x) into j from public.ch1_assistant_homework_history(c1) x where x.id=oldid;
 if j is null or j ? 'exam' or j ? 'answers' or j ? 'review' or (j->>'submitted')::int<>1 or (j->>'total')::int<>1 then raise exception 'Assistant metadata incorrect';end if;
 denied:=false;begin perform public.ch1_assistant_homework_history(c2);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross-class history leaked';end if;
 denied:=false;begin perform public.ch1_owner_homework_counts();exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Owner counts leaked';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',sa::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);execute 'set local role authenticated';
 if (select count(*) from public.ch1_learn_tasks where id in(oldid,newid,otherid))<>2 then raise exception 'Student history visibility wrong';end if;
 if not exists(select 1 from public.ch1_my_attempts() where task_id=oldid and points=8) then raise exception 'Student score missing';end if;
 denied:=false;begin perform public.ch1_assistant_homework_history(c1);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Student accessed assistant history';end if;
 execute 'reset role';
 if has_function_privilege('anon','public.ch1_owner_homework_counts()','EXECUTE') or has_function_privilege('anon','public.ch1_assistant_homework_history(text)','EXECUTE') then raise exception 'Unsafe anonymous grants';end if;
 raise notice 'PASS v1.13.2: history across weeks, preserved scores, role/class scopes';
end $$;
rollback;
