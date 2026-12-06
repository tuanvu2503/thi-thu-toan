-- Toan 2503 v1.7: run AFTER setup.sql in the SAME Learning project.
-- Additive, transactional; no existing records are deleted.
begin;
create table if not exists public.ch1_learn_bank (
 id uuid primary key default gen_random_uuid(),
 import_key text not null unique check(import_key ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
 title text not null check(length(title) between 1 and 160),
 question_count integer not null,
 created_at timestamptz not null default now(),
 created_by uuid not null references public.ch1_learn_members(id),
 exam jsonb not null, assets jsonb not null
);
alter table public.ch1_learn_bank enable row level security;
revoke all on public.ch1_learn_bank from public,anon,authenticated;
alter table public.ch1_learn_tasks add column if not exists bank_id uuid references public.ch1_learn_bank(id) on delete restrict;
create index if not exists ch1_learn_tasks_bank_idx on public.ch1_learn_tasks(bank_id);
-- RPC only. Validate input, preserve existing score engine.
create or replace function public.ch1_bank_validate(p_exam jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare r jsonb; q jsonb; clean jsonb:='[]'; ids text[]:='{}'; k text; i integer; max_total numeric:=0;
begin
 if length(btrim(coalesce(p_exam->>'title',''))) not between 1 and 160 then raise exception 'Tên đề không hợp lệ'; end if;
 if p_exam->>'schema' is distinct from '1' or p_exam->>'publicAnswers' is distinct from 'true' or jsonb_typeof(p_exam->'questions') is distinct from 'array' or octet_length(p_exam::text)>3000000 then raise exception 'Cần đề có đáp án, tối đa 3 MB'; end if;
 if jsonb_typeof(p_exam->'timed') is distinct from 'boolean' then raise exception 'Chế độ giờ không hợp lệ'; end if;
 if p_exam->>'timed'='true' and (jsonb_typeof(p_exam->'minutes') is distinct from 'number' or coalesce(p_exam->>'minutes','') !~ '^[0-9]{1,3}$' or (p_exam->>'minutes')::int not between 1 and 300) then raise exception 'Số phút không hợp lệ'; end if;
 if jsonb_array_length(p_exam->'questions') not between 1 and 300 then raise exception 'Số câu không hợp lệ'; end if;
 r:=coalesce(p_exam->'scoring','{"mc":0.25,"tf":[0.1,0.25,0.5,1],"short":0.5}'::jsonb);
 if not public.ch1_learn_valid_points(r->'mc') or not public.ch1_learn_valid_points(r->'short') or jsonb_typeof(r->'tf') is distinct from 'array' then raise exception 'Cấu hình điểm không hợp lệ'; end if;
 if jsonb_array_length(r->'tf')<>4 then raise exception 'Cấu hình Đ/S không hợp lệ'; end if;
 for i in 0..3 loop
  if not public.ch1_learn_valid_points(r->'tf'->i) then raise exception 'Điểm Đ/S không hợp lệ'; end if;
  if i>0 and (r->'tf'->>i)::numeric < (r->'tf'->>(i-1))::numeric then raise exception 'Điểm Đ/S phải không giảm'; end if;
 end loop;
 for q in select value from jsonb_array_elements(p_exam->'questions') loop
  k:=q->>'id';
  if k is null or k !~ '^[A-Za-z0-9_-]{1,80}$' or k=any(ids) or jsonb_typeof(q->'stem') is distinct from 'array' then raise exception 'Mã câu hoặc nội dung không hợp lệ'; end if;
  ids:=array_append(ids,k);
  case q->>'kind'
   when 'mc' then
    if jsonb_typeof(q->'answer') is distinct from 'number' or q->>'answer' not in ('0','1','2','3') or jsonb_typeof(q->'options') is distinct from 'array' then raise exception 'Đáp án ABCD không hợp lệ'; end if;
    if jsonb_array_length(q->'options')<>4 then raise exception 'Cần 4 lựa chọn'; end if;
    max_total:=max_total+(r->>'mc')::numeric;
   when 'tf' then
    if jsonb_typeof(q->'answer') is distinct from 'array' or jsonb_typeof(q->'options') is distinct from 'array' then raise exception 'Đáp án Đ/S không hợp lệ'; end if;
    if jsonb_array_length(q->'answer')<>4 or jsonb_array_length(q->'options')<>4 then raise exception 'Cần 4 ý Đ/S'; end if;
    for i in 0..3 loop if jsonb_typeof(q->'answer'->i) is distinct from 'boolean' then raise exception 'Đáp án Đ/S không hợp lệ'; end if; end loop;
    max_total:=max_total+(r->'tf'->>3)::numeric;
   when 'short' then
    if coalesce(jsonb_typeof(q->'answer'),'missing') not in ('number','string') or coalesce(q->>'answer','')='' then raise exception 'Thiếu đáp án ngắn'; end if;
    max_total:=max_total+(r->>'short')::numeric;
   else raise exception 'Bản này chỉ giao bài tự chấm (ABCD, Đ/S, trả lời ngắn)';
  end case;
  clean:=clean||jsonb_build_array(q-'answer'-'solution');
 end loop;
 if max_total<=0 then raise exception 'Tổng điểm phải lớn hơn 0'; end if;
end $$;
-- Traverse exactly the nested objects/arrays emitted by the converter (including immini).
create or replace function public.ch1_bank_image_refs(p_doc jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare x jsonb; refs text[]:='{}';
begin
 if jsonb_typeof(p_doc)='object' then
  if p_doc->>'type'='image' then
   if jsonb_typeof(p_doc->'src') is distinct from 'string' then raise exception 'Thiếu đường dẫn ảnh'; end if;
   refs:=array_append(refs,p_doc->>'src');
  end if;
  for x in select value from jsonb_each(p_doc) loop
   if jsonb_typeof(x) in ('object','array') then refs:=refs||public.ch1_bank_image_refs(x); end if;
  end loop;
 elsif jsonb_typeof(p_doc)='array' then
  for x in select value from jsonb_array_elements(p_doc) loop
   if jsonb_typeof(x) in ('object','array') then refs:=refs||public.ch1_bank_image_refs(x); end if;
  end loop;
 end if;
 return refs;
end $$;
create or replace function public.ch1_bank_publish(p_import_key text,p_exam jsonb,p_assets jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare bid uuid; old public.ch1_learn_bank; k text; v jsonb; ref text;
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được đăng đề'; end if;
 if p_import_key is null or p_import_key !~ '^[a-z0-9][a-z0-9-]{0,59}$' then raise exception 'Mã nhập không hợp lệ'; end if;
 perform public.ch1_bank_validate(p_exam);
 if jsonb_typeof(p_assets) is distinct from 'object' or octet_length(p_assets::text)>12000000 then raise exception 'Tổng ảnh vượt giới hạn 12 MB mã hóa'; end if;
 for k,v in select key,value from jsonb_each(p_assets) loop
  if k !~ '^assets/[a-f0-9]+\.(svg|png|jpe?g|webp)$' or jsonb_typeof(v) is distinct from 'string' or length(v#>>'{}')>4000000 or (v#>>'{}') !~ '^[A-Za-z0-9+/]+={0,2}$' or length(v#>>'{}')%4<>0 then raise exception 'Dữ liệu ảnh không hợp lệ: %',k; end if;
 end loop;
 foreach ref in array public.ch1_bank_image_refs(p_exam->'questions') loop
  if not (p_assets ? ref) then raise exception 'Thiếu tài nguyên ảnh: %',ref; end if;
 end loop;
 insert into public.ch1_learn_bank(import_key,title,question_count,created_by,exam,assets)
 values(p_import_key,p_exam->>'title',jsonb_array_length(p_exam->'questions'),auth.uid(),p_exam,p_assets)
 on conflict(import_key) do nothing returning id into bid;
 if bid is not null then return bid; end if;
 select * into old from public.ch1_learn_bank where import_key=p_import_key;
 if old.created_by=auth.uid() and old.exam=p_exam and old.assets=p_assets then return old.id; end if;
 raise exception 'Mã nhập đã dùng với nội dung khác. Hãy biên dịch lại để tạo đề mới';
end $$;
create or replace function public.ch1_bank_list() returns table(id uuid,title text,question_count integer,created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được xem kho đề'; end if;
 return query select b.id,b.title,b.question_count,b.created_at from public.ch1_learn_bank b order by b.created_at desc,b.id;
end $$;
create or replace function public.ch1_bank_get(p_bank uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d jsonb;
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được xem đáp án kho đề'; end if;
 select exam into d from public.ch1_learn_bank where id=p_bank;
 if not found then raise exception 'Không tìm thấy đề'; end if; return d;
end $$;
create or replace function public.ch1_bank_assign(p_bank uuid,p_class text,p_week date,p_due date,p_title text,p_topics jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.ch1_learn_bank; tid uuid;
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được giao bài'; end if;
 select * into b from public.ch1_learn_bank where id=p_bank;
 if not found then raise exception 'Không tìm thấy đề'; end if;
 tid:=public.ch1_learn_create_task(p_class,p_week,p_due,p_title,b.import_key,b.exam,p_topics);
 update public.ch1_learn_tasks set bank_id=b.id where id=tid;
 return tid;
end $$;
-- Return only referenced images from the question snapshot, or the review after submission.
-- No bank-wide read for students, even if they know a bank UUID or asset filename.
create or replace function public.ch1_bank_task_assets(p_task uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.ch1_learn_tasks; doc jsonb; result jsonb; refs text[];
begin
 if auth.uid() is null then raise exception 'Cần đăng nhập'; end if;
 select * into t from public.ch1_learn_tasks where id=p_task and (public.ch1_learn_teacher() or class_name=public.ch1_learn_class());
 if not found then raise exception 'Không có quyền xem bài'; end if;
 if t.bank_id is null then return '{}'::jsonb; end if;
 doc:=t.exam->'questions';
 if public.ch1_learn_teacher() then select exam->'questions' into doc from public.ch1_learn_keys where task_id=t.id;
 else select review into doc from public.ch1_learn_attempts where task_id=t.id and student_id=auth.uid();
  if not found then doc:=t.exam->'questions'; end if;
 end if;
 refs:=public.ch1_bank_image_refs(doc);
 select coalesce(jsonb_object_agg(a.key,a.value),'{}'::jsonb) into result
 from public.ch1_learn_bank b cross join lateral jsonb_each(b.assets) a
 where b.id=t.bank_id and a.key=any(refs);
 return result;
end $$;
revoke all on function public.ch1_bank_image_refs(jsonb),public.ch1_bank_validate(jsonb),public.ch1_bank_publish(text,jsonb,jsonb),public.ch1_bank_list(),public.ch1_bank_get(uuid),public.ch1_bank_assign(uuid,text,date,date,text,jsonb),public.ch1_bank_task_assets(uuid) from public,anon,authenticated;
grant execute on function public.ch1_bank_publish(text,jsonb,jsonb),public.ch1_bank_list(),public.ch1_bank_get(uuid),public.ch1_bank_assign(uuid,text,date,date,text,jsonb),public.ch1_bank_task_assets(uuid) to authenticated;
commit;
