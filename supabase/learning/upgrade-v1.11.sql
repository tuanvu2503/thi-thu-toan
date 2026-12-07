-- Math Studio Classroom, additive migration after v1.10 / v1.9.1.
-- Existing Supabase accounts, attendance, fees and Drive files are retained.
begin;
create table if not exists public.ch1_classrooms (
 name text primary key check(length(btrim(name)) between 1 and 80), created_at timestamptz not null default now()
);
insert into public.ch1_classrooms(name) select distinct class_name from public.ch1_learn_members where not is_teacher on conflict do nothing;
create table if not exists public.ch1_class_sessions (
 id uuid primary key default gen_random_uuid(), class_name text not null references public.ch1_classrooms(name), lesson_date date not null,
 lesson_time time not null, session_no smallint not null check(session_no between 1 and 9), saved boolean not null default false,
 revision integer not null default 0, unique(class_name,lesson_date,lesson_time), unique(class_name,lesson_date,session_no)
);
create table if not exists public.ch1_class_roster (
 session_id uuid not null references public.ch1_class_sessions(id) on delete cascade,
 student_id uuid not null references public.ch1_learn_members(id) on delete cascade,
 primary key(session_id,student_id)
);
create table if not exists public.ch1_class_rates (
 class_name text not null references public.ch1_classrooms(name), month_start date not null check(extract(day from month_start)=1),
 rate integer not null check(rate between 0 and 100000000), primary key(class_name,month_start)
);
create index if not exists ch1_class_sessions_date on public.ch1_class_sessions(class_name,lesson_date);
create index if not exists ch1_class_roster_student on public.ch1_class_roster(student_id);
-- All access to the new tables is through the teacher-only RPC. Existing student RLS remains unchanged.
alter table public.ch1_classrooms enable row level security;
alter table public.ch1_class_sessions enable row level security;
alter table public.ch1_class_roster enable row level security;
alter table public.ch1_class_rates enable row level security;
revoke all on public.ch1_classrooms,public.ch1_class_sessions,public.ch1_class_roster,public.ch1_class_rates from public,anon,authenticated;
-- Recalculate only the chosen class/month after an explicit rate setting; never reset payments.
create or replace function public.ch1_class_reprice(c text, m date) returns void
language plpgsql security definer set search_path='' as $$
declare r integer;
begin
 select rate into r from public.ch1_class_rates where class_name=c and month_start=m;
 if not found then return; end if;
 insert into public.ch1_learn_fees(student_id,month_start,amount_due,amount_paid)
 select st.id,m,(count(a.student_id)*r)::integer,0 from public.ch1_learn_members st
 left join public.ch1_learn_attendance a on a.student_id=st.id and a.status='present' and a.lesson_date>=m and a.lesson_date<(m+interval '1 month')
 where not st.is_teacher and st.class_name=c group by st.id
 on conflict(student_id,month_start) do update set amount_due=excluded.amount_due;
end $$;
revoke all on function public.ch1_class_reprice(text,date) from public,anon,authenticated;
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
 if p_action in ('create_session','save','rate','payment') then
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
revoke all on function public.ch1_classroom(text,jsonb) from public,anon,authenticated;
grant execute on function public.ch1_classroom(text,jsonb) to authenticated;
commit;
