-- ============================================================
-- ADMIN REVERT WORKFLOW MIGRATION v6
-- Run this in the Supabase SQL Editor AFTER v4 (reviewer workflow)
-- ============================================================

-- 1. Update assignment status check constraint to include 'reverted'
alter table public.task_assignments drop constraint if exists task_assignments_status_check;
alter table public.task_assignments add constraint task_assignments_status_check
  check (status in ('claimed', 'submitted', 'reviewer_approved', 'reverted', 'approved', 'rejected'));

-- 2. NOTIFICATION: when admin reverts a submission for revision
--    Notify the ambassador that they can edit and re-submit (even after deadline)
create or replace function public.handle_assignment_reverted()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  task_title text;
begin
  if new.status = 'reverted' and old.status is distinct from 'reverted' then
    select title into task_title
    from public.tasks where id = new.task_id;

    insert into public.notifications (user_id, type, title, message, metadata)
    values (
      new.user_id,
      'submission_reverted',
      'Submission Reverted for Revision',
      'Your submission for "' || coalesce(task_title, 'Unknown Task') || '" was reverted by an admin. You can edit and re-submit it from your Tasks page.',
      jsonb_build_object(
        'task_id', new.task_id,
        'assignment_id', new.id,
        'admin_remarks', coalesce(new.admin_remarks, '')
      )
    );
  end if;
  return new;
end;
$$;

create or replace trigger on_assignment_reverted
  after update of status on public.task_assignments
  for each row execute procedure public.handle_assignment_reverted();
