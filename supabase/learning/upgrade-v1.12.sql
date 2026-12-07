-- v1.12: additive upgrade after v1.11. Existing assignments keep their policy and score.
begin;
alter table public.ch1_learn_tasks add column if not exists show_review boolean not null default true;
alter table public.ch1_learn_bank add column if not exists archived boolean not null default false;
alter table public.ch1_learn_bank add column if not exists topics jsonb not null default '{}'::jsonb;
-- Do not expose detailed attempts while results are closed. Score-only RPC below preserves history.
create or replace function public.ch1_review_allowed(p_task uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select public.ch1_learn_teacher() or exists(select 1 from public.ch1_learn_tasks t where t.id=p_task and t.show_review and t.class_name=public.ch1_learn_class());
$$;
revoke all on function public.ch1_review_allowed(uuid) from public,anon,authenticated;
grant execute on function public.ch1_review_allowed(uuid) to authenticated;
drop policy if exists ch1_attempts_read on public.ch1_learn_attempts;
create policy ch1_attempts_read on public.ch1_learn_attempts for select to authenticated using(public.ch1_learn_teacher() or (student_id=auth.uid() and public.ch1_review_allowed(task_id)));
create or replace function public.ch1_my_attempts() returns setof public.ch1_learn_attempts
language sql stable security definer set search_path='' as $$
 select a.task_id,a.student_id,case when t.show_review and t.class_name=public.ch1_learn_class() then a.answers else '{}'::jsonb end,case when t.show_review and t.class_name=public.ch1_learn_class() then a.review else '[]'::jsonb end,a.points,a.max_points,a.submitted_at
 from public.ch1_learn_attempts a join public.ch1_learn_tasks t on t.id=a.task_id where a.student_id=auth.uid();
$$;
revoke all on function public.ch1_my_attempts() from public,anon,authenticated;
grant execute on function public.ch1_my_attempts() to authenticated;
-- Wrap existing grader; unexposed internal function returns full result only to this wrapper.
do $$ begin
 if to_regprocedure('public.ch1_submit_private(uuid,jsonb)') is null then alter function public.ch1_learn_submit(uuid,jsonb) rename to ch1_submit_private; end if;
end $$;
revoke all on function public.ch1_submit_private(uuid,jsonb) from public,anon,authenticated;
create or replace function public.ch1_learn_submit(p_task uuid,p_answers jsonb) returns public.ch1_learn_attempts
language plpgsql security definer set search_path='' as $$
declare a public.ch1_learn_attempts;
begin
 select * into a from public.ch1_submit_private(p_task,p_answers);
 if not public.ch1_review_allowed(p_task) then a.answers:='{}'; a.review:='[]'; end if;
 return a;
end $$;
revoke all on function public.ch1_learn_submit(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.ch1_learn_submit(uuid,jsonb) to authenticated;
create or replace function public.ch1_homework_assign(p_bank uuid,p_class text,p_week date,p_due date,p_title text,p_topics jsonb,p_minutes integer,p_show boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare b public.ch1_learn_bank; tid uuid; doc jsonb;
begin
 if not public.ch1_learn_teacher() then raise exception 'Teacher required'; end if;
 if p_show is null or (p_minutes is not null and p_minutes not between 1 and 300) then raise exception 'Invalid homework settings'; end if;
 select * into b from public.ch1_learn_bank where id=p_bank and not archived for share;
 if not found then raise exception 'Đề không còn trong kho'; end if;
 doc:=b.exam||jsonb_build_object('timed',p_minutes is not null,'minutes',p_minutes);
 tid:=public.ch1_learn_create_task(p_class,p_week,p_due,p_title,b.import_key,doc,p_topics);
 update public.ch1_learn_tasks set bank_id=b.id,show_review=p_show where id=tid;
 return tid;
end $$;
create or replace function public.ch1_homework_review(p_task uuid,p_show boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.ch1_learn_teacher() or p_show is null then raise exception 'Teacher required'; end if;
 update public.ch1_learn_tasks set show_review=p_show where id=p_task and (bank_id is not null or p_show);
 if not found then raise exception 'Đề GitHub công khai không thể giấu đáp án hoặc bài không tồn tại.'; end if;
end $$;
create or replace function public.ch1_bank_archive(p_bank uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.ch1_learn_teacher() then raise exception 'Teacher required'; end if;
 update public.ch1_learn_bank set archived=true where id=p_bank;
 if not found then raise exception 'Không tìm thấy đề.'; end if;
end $$;
create or replace function public.ch1_bank_topics(p_bank uuid,p_topics jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare b public.ch1_learn_bank; pair record;
begin
 if not public.ch1_learn_teacher() then raise exception 'Teacher required'; end if;
 select * into b from public.ch1_learn_bank where id=p_bank;
 if not found then raise exception 'Không tìm thấy đề.'; end if;
 if p_topics is null then return b.topics; end if;
 if jsonb_typeof(p_topics)<>'object' or pg_column_size(p_topics)>100000 then raise exception 'Invalid topics'; end if;
 for pair in select * from jsonb_each(p_topics) loop
  if jsonb_typeof(pair.value)<>'string' or length(pair.value#>>'{}')>120 or not exists(select 1 from jsonb_array_elements(b.exam->'questions') q where q->>'id'=pair.key) then raise exception 'Invalid topic'; end if;
 end loop;
 update public.ch1_learn_bank set topics=p_topics where id=p_bank;
 return p_topics;
end $$;
create or replace function public.ch1_bank_manifest(p_bank uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m jsonb;
begin
 if not public.ch1_learn_teacher() then raise exception 'Teacher required'; end if;
 select drive_manifest into m from public.ch1_learn_bank where id=p_bank and not archived;
 if m is null then raise exception 'Không tìm thấy đề Drive đang hoạt động.'; end if;
 return m;
end $$;
revoke all on function public.ch1_bank_manifest(uuid) from public,anon,authenticated;
grant execute on function public.ch1_bank_manifest(uuid) to authenticated;
-- Append review only, not a new grading key; frontend compares actual question content before calling.
create or replace function public.ch1_bank_supplement(p_old uuid,p_new uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a public.ch1_learn_bank; b public.ch1_learn_bank; private_assets jsonb;
begin
 if not public.ch1_learn_teacher() or p_old=p_new then raise exception 'Teacher required or invalid revision'; end if;
 perform pg_advisory_xact_lock(11503,2);
 select * into a from public.ch1_learn_bank where id=p_old for update;
 select * into b from public.ch1_learn_bank where id=p_new for update;
 if a.id is null or b.id is null or a.drive_manifest is null or b.drive_manifest is null or a.archived or b.archived or a.exam->'questions' is distinct from b.exam->'questions' or a.exam->'scoring' is distinct from b.exam->'scoring' then raise exception 'Đáp án, thứ tự câu hoặc cách chấm khác; không thể bổ sung riêng lời giải.'; end if;
 -- Never change question file, grading key, or public asset flags of old bank.
 select coalesce(jsonb_object_agg(key,value||'{"public":false}'::jsonb),'{}'::jsonb) into private_assets from jsonb_each(b.drive_manifest->'assets');
 update public.ch1_learn_bank set drive_manifest=jsonb_set(jsonb_set(a.drive_manifest,'{review}',b.drive_manifest->'review'),'{assets}',private_assets||(a.drive_manifest->'assets')) where id=p_old;
 update public.ch1_learn_bank set archived=true where id=p_new;
end $$;
revoke all on function public.ch1_homework_assign(uuid,text,date,date,text,jsonb,integer,boolean),public.ch1_homework_review(uuid,boolean),public.ch1_bank_archive(uuid),public.ch1_bank_topics(uuid,jsonb),public.ch1_bank_supplement(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ch1_homework_assign(uuid,text,date,date,text,jsonb,integer,boolean),public.ch1_homework_review(uuid,boolean),public.ch1_bank_archive(uuid),public.ch1_bank_topics(uuid,jsonb),public.ch1_bank_supplement(uuid,uuid) to authenticated;
create or replace function public.ch1_bank_list() returns table(id uuid,title text,question_count integer,created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được xem kho đề'; end if;
 return query select b.id,b.title,b.question_count,b.created_at from public.ch1_learn_bank b where not b.archived order by b.created_at desc,b.id;
end $$;
create or replace function public.ch1_bank_assign(p_bank uuid,p_class text,p_week date,p_due date,p_title text,p_topics jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.ch1_learn_bank; tid uuid;
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được giao bài'; end if;
 select * into b from public.ch1_learn_bank where id=p_bank and not archived;
 if not found then raise exception 'Không tìm thấy đề'; end if;
 tid:=public.ch1_learn_create_task(p_class,p_week,p_due,p_title,b.import_key,b.exam,p_topics);
 update public.ch1_learn_tasks set bank_id=b.id where id=tid;
 return tid;
end $$;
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
 else select review into doc from public.ch1_learn_attempts where task_id=t.id and student_id=auth.uid() and t.show_review;
  if not found then doc:=t.exam->'questions'; end if;
 end if;
 refs:=public.ch1_bank_image_refs(doc);
 select coalesce(jsonb_object_agg(a.key,a.value),'{}'::jsonb) into result
 from public.ch1_learn_bank b cross join lateral jsonb_each(b.assets) a
 where b.id=t.bank_id and a.key=any(refs);
 return result;
end $$;
create or replace function public.ch1_drive_resolve(p_kind text,p_id uuid,p_path text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m jsonb; a jsonb; fid text; mime text; can_review boolean:=false; t public.ch1_learn_tasks;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_kind='theory' then
  if p_path<>'pdf' then raise exception 'Access denied'; end if;
  select drive_file into fid from public.ch1_learn_theory where id=p_id and (public.ch1_learn_teacher() or class_name=public.ch1_learn_class());
  mime:='application/pdf';
 else
  if p_kind='bank' and public.ch1_learn_teacher() then
   select drive_manifest into m from public.ch1_learn_bank where id=p_id; can_review:=true;
  elsif p_kind='task' then
   select * into t from public.ch1_learn_tasks where id=p_id and (public.ch1_learn_teacher() or class_name=public.ch1_learn_class());
   if not found then raise exception 'Access denied'; end if;
   select drive_manifest into m from public.ch1_learn_bank where id=t.bank_id;
   can_review:=public.ch1_learn_teacher() or (t.show_review and exists(select 1 from public.ch1_learn_attempts where task_id=t.id and student_id=auth.uid()));
  else raise exception 'Access denied'; end if;
  if p_path='questions' then fid:=m->>'questions';mime:='application/json';
  elsif p_path='review' and can_review then fid:=m->>'review';mime:='application/json';
  elsif p_path ~ '^assets/[a-f0-9]+\.(svg|png|jpe?g|webp)$' then
   a:=m->'assets'->p_path;
   if can_review or a->>'public'='true' then fid:=a->>'id'; end if;
   mime:=case regexp_replace(p_path,'^.*\.','') when 'svg' then 'image/svg+xml' when 'png' then 'image/png' when 'webp' then 'image/webp' else 'image/jpeg' end;
  end if;
 end if;
 if fid is null or fid !~ '^[A-Za-z0-9_-]{8,200}$' then raise exception 'Access denied or file not found'; end if;
 return jsonb_build_object('id',fid,'mime',mime);
end $$;
create or replace function public.ch1_classroom(p_action text,p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c text; d date; m date; tm time; s public.ch1_class_sessions%rowtype; sn integer; rev integer; r integer; ids uuid[]; out jsonb; uid uuid; pay integer; 
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được quản lý lớp.' using errcode='42501'; end if;
 if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Dữ liệu không hợp lệ.'; end if;
 -- Project uses the existing shared teacher role, not separate teacher ownership.
 if p_action='classes' then
  select coalesce(jsonb_agg(to_jsonb(t) order by t.name),'[]'::jsonb) into out from (
   select x.name,(select count(*) from public.ch1_learn_members where class_name=x.name and not is_teacher) as students,
    (select count(*) from public.ch1_class_sessions where class_name=x.name and saved) as saved
   from (select name from public.ch1_classrooms union select class_name from public.ch1_learn_members where not is_teacher) x
  ) t; return out;
 end if;
 c:=btrim(p_payload->>'class');
 if c is null or length(c) not between 1 and 80 then raise exception 'Tên lớp không hợp lệ.'; end if;
 if p_action='create_class' then if exists(select 1 from public.ch1_learn_members where class_name=c and not is_teacher) then raise exception 'Lớp đã tồn tại.'; end if; insert into public.ch1_classrooms(name) values(c); return jsonb_build_object('ok',true); end if;
 if not exists(select 1 from public.ch1_classrooms where name=c) and not exists(select 1 from public.ch1_learn_members where class_name=c and not is_teacher) then raise exception 'Không tìm thấy lớp.'; end if;
 -- Serialize classroom writes (including allocation of daily slot numbers and fee recalculation).
 if p_action in ('create_session','save','rate','payment','move_session') then
  perform pg_advisory_xact_lock(11503,1);
  insert into public.ch1_classrooms(name) values(c) on conflict do nothing;
 end if;
 if p_action in ('sessions','fees','rate','payment') then
  m:=(p_payload->>'month')::date;
  if m is null or extract(day from m)<>1 then raise exception 'Tháng không hợp lệ.'; end if;
 end if;
 if p_action='sessions' then
  select coalesce(jsonb_agg(to_jsonb(t) order by t.lesson_date,t.lesson_time),'[]'::jsonb) into out from public.ch1_class_sessions t where class_name=c and lesson_date>=m and lesson_date<m+interval '1 month'; return out;
 elsif p_action='create_session' then
  d:=(p_payload->>'day')::date; tm:=(p_payload->>'time')::time;
  if d is null or tm is null or tm>=time '24:00' then raise exception 'Ngày/giờ không hợp lệ.'; end if;
  if not exists(select 1 from public.ch1_learn_members where class_name=c and not is_teacher) then raise exception 'Thêm học sinh trước khi tạo buổi.'; end if;
  select n into sn from generate_series(1,9) n where not exists(select 1 from public.ch1_class_sessions q where q.class_name=c and q.lesson_date=d and q.session_no=n)
   and not exists(select 1 from public.ch1_learn_attendance a join public.ch1_learn_members st on st.id=a.student_id where st.class_name=c and a.lesson_date=d and a.session_no=n) order by n limit 1;
  if sn is null then raise exception 'Đã hết 9 số buổi trong ngày (gồm cả điểm danh cũ).'; end if;
  insert into public.ch1_class_sessions(class_name,lesson_date,lesson_time,session_no) values(c,d,tm,sn) returning * into s;
  insert into public.ch1_class_roster(session_id,student_id) select s.id,id from public.ch1_learn_members where class_name=c and not is_teacher;
  return to_jsonb(s);
 elsif p_action='move_session' then
  select * into s from public.ch1_class_sessions where id=(p_payload->>'id')::uuid and class_name=c for update;
  if not found then raise exception 'Không tìm thấy buổi.'; end if;
  if (p_payload->>'revision')::integer is distinct from s.revision then raise exception 'Buổi đã thay đổi; tải lại.'; end if;
  d:=(p_payload->>'day')::date; tm:=(p_payload->>'time')::time;
  if d is null or tm is null or tm>=time '24:00' or (s.saved and d>(now() at time zone 'Asia/Ho_Chi_Minh')::date) then raise exception 'Ngày/giờ không hợp lệ.'; end if;
  if exists(select 1 from public.ch1_class_sessions q where q.class_name=c and q.lesson_date=d and q.lesson_time=tm and q.id<>s.id) then raise exception 'Trùng ngày giờ buổi học.'; end if;
  if exists(select 1 from public.ch1_class_roster cr join public.ch1_learn_members st on st.id=cr.student_id where cr.session_id=s.id and (st.is_teacher or st.class_name<>c)) then raise exception 'Danh sách lớp đã thay đổi; không di chuyển điểm danh.'; end if;
  sn:=s.session_no;
  if d<>s.lesson_date then
   select n into sn from generate_series(1,9) n where not exists(select 1 from public.ch1_class_sessions q where q.class_name=c and q.lesson_date=d and q.session_no=n)
    and not exists(select 1 from public.ch1_learn_attendance a join public.ch1_learn_members st on st.id=a.student_id where st.class_name=c and a.lesson_date=d and a.session_no=n) order by n limit 1;
   if sn is null then raise exception 'Ngày này đã hết số buổi.'; end if;
   if s.saved then
    update public.ch1_learn_attendance a set lesson_date=d,session_no=sn where a.lesson_date=s.lesson_date and a.session_no=s.session_no and exists(select 1 from public.ch1_class_roster cr where cr.session_id=s.id and cr.student_id=a.student_id);
   end if;
  end if;
  update public.ch1_class_sessions set lesson_date=d,lesson_time=tm,session_no=sn,revision=revision+1 where id=s.id;
  if s.saved and d<>s.lesson_date then
   perform public.ch1_class_reprice(c,date_trunc('month',s.lesson_date)::date);
   perform public.ch1_class_reprice(c,date_trunc('month',d)::date);
  end if;
  return jsonb_build_object('ok',true);
 elsif p_action in ('session','save') then
  select * into s from public.ch1_class_sessions where id=(p_payload->>'id')::uuid and class_name=c for update;
  if not found then raise exception 'Không tìm thấy buổi của lớp.'; end if;
  if p_action='save' then
   rev:=(p_payload->>'revision')::integer;
   if rev is distinct from s.revision then raise exception 'Buổi đã được sửa. Tải lại trước khi lưu.'; end if;
   if s.lesson_date>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Không thể lưu điểm danh cho ngày tương lai.'; end if;
   if jsonb_typeof(p_payload->'present') is distinct from 'array' then raise exception 'Danh sách có mặt không hợp lệ.'; end if;
   select coalesce(array_agg(v::uuid),'{}'::uuid[]) into ids from jsonb_array_elements_text(p_payload->'present') v;
   if exists(select 1 from unnest(ids) u where u is null or not exists(select 1 from public.ch1_class_roster cr where cr.session_id=s.id and cr.student_id=u)) then raise exception 'Học sinh không thuộc buổi học.'; end if;
   if cardinality(ids)<>(select count(distinct u) from unnest(ids) u) then raise exception 'Danh sách có mặt bị trùng.'; end if;
   if exists(select 1 from public.ch1_class_roster cr join public.ch1_learn_members st on st.id=cr.student_id where cr.session_id=s.id and (st.is_teacher or st.class_name<>c)) then raise exception 'Danh sách lớp đã thay đổi; không ghi đè điểm danh lớp khác.'; end if;
   -- Draft sessions must not overwrite historical attendance created outside this module.
   if not s.saved and exists(select 1 from public.ch1_class_roster cr join public.ch1_learn_attendance a on a.student_id=cr.student_id where cr.session_id=s.id and a.lesson_date=s.lesson_date and a.session_no=s.session_no) then raise exception 'Số buổi đã có dữ liệu cũ. Không ghi đè.'; end if;
   insert into public.ch1_learn_attendance(student_id,lesson_date,session_no,status)
   select student_id,s.lesson_date,s.session_no,case when student_id=any(ids) then 'present' else 'absent' end from public.ch1_class_roster where session_id=s.id
   on conflict(student_id,lesson_date,session_no) do update set status=excluded.status;
   update public.ch1_class_sessions set saved=true,revision=revision+1 where id=s.id returning * into s;
   perform public.ch1_class_reprice(c,date_trunc('month',s.lesson_date)::date);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',st.id,'name',st.display_name,'login_id',st.login_id,'present',coalesce(a.status='present',false)) order by st.display_name,st.id),'[]'::jsonb) into out from public.ch1_class_roster cr join public.ch1_learn_members st on st.id=cr.student_id left join public.ch1_learn_attendance a on s.saved and a.student_id=st.id and a.lesson_date=s.lesson_date and a.session_no=s.session_no where cr.session_id=s.id;
  return to_jsonb(s)||jsonb_build_object('rows',out);
 elsif p_action in ('fees','rate','payment') then
  if p_action='rate' then
   if jsonb_typeof(p_payload->'rate') is distinct from 'number' or (p_payload->>'rate') !~ '^[0-9]+$' then raise exception 'Đơn giá phải là số nguyên không âm.'; end if;
   r:=(p_payload->>'rate')::integer;
   insert into public.ch1_class_rates values(c,m,r) on conflict(class_name,month_start) do update set rate=excluded.rate;
   perform public.ch1_class_reprice(c,m);
  elsif p_action='payment' then
   uid:=(p_payload->>'student')::uuid;
   if not exists(select 1 from public.ch1_learn_members where id=uid and class_name=c and not is_teacher) then raise exception 'Học sinh không thuộc lớp.'; end if;
   if jsonb_typeof(p_payload->'paid') is distinct from 'number' or (p_payload->>'paid') !~ '^[0-9]+$' then raise exception 'Số tiền không hợp lệ.'; end if;
   pay:=(p_payload->>'paid')::integer;
   -- Reject payment for students without a fee record rather than assuming zero due.
   update public.ch1_learn_fees set amount_paid=pay where student_id=uid and month_start=m;
   if not found then raise exception 'Chưa có khoản phải thu. Đặt đơn giá trước.'; end if;
  end if;
  select rate into r from public.ch1_class_rates where class_name=c and month_start=m;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.name,t.id),'[]'::jsonb) into out from (
   select st.id,st.display_name as name,st.login_id,count(a.student_id) filter(where a.status='present') as present,count(a.student_id) filter(where a.status='absent') as absent,count(a.student_id) filter(where a.status='excused') as excused,
   f.amount_due,f.amount_paid from public.ch1_learn_members st left join public.ch1_learn_attendance a on a.student_id=st.id and a.lesson_date>=m and a.lesson_date<m+interval '1 month' left join public.ch1_learn_fees f on f.student_id=st.id and f.month_start=m where st.class_name=c and not st.is_teacher group by st.id,st.display_name,st.login_id,f.amount_due,f.amount_paid
  ) t;
  return jsonb_build_object('rate',r,'rows',out);
 end if;
 raise exception 'Thao tác không hợp lệ.';
end $$;

commit;
