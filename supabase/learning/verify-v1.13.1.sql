-- Synthetic data only. Always rolled back; run after upgrade-v1.13 and upgrade-v1.13.1.
begin;
do $$
declare own uuid; aid uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); c1 text:='__testA'||gen_random_uuid(); c2 text:='__testB'||gen_random_uuid(); mon date:=date_trunc('week',current_date)::date;
 bid uuid:=gen_random_uuid(); archived_id uuid:=gen_random_uuid(); tid uuid; th uuid; j jsonb; denied boolean; a public.ch1_learn_attempts;
 doc jsonb:='{"schema":1,"title":"__TEST bank","timed":false,"minutes":null,"publicAnswers":true,"scoring":{"mc":0.25,"tf":[0.1,0.25,0.5,1],"short":0.5},"questions":[{"id":"q1","kind":"short","stem":[],"answer":"2"}]}';
begin
 select id into own from public.ch1_learn_members where is_teacher and not is_assistant;
 if own is null then raise exception 'Missing owner';end if;
 insert into auth.users(id,email) values(aid,aid||'@test.invalid'),(sa,sa||'@test.invalid'),(sb,sb||'@test.invalid');
 insert into public.ch1_learn_members(id,display_name,class_name,is_teacher,is_assistant,assistant_classes) values(aid,'__TEST assistant','__assistant__',true,true,array[c1]),(sa,'__TEST student A',c1,false,false,'{}'),(sb,'__TEST student B',c2,false,false,'{}');
 insert into public.ch1_learn_bank(id,import_key,title,question_count,created_by,exam,assets,topics,archived,drive_manifest) values
 (bid,'test-'||replace(bid::text,'-',''),'__TEST bank',1,own,doc,'{}','{"q1":"Xác suất"}',false,'{"questions":"questionFile123","review":"reviewFile123","assets":{}}'),
 (archived_id,'test-'||replace(archived_id::text,'-',''),'__TEST archived',1,own,doc,'{}','{}',true,null);
 perform set_config('request.jwt.claim.sub',aid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',aid,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if public.ch1_learn_teacher() then raise exception 'Assistant inherited owner';end if;
 select to_jsonb(x) into j from public.ch1_assistant_catalog(c1) x where x.id=bid;
 if j is null or j ? 'exam' or j ? 'drive_manifest' or j ? 'answer' then raise exception 'Unsafe catalogue';end if;
 if exists(select 1 from public.ch1_assistant_catalog(c1) where id=archived_id) then raise exception 'Archived exam leaked';end if;
 th:=public.ch1_assistant_add_theory(c1,mon,'__TEST theory','Test $x^2$');
 tid:=public.ch1_assistant_assign(bid,c1,mon,mon+6,'__TEST homework',45,false);
 j:=public.ch1_assistant_week_content(c1,mon);
 if not (j->'theory' @> '[{"title":"__TEST theory"}]'::jsonb) or not (j->'tasks' @> '[{"title":"__TEST homework","minutes":45,"show_review":false}]'::jsonb) then raise exception 'Content history missing';end if;
 denied:=false;begin perform public.ch1_assistant_add_theory(c2,mon,'Denied','Denied');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross class theory allowed';end if;
 denied:=false;begin perform public.ch1_assistant_assign(bid,c2,mon,mon+6,'Denied',null,false);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross class homework allowed';end if;
 denied:=false;begin perform public.ch1_assistant_week_content(c2,mon);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross class content leaked';end if;
 denied:=false;begin perform public.ch1_assistant_catalog(c2);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Cross class catalogue allowed';end if;
 denied:=false;begin perform public.ch1_assistant_assign(archived_id,c1,mon,mon+6,'Denied',null,false);exception when raise_exception then denied:=true;end;if not denied then raise exception 'Archived assignment allowed';end if;
 denied:=false;begin perform public.ch1_assistant_assign(bid,c1,mon,mon+6,'Denied',301,false);exception when raise_exception then denied:=true;end;if not denied then raise exception 'Invalid timer allowed';end if;
 denied:=false;begin perform public.ch1_bank_get(bid);exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Bank key leaked';end if;
 denied:=false;begin perform public.ch1_homework_review(tid,true);exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Can change existing review';end if;
 denied:=false;begin perform public.ch1_learn_delete_task(tid);exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Can delete assignment';end if;
 denied:=false;begin insert into public.ch1_learn_theory(class_name,week_start,title,body) values(c2,mon,'Denied','Denied');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Direct write allowed';end if;
 execute 'reset role';
 if not exists(select 1 from public.ch1_learn_theory where id=th and class_name=c1) or not exists(select 1 from public.ch1_learn_tasks where id=tid and class_name=c1 and bank_id=bid and topics->>'q1'='Xác suất' and exam->>'minutes'='45' and not show_review and not ((exam->'questions'->0) ? 'answer') and not ((exam->'questions'->0) ? 'solution')) then raise exception 'Incorrect saved data';end if;
 perform set_config('request.jwt.claim.sub',sa::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 if not exists(select 1 from public.ch1_learn_theory where id=th) or not exists(select 1 from public.ch1_learn_tasks where id=tid) then raise exception 'Student cannot see new content';end if;
 if public.ch1_drive_resolve('task',tid,'questions')->>'id'<>'questionFile123' then raise exception 'Student cannot load assigned Drive exam';end if;
 a:=public.ch1_learn_submit(tid,'{"q1":"2"}');if a.points<>0.5 or a.answers<>'{}' or a.review<>'[]' then raise exception 'Score or review protection wrong';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',tid,'review');exception when raise_exception or insufficient_privilege then denied:=true;end;if not denied then raise exception 'Hidden Drive review leaked';end if;
 denied:=false;begin perform public.ch1_assistant_add_theory(c1,mon,'Denied','Denied');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Student can post';end if;
 execute 'reset role';
 update public.ch1_learn_members set assistant_classes='{}' where id=aid;
 perform set_config('request.jwt.claim.sub',aid::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',aid,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 denied:=false;begin perform public.ch1_assistant_assign(bid,c1,mon,mon+6,'Denied',null,false);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Revoked assistant can assign';end if;
 denied:=false;begin perform public.ch1_assistant_add_theory(c1,mon,'Denied','Denied');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Revoked assistant can post';end if;
 execute 'reset role';
 if has_function_privilege('anon','public.ch1_assistant_assign(uuid,text,date,date,text,integer,boolean)','EXECUTE') or has_function_privilege('anon','public.ch1_assistant_add_theory(text,date,text,text)','EXECUTE') or has_function_privilege('authenticated','public.ch1_assistant_assert_write_class(text)','EXECUTE') then raise exception 'Unsafe function grants';end if;
 raise notice 'PASS v1.13.1: scoped writes, bank metadata, private keys, grading, revoked scope';
end $$;
rollback;
