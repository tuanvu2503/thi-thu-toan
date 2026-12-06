-- Additive migration after v1.8; does not delete existing records.
begin;
alter table public.ch1_learn_members add column if not exists login_id text;
grant select,insert,update on public.ch1_learn_members to service_role;
create table if not exists public.ch1_learn_attendance (
 student_id uuid not null references public.ch1_learn_members(id) on delete cascade,
 lesson_date date not null, session_no smallint not null check(session_no between 1 and 9),
 status text not null check(status in ('present','absent','excused')),
 primary key(student_id,lesson_date,session_no)
);
create table if not exists public.ch1_learn_fees (
 student_id uuid not null references public.ch1_learn_members(id) on delete cascade,
 month_start date not null check(extract(day from month_start)=1),
 amount_due integer not null check(amount_due between 0 and 100000000),
 amount_paid integer not null check(amount_paid between 0 and 100000000),
 primary key(student_id,month_start)
);
create index if not exists ch1_attendance_date_idx on public.ch1_learn_attendance(lesson_date);
create index if not exists ch1_fees_month_idx on public.ch1_learn_fees(month_start);
alter table public.ch1_learn_attendance enable row level security;
alter table public.ch1_learn_fees enable row level security;
revoke all on public.ch1_learn_attendance,public.ch1_learn_fees from public,anon,authenticated;
grant select,insert,update,delete on public.ch1_learn_attendance,public.ch1_learn_fees to authenticated;
grant all on public.ch1_learn_attendance,public.ch1_learn_fees to service_role;
drop policy if exists ch1_attendance_read on public.ch1_learn_attendance;
create policy ch1_attendance_read on public.ch1_learn_attendance for select to authenticated using(student_id=auth.uid() or public.ch1_learn_teacher());
drop policy if exists ch1_attendance_write on public.ch1_learn_attendance;
create policy ch1_attendance_write on public.ch1_learn_attendance for all to authenticated using(public.ch1_learn_teacher()) with check(public.ch1_learn_teacher() and exists(select 1 from public.ch1_learn_members m where m.id=student_id and not m.is_teacher));
drop policy if exists ch1_fees_read on public.ch1_learn_fees;
create policy ch1_fees_read on public.ch1_learn_fees for select to authenticated using(student_id=auth.uid() or public.ch1_learn_teacher());
drop policy if exists ch1_fees_write on public.ch1_learn_fees;
create policy ch1_fees_write on public.ch1_learn_fees for all to authenticated using(public.ch1_learn_teacher()) with check(public.ch1_learn_teacher() and exists(select 1 from public.ch1_learn_members m where m.id=student_id and not m.is_teacher));
commit;
