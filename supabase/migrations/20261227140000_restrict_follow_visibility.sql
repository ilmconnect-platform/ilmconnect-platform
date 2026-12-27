-- Restrict follow-row visibility while preserving aggregate follower counts.
-- Feature branch only; do not apply to production without explicit approval.

drop policy if exists teacher_follows_read_authenticated on public.teacher_follows;
create policy teacher_follows_read_own
on public.teacher_follows for select to authenticated
using (follower_id = (select auth.uid()));

create or replace function private.approved_teacher_follower_count(target_teacher_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $social$
  select case
    when exists (
      select 1
      from public.profiles as teacher
      where teacher.id = target_teacher_id
        and teacher.role = 'teacher'
        and teacher.teacher_public_status = 'approved'
    )
    then (
      select count(*)::bigint
      from public.teacher_follows as follow_row
      where follow_row.teacher_id = target_teacher_id
    )
    else 0::bigint
  end;
$social$;

revoke all on function private.approved_teacher_follower_count(uuid) from public, anon;
grant execute on function private.approved_teacher_follower_count(uuid) to authenticated;
