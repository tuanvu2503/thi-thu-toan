-- Read-only checks. Run after upgrade-v1.11.sql.
begin;
do $$
declare t text; u uuid; denied boolean:=false;
begin
 foreach t in array array['ch1_classrooms','ch1_class_sessions','ch1_class_roster','ch1_class_rates'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then raise exception 'RLS missing: %',t;end if;
  if has_table_privilege('authenticated','public.'||t,'SELECT') or has_table_privilege('authenticated','public.'||t,'INSERT') or has_table_privilege('authenticated','public.'||t,'UPDATE') or has_table_privilege('authenticated','public.'||t,'DELETE') or has_table_privilege('anon','public.'||t,'SELECT') then raise exception 'Unsafe table privileges: %',t;end if;
 end loop;
 if has_function_privilege('anon','public.ch1_classroom(text,jsonb)','EXECUTE') or not has_function_privilege('authenticated','public.ch1_classroom(text,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.ch1_class_reprice(text,date)','EXECUTE') then raise exception 'Unsafe RPC permissions';end if;
 select id into u from public.ch1_learn_members where not is_teacher limit 1;
 if u is not null then
  perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
  begin perform public.ch1_classroom('classes','{}');exception when insufficient_privilege then denied:=true;end;
  if not denied then raise exception 'Student can access classroom RPC';end if;
 end if;
 select id into u from public.ch1_learn_members where is_teacher limit 1;
 if u is null then raise exception 'Need a teacher account';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 if jsonb_typeof(public.ch1_classroom('classes','{}'))<>'array' then raise exception 'Teacher cannot load classes';end if;
end $$;
select 'PASS: classroom tables, RLS, RPC permissions, teacher read' as result;
rollback;
