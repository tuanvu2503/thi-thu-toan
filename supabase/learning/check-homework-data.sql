-- READ ONLY. Save the results before and after each future upgrade.
select 'Bài tập đã giao' as "Dữ liệu",count(*) as "Số lượng" from public.ch1_learn_tasks
union all select 'Bộ đáp án',count(*) from public.ch1_learn_keys
union all select 'Bài nộp và điểm',count(*) from public.ch1_learn_attempts;
select t.class_name as "Lớp", t.week_start as "Tuần",count(distinct t.id) as "Bài đã giao",count(a.task_id) as "Bài đã nộp"
from public.ch1_learn_tasks t left join public.ch1_learn_attempts a on a.task_id=t.id
 group by t.class_name,t.week_start order by t.week_start desc,t.class_name;
