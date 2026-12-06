-- Optional smoke test AFTER upgrade-v1.7.sql. Requires one teacher and one student.
-- Uses their existing IDs to simulate auth.uid(); inserts temporary synthetic data only.
-- Run this entire script at once. ROLLBACK means no new real assignments or scores remain.
begin;
do $$
declare teacher_id uuid; student_id uuid; cls text; b1 uuid; b2 uuid; t uuid; denied boolean:=false;
        key1 text:='test-'||replace(gen_random_uuid()::text,'-',''); key2 text:='test-'||replace(gen_random_uuid()::text,'-','');
        d jsonb:='{"schema":1,"title":"__TEST v1.7__","timed":false,"minutes":null,"publicAnswers":true,"scoring":{"mc":0.25,"tf":[0.1,0.25,0.5,1],"short":0.5},"questions":[{"id":"q1","kind":"short","stem":[{"type":"row","left":[{"type":"text","text":"1+1"}],"right":[{"type":"image","src":"assets/aa.png"}]}],"options":[],"answer":"2","solution":[{"type":"image","src":"assets/bb.png"}]}]}'::jsonb;
        a jsonb:='{"assets/aa.png":"YQ==","assets/bb.png":"Yg=="}'::jsonb; visible jsonb; result public.ch1_learn_attempts;
        monday date:=date_trunc('week',current_date)::date;
begin
 select id into teacher_id from public.ch1_learn_members where is_teacher limit 1;
 select id,class_name into student_id,cls from public.ch1_learn_members where not is_teacher limit 1;
 if teacher_id is null or student_id is null then raise exception 'Cần một tài khoản giáo viên và một học sinh để kiểm tra'; end if;
 if has_table_privilege('authenticated','public.ch1_learn_bank','SELECT') or has_table_privilege('anon','public.ch1_learn_bank','SELECT') then raise exception 'Kho đề đang có quyền đọc trực tiếp không an toàn'; end if;
 perform set_config('request.jwt.claim.sub',teacher_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',teacher_id,'role','authenticated')::text,true);
 b1:=public.ch1_bank_publish(key1,d,a); b2:=public.ch1_bank_publish(key2,d,a);
 if b1=b2 or public.ch1_bank_publish(key1,d,a)<>b1 then raise exception 'Lỗi mã đề/idempotency'; end if;
 t:=public.ch1_bank_assign(b1,cls,monday,monday+6,'__TEST v1.7__','{}'::jsonb);
 if exists(select 1 from public.ch1_learn_tasks where id=t and (exam->'questions'->0 ? 'answer' or exam->'questions'->0 ? 'solution')) then raise exception 'Đáp án còn trong nội dung học sinh'; end if;
 perform set_config('request.jwt.claim.sub',student_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',student_id,'role','authenticated')::text,true);
 begin perform public.ch1_bank_get(b1); exception when raise_exception then denied:=true; end;
 if not denied then raise exception 'Học sinh đọc được kho đáp án'; end if;
 visible:=public.ch1_bank_task_assets(t);
 if not (visible ? 'assets/aa.png') or visible ? 'assets/bb.png' then raise exception 'Lỗi quyền hình trước khi nộp'; end if;
 result:=public.ch1_learn_submit(t,'{"q1":"2"}'::jsonb);
 if result.points<>0.5 then raise exception 'Lỗi chấm điểm'; end if;
 visible:=public.ch1_bank_task_assets(t);
 if not (visible ? 'assets/bb.png') then raise exception 'Không nhận được hình lời giải sau nộp'; end if;
 raise notice 'PASS: cùng tên, thử lại, quyền kho, ảnh trước/sau nộp, chấm điểm';
end $$;
rollback;
