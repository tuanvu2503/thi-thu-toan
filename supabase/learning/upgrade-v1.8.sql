-- Toan2503 v1.8. Run after v1.7. Additive; no data deletion.
begin;
alter table public.ch1_learn_bank add column if not exists drive_manifest jsonb;
alter table public.ch1_learn_theory add column if not exists drive_file text;
alter table public.ch1_learn_theory add column if not exists drive_import_key text;
create unique index if not exists ch1_theory_drive_import_idx on public.ch1_learn_theory(drive_import_key);
-- A compact bank exam contains only question IDs, kinds, keys and scoring. No stems/solutions/bytes.
create or replace function public.ch1_drive_publish(p_import_key text,p_exam jsonb,p_manifest jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare bid uuid; old public.ch1_learn_bank; q jsonb; a record;
begin
 if not public.ch1_learn_teacher() then raise exception 'Teacher required'; end if;
 if p_import_key is null or p_import_key !~ '^[a-z0-9][a-z0-9-]{0,59}$' then raise exception 'Invalid import key'; end if;
 perform public.ch1_bank_validate(p_exam);
 if octet_length(p_exam::text)>150000 or octet_length(p_manifest::text)>300000 then raise exception 'Metadata too large'; end if;
 if p_exam - array['schema','title','timed','minutes','scoring','publicAnswers','questions'] <> '{}'::jsonb then raise exception 'Unexpected metadata'; end if;
 for q in select value from jsonb_array_elements(p_exam->'questions') loop
  if q - array['id','kind','answer','stem','options'] <> '{}'::jsonb or q->'stem' is distinct from '[]'::jsonb or (q->>'kind' in ('mc','tf') and q->'options' is distinct from '[[],[],[],[]]'::jsonb) then raise exception 'Use compact grading metadata'; end if;
  if q->>'kind'='short' and length(q->>'answer')>100 then raise exception 'Short answer too long'; end if;
 end loop;
 if jsonb_typeof(p_manifest) is distinct from 'object' or p_manifest-array['questions','review','assets'] <> '{}'::jsonb or coalesce(p_manifest->>'questions','') !~ '^[A-Za-z0-9_-]{8,200}$' or coalesce(p_manifest->>'review','') !~ '^[A-Za-z0-9_-]{8,200}$' or p_manifest->>'questions'=p_manifest->>'review' or jsonb_typeof(p_manifest->'assets') is distinct from 'object' then raise exception 'Invalid Drive manifest'; end if;
 for a in select key,value from jsonb_each(p_manifest->'assets') loop
  if a.key !~ '^assets/[a-f0-9]+\.(svg|png|jpe?g|webp)$' or jsonb_typeof(a.value) is distinct from 'object' or coalesce(a.value->>'id','') !~ '^[A-Za-z0-9_-]{8,200}$' or jsonb_typeof(a.value->'public') is distinct from 'boolean' then raise exception 'Invalid Drive image manifest'; end if;
 end loop;
 insert into public.ch1_learn_bank(import_key,title,question_count,created_by,exam,assets,drive_manifest)
 values(p_import_key,p_exam->>'title',jsonb_array_length(p_exam->'questions'),auth.uid(),p_exam,'{}',p_manifest)
 on conflict(import_key) do nothing returning id into bid;
 if bid is not null then return bid; end if;
 select * into old from public.ch1_learn_bank where import_key=p_import_key;
 if old.created_by=auth.uid() and old.exam=p_exam and old.drive_manifest=p_manifest then return old.id; end if;
 raise exception 'Import key already used. Recompile for a new exam.';
end $$;
create or replace function public.ch1_drive_theory_publish(p_import_key text,p_class text,p_week date,p_title text,p_file text) returns uuid
language plpgsql security definer set search_path='' as $$
declare tid uuid; old public.ch1_learn_theory;
begin
 if not public.ch1_learn_teacher() then raise exception 'Teacher required'; end if;
 if p_import_key is null or p_import_key !~ '^[a-f0-9-]{36}$' or coalesce(p_file,'') !~ '^[A-Za-z0-9_-]{8,200}$' then raise exception 'Invalid file'; end if;
 if not exists(select 1 from public.ch1_learn_members where class_name=p_class and not is_teacher) then raise exception 'Class not found'; end if;
 insert into public.ch1_learn_theory(class_name,week_start,title,body,drive_file,drive_import_key)
 values(p_class,p_week,p_title,'Tài liệu PDF',p_file,p_import_key) on conflict(drive_import_key) do nothing returning id into tid;
 if tid is not null then return tid; end if;
 select * into old from public.ch1_learn_theory where drive_import_key=p_import_key;
 if old.class_name=p_class and old.week_start=p_week and old.title=p_title and old.drive_file=p_file then return old.id; end if;
 raise exception 'Import key already used';
end $$;
-- Used by UI to identify Drive-backed tasks without exposing private manifest.
create or replace function public.ch1_drive_task_mode(p_task uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.ch1_learn_tasks t join public.ch1_learn_bank b on b.id=t.bank_id where t.id=p_task and auth.uid() is not null and (public.ch1_learn_teacher() or t.class_name=public.ch1_learn_class()) and b.drive_manifest is not null);
$$;
create or replace function public.ch1_drive_bank_mode(p_bank uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select public.ch1_learn_teacher() and exists(select 1 from public.ch1_learn_bank where id=p_bank and drive_manifest is not null);
$$;
-- Return one exact authorized file. Student cannot request arbitrary Drive IDs.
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
   can_review:=public.ch1_learn_teacher() or exists(select 1 from public.ch1_learn_attempts where task_id=t.id and student_id=auth.uid());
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
revoke all on function public.ch1_drive_publish(text,jsonb,jsonb),public.ch1_drive_theory_publish(text,text,date,text,text),public.ch1_drive_task_mode(uuid),public.ch1_drive_bank_mode(uuid),public.ch1_drive_resolve(text,uuid,text) from public,anon,authenticated;
grant execute on function public.ch1_drive_publish(text,jsonb,jsonb),public.ch1_drive_theory_publish(text,text,date,text,text),public.ch1_drive_task_mode(uuid),public.ch1_drive_bank_mode(uuid),public.ch1_drive_resolve(text,uuid,text) to authenticated;
-- Updated scorer below retains only compact per-question results for Drive-backed exams.
create or replace function public.ch1_learn_submit(p_task uuid,p_answers jsonb)
returns public.ch1_learn_attempts language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid(); t public.ch1_learn_tasks; old public.ch1_learn_attempts; doc jsonb; r jsonb; q jsonb; a jsonb; k text; n int; i int; got numeric; mx numeric; total numeric:=0; maximum numeric:=0; review jsonb:='[]'; clean_answers jsonb:='{}'; x numeric; y numeric; short_ok boolean; is_drive boolean:=false;
begin
 if u is null or public.ch1_learn_teacher() or public.ch1_learn_class() is null then raise exception 'Cần tài khoản học sinh được cấp quyền'; end if;
 select * into t from public.ch1_learn_tasks where id=p_task and class_name=public.ch1_learn_class();
 if not found then raise exception 'Không có quyền làm bài này'; end if;
 select * into old from public.ch1_learn_attempts where task_id=p_task and student_id=u;
 if found then return old; end if;
 if jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers)>100000 then raise exception 'Bài làm không hợp lệ'; end if;
 select exam into doc from public.ch1_learn_keys where task_id=p_task;
 r:=doc->'scoring';
 select exists(select 1 from public.ch1_learn_bank where id=t.bank_id and drive_manifest is not null) into is_drive;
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
  review:=review||jsonb_build_array((case when is_drive then jsonb_build_object('id',q->>'id','kind',q->>'kind') else q end)||jsonb_build_object('topic',coalesce(nullif(btrim(t.topics->>k),''),'Chưa phân loại'),'got',got,'max',mx,'correct',case when q->>'kind'='tf' then n=4 when q->>'kind'='mc' then coalesce(a=q->'answer',false) else short_ok end,'correctItems',case when q->>'kind'='tf' then n else null end));
  total:=total+got; maximum:=maximum+mx;
 end loop;
 insert into public.ch1_learn_attempts(task_id,student_id,answers,review,points,max_points) values(p_task,u,clean_answers,review,total,maximum) on conflict(task_id,student_id) do nothing;
 select * into old from public.ch1_learn_attempts where task_id=p_task and student_id=u;
 return old;
end $$;

commit;
