-- Run after upgrade-v1.8.sql. No real files are accessed. All inserts rolled back.
begin;
do $$
declare teacher_id uuid; student_id uuid; cls text; bid uuid; b2 uuid; tid uuid; denied boolean; res public.ch1_learn_attempts; k text:='test-'||replace(gen_random_uuid()::text,'-','');
 d jsonb:='{"schema":1,"title":"__TEST v1.8__","timed":false,"minutes":null,"publicAnswers":true,"scoring":{"mc":0.25,"tf":[0.1,0.25,0.5,1],"short":0.5},"questions":[{"id":"q1","kind":"short","stem":[],"answer":"2"}]}'::jsonb;
 m jsonb:='{"questions":"questionFile123","review":"reviewFile123","assets":{"assets/aa.png":{"id":"questionImage123","public":true},"assets/bb.svg":{"id":"solutionImage123","public":false}}}'::jsonb;
 monday date:=date_trunc('week',current_date)::date;
begin
 select id into teacher_id from public.ch1_learn_members where is_teacher limit 1;
 select id,class_name into student_id,cls from public.ch1_learn_members where not is_teacher limit 1;
 if teacher_id is null or student_id is null then raise exception 'Need one teacher and one student'; end if;
 if has_table_privilege('authenticated','public.ch1_learn_bank','SELECT') or has_table_privilege('authenticated','public.ch1_learn_keys','SELECT') or has_function_privilege('anon','public.ch1_drive_resolve(text,uuid,text)','EXECUTE') then raise exception 'Unsafe privileges'; end if;
 perform set_config('request.jwt.claim.sub',teacher_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher_id,'role','authenticated')::text,true);
 bid:=public.ch1_drive_publish(k,d,m);b2:=public.ch1_drive_publish(k||'-2',d,m);
 if bid=b2 or public.ch1_drive_publish(k,d,m)<>bid then raise exception 'Duplicate / retry failure'; end if;
 tid:=public.ch1_bank_assign(bid,cls,monday,monday+6,'__TEST v1.8__','{"q1":"Test"}');
 perform set_config('request.jwt.claim.sub',student_id::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',student_id,'role','authenticated')::text,true);
 if not public.ch1_drive_task_mode(tid) then raise exception 'Wrong mode'; end if;
 if public.ch1_drive_resolve('task',tid,'questions')->>'id'<>'questionFile123' then raise exception 'Wrong file'; end if;
 if public.ch1_drive_resolve('task',tid,'assets/aa.png')->>'id'<>'questionImage123' then raise exception 'Wrong image'; end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',tid,'review');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Review leaked';end if;
 denied:=false;begin perform public.ch1_drive_resolve('task',tid,'assets/bb.svg');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Solution image leaked';end if;
 denied:=false;begin perform public.ch1_drive_resolve('bank',bid,'review');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Bank leaked';end if;
 res:=public.ch1_learn_submit(tid,'{"q1":"2"}');
 if res.points<>0.5 or res.review->0 ? 'answer' or res.review->0 ? 'stem' or res.review->0 ? 'solution' then raise exception 'Scoring or compact review failed';end if;
 if public.ch1_drive_resolve('task',tid,'review')->>'id'<>'reviewFile123' or public.ch1_drive_resolve('task',tid,'assets/bb.svg')->>'id'<>'solutionImage123' then raise exception 'Review denied after submit';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
 denied:=false;begin perform public.ch1_drive_resolve('task',tid,'questions');exception when raise_exception then denied:=true;end;if not denied then raise exception 'Nonmember can read';end if;
 raise notice 'PASS: duplicate titles, retry, grading, compact review, and file authorization';
end $$;
rollback;
