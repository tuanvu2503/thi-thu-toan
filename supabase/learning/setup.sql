-- CH1 Math Learning v1.5. Run once in a NEW Supabase project (recommended).
-- No changes to legacy khao_thi_* tables. No real account is created by this script.
begin;
create table if not exists public.ch1_learn_members (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 120),
  class_name text not null check (length(class_name) between 1 and 80),
  is_teacher boolean not null default false
);
create or replace function public.ch1_learn_teacher() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.ch1_learn_members where id=auth.uid() and is_teacher);
$$;
create or replace function public.ch1_learn_class() returns text
language sql stable security definer set search_path = '' as $$
 select class_name from public.ch1_learn_members where id=auth.uid();
$$;
create table if not exists public.ch1_learn_theory (
 id uuid primary key default gen_random_uuid(), class_name text not null,
 week_start date not null check(extract(isodow from week_start)=1),
 title text not null check(length(title) between 1 and 160),
 body text not null check(length(body) between 1 and 30000),
 created_at timestamptz not null default now()
);
create table if not exists public.ch1_learn_tasks (
 id uuid primary key default gen_random_uuid(), class_name text not null,
 week_start date not null check(extract(isodow from week_start)=1), due_on date not null check(due_on>=week_start),
 title text not null check(length(title) between 1 and 160),
 exam_slug text not null check(exam_slug ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
 exam jsonb not null, topics jsonb not null,
 created_at timestamptz not null default now()
);
create table if not exists public.ch1_learn_keys (
 task_id uuid primary key references public.ch1_learn_tasks(id) on delete cascade,
 exam jsonb not null
);
create table if not exists public.ch1_learn_attempts (
 task_id uuid not null references public.ch1_learn_tasks(id) on delete restrict,
 student_id uuid not null references public.ch1_learn_members(id) on delete cascade,
 answers jsonb not null, review jsonb not null,
 points numeric not null, max_points numeric not null check(max_points>0),
 submitted_at timestamptz not null default now(),
 primary key(task_id,student_id)
);
create index if not exists ch1_learn_attempts_student_idx on public.ch1_learn_attempts(student_id,submitted_at);
alter table public.ch1_learn_members enable row level security;
alter table public.ch1_learn_theory enable row level security;
alter table public.ch1_learn_tasks enable row level security;
alter table public.ch1_learn_keys enable row level security;
alter table public.ch1_learn_attempts enable row level security;
revoke all on public.ch1_learn_members, public.ch1_learn_theory, public.ch1_learn_tasks, public.ch1_learn_keys, public.ch1_learn_attempts from public,anon,authenticated;
grant select on public.ch1_learn_members,public.ch1_learn_theory,public.ch1_learn_tasks,public.ch1_learn_attempts to authenticated;
grant insert on public.ch1_learn_theory to authenticated;
drop policy if exists ch1_members_read on public.ch1_learn_members;
create policy ch1_members_read on public.ch1_learn_members for select to authenticated using(id=auth.uid() or public.ch1_learn_teacher());
drop policy if exists ch1_theory_read on public.ch1_learn_theory;
create policy ch1_theory_read on public.ch1_learn_theory for select to authenticated using(class_name=public.ch1_learn_class() or public.ch1_learn_teacher());
drop policy if exists ch1_theory_teacher_write on public.ch1_learn_theory;
create policy ch1_theory_teacher_write on public.ch1_learn_theory for insert to authenticated with check(public.ch1_learn_teacher());
drop policy if exists ch1_tasks_read on public.ch1_learn_tasks;
create policy ch1_tasks_read on public.ch1_learn_tasks for select to authenticated using(class_name=public.ch1_learn_class() or public.ch1_learn_teacher());
drop policy if exists ch1_attempts_read on public.ch1_learn_attempts;
create policy ch1_attempts_read on public.ch1_learn_attempts for select to authenticated using(student_id=auth.uid() or public.ch1_learn_teacher());
-- No student or teacher direct write to results or answer keys. Functions below handle creation and scoring.
create or replace function public.ch1_learn_num(s text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare t text; m text[]; d numeric;
begin
 t:=replace(replace(regexp_replace(coalesce(s,''),'[[:space:]]','','g'),'{,}',','),',','.');
 t:=trim(both '$' from t);
 if length(t)>100 then return null; end if;
 if t ~ '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)$' then return t::numeric; end if;
 m:=regexp_match(t,'^\\(frac|dfrac|tfrac)\{([+-]?[0-9]+(\.[0-9]+)?)\}\{([+-]?[0-9]+(\.[0-9]+)?)\}$');
 if m is not null then d:=m[4]::numeric; if d<>0 then return m[2]::numeric/d; end if; return null; end if;
 m:=regexp_match(t,'^([+-]?[0-9]+(\.[0-9]+)?)/([+-]?[0-9]+(\.[0-9]+)?)$');
 if m is not null then d:=m[3]::numeric; if d<>0 then return m[1]::numeric/d; end if; end if;
 return null;
end $$;
create or replace function public.ch1_learn_valid_points(x jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
 if jsonb_typeof(x) is distinct from 'number' then return false; end if;
 v:=(x#>>'{}')::numeric; return v>=0 and v<=1000 and v=round(v,4);
end $$;
create or replace function public.ch1_learn_create_task(p_class text,p_week date,p_due date,p_title text,p_slug text,p_exam jsonb,p_topics jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r jsonb; q jsonb; clean jsonb:='[]'; tid uuid; ids text[]:='{}'; k text; i integer; max_total numeric:=0;
begin
 if not public.ch1_learn_teacher() then raise exception 'Chỉ giáo viên được giao bài'; end if;
 if not exists(select 1 from public.ch1_learn_members where class_name=p_class and not is_teacher) then raise exception 'Lớp chưa có học sinh'; end if;
 if p_exam->>'schema' is distinct from '1' or p_exam->>'publicAnswers' is distinct from 'true' or jsonb_typeof(p_exam->'questions') is distinct from 'array' or pg_column_size(p_exam)>3000000 then raise exception 'Cần đề luyện có đáp án, tối đa 3 MB'; end if;
 if jsonb_array_length(p_exam->'questions') not between 1 and 300 then raise exception 'Số câu không hợp lệ'; end if;
 if jsonb_typeof(p_topics) is distinct from 'object' then raise exception 'Chuyên đề không hợp lệ'; end if;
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
  if length(coalesce(p_topics->>k,''))>120 then raise exception 'Tên chuyên đề quá dài'; end if;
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
    if jsonb_typeof(q->'answer') not in ('number','string') or coalesce(q->>'answer','')='' then raise exception 'Thiếu đáp án ngắn'; end if;
    max_total:=max_total+(r->>'short')::numeric;
   else raise exception 'Bản này chỉ giao bài tự chấm (ABCD, Đ/S, trả lời ngắn)';
  end case;
  clean:=clean||jsonb_build_array(q-'answer'-'solution');
 end loop;
 if max_total<=0 then raise exception 'Tổng điểm phải lớn hơn 0'; end if;
 p_exam:=p_exam||jsonb_build_object('scoring',r,'title',p_title);
 insert into public.ch1_learn_tasks(class_name,week_start,due_on,title,exam_slug,exam,topics)
 values(p_class,p_week,p_due,p_title,p_slug,p_exam||jsonb_build_object('questions',clean,'publicAnswers',false),p_topics) returning id into tid;
 insert into public.ch1_learn_keys(task_id,exam) values(tid,p_exam);
 return tid;
end $$;
create or replace function public.ch1_learn_submit(p_task uuid,p_answers jsonb)
returns public.ch1_learn_attempts language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid(); t public.ch1_learn_tasks; old public.ch1_learn_attempts; doc jsonb; r jsonb; q jsonb; a jsonb; k text; n int; i int; got numeric; mx numeric; total numeric:=0; maximum numeric:=0; review jsonb:='[]'; clean_answers jsonb:='{}'; x numeric; y numeric; short_ok boolean;
begin
 if u is null or public.ch1_learn_teacher() or public.ch1_learn_class() is null then raise exception 'Cần tài khoản học sinh được cấp quyền'; end if;
 select * into t from public.ch1_learn_tasks where id=p_task and class_name=public.ch1_learn_class();
 if not found then raise exception 'Không có quyền làm bài này'; end if;
 select * into old from public.ch1_learn_attempts where task_id=p_task and student_id=u;
 if found then return old; end if;
 if jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers)>100000 then raise exception 'Bài làm không hợp lệ'; end if;
 select exam into doc from public.ch1_learn_keys where task_id=p_task;
 r:=doc->'scoring';
 for q in select value from jsonb_array_elements(doc->'questions') loop
  k:=q->>'id'; a:=p_answers->k; got:=0; n:=0; short_ok:=false;
  case q->>'kind'
   when 'mc' then
    mx:=(r->>'mc')::numeric;
    if jsonb_typeof(a)='number' and a#>>'{}' in ('0','1','2','3') then if a=q->'answer' then got:=mx; end if; else a:='null'; end if;
   when 'tf' then
    mx:=(r->'tf'->>3)::numeric;
    if jsonb_typeof(a)='array' then
     if jsonb_array_length(a)<>4 then a:='null'; else
      for i in 0..3 loop if jsonb_typeof(a->i)='boolean' and a->i=q->'answer'->i then n:=n+1; end if; end loop;
      a:=jsonb_build_array(case when jsonb_typeof(a->0)='boolean' then a->0 else 'null'::jsonb end,case when jsonb_typeof(a->1)='boolean' then a->1 else 'null'::jsonb end,case when jsonb_typeof(a->2)='boolean' then a->2 else 'null'::jsonb end,case when jsonb_typeof(a->3)='boolean' then a->3 else 'null'::jsonb end);
     end if;
    else a:='null'; end if;
    if n>0 then got:=(r->'tf'->>(n-1))::numeric; end if;
   when 'short' then
    mx:=(r->>'short')::numeric;
    if jsonb_typeof(a)='string' and length(a#>>'{}')<=4 and btrim(a#>>'{}')<>'' then
     x:=public.ch1_learn_num(a#>>'{}'); y:=public.ch1_learn_num(q->>'answer');
     if (x is not null and y is not null and abs(x-y)<0.00000001) or ((x is null or y is null) and btrim(a#>>'{}')=btrim(q->>'answer')) then got:=mx; short_ok:=true; end if;
    else a:='null'; end if;
  end case;
  clean_answers:=clean_answers||jsonb_build_object(k,coalesce(a,'null'::jsonb));
  review:=review||jsonb_build_array(q||jsonb_build_object('topic',coalesce(nullif(btrim(t.topics->>k),''),'Chưa phân loại'),'got',got,'max',mx,'correct',case when q->>'kind'='tf' then n=4 when q->>'kind'='mc' then coalesce(a=q->'answer',false) else short_ok end,'correctItems',case when q->>'kind'='tf' then n else null end));
  total:=total+got; maximum:=maximum+mx;
 end loop;
 insert into public.ch1_learn_attempts(task_id,student_id,answers,review,points,max_points) values(p_task,u,clean_answers,review,total,maximum) on conflict(task_id,student_id) do nothing;
 select * into old from public.ch1_learn_attempts where task_id=p_task and student_id=u;
 return old;
end $$;
revoke all on function public.ch1_learn_teacher(),public.ch1_learn_class(),public.ch1_learn_num(text),public.ch1_learn_valid_points(jsonb),public.ch1_learn_create_task(text,date,date,text,text,jsonb,jsonb),public.ch1_learn_submit(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.ch1_learn_teacher(),public.ch1_learn_class(),public.ch1_learn_create_task(text,date,date,text,text,jsonb,jsonb),public.ch1_learn_submit(uuid,jsonb) to authenticated;
commit;
