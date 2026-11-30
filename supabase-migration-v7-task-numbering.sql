-- ============================================================
-- AUTOMATIC TASK NUMBERING MIGRATION v7
-- Run this in the Supabase SQL Editor
-- ============================================================

-- 1. Add task_number column (nullable first for backfilling existing tasks)
alter table public.tasks
  add column if not exists task_number int;

-- 2. Backfill existing tasks in chronological creation order
with numbered as (
  select id,
         row_number() over (order by created_at asc, id asc) as rn
  from public.tasks
  where task_number is null
),
offset_base as (
  select coalesce(max(task_number), 0) as max_num from public.tasks
)
update public.tasks t
set task_number = offset_base.max_num + numbered.rn
from numbered, offset_base
where t.id = numbered.id;

-- 3. Create sequence and set default for all future task creations
create sequence if not exists public.tasks_task_number_seq start 1;

select setval(
  'public.tasks_task_number_seq',
  greatest(coalesce((select max(task_number) from public.tasks), 0), 1),
  (select count(*) > 0 from public.tasks)
);

alter table public.tasks
  alter column task_number set default nextval('public.tasks_task_number_seq'),
  alter column task_number set not null;

-- 4. Ensure uniqueness
create unique index if not exists idx_tasks_task_number on public.tasks(task_number);
