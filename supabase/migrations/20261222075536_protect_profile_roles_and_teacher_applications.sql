-- Protect profile role and teacher approval fields from self-escalation.
-- Allow teachers to edit their own application only while it is still pending.

create or replace function public.guard_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    new.role is distinct from old.role
    or new.teacher_public_status is distinct from old.teacher_public_status
  ) and current_user not in ('postgres', 'service_role')
    and not exists (
      select 1
      from public.profiles as actor
      where actor.id = (select auth.uid())
        and actor.role = 'founder'
    )
  then
    raise exception 'Only the founder can change account roles or teacher approval status'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_privileged_fields on public.profiles;
create trigger profiles_guard_privileged_fields
before update of role, teacher_public_status on public.profiles
for each row execute function public.guard_profile_privileged_fields();

drop policy if exists teacher_applications_update_own_pending on public.teacher_applications;
create policy teacher_applications_update_own_pending
on public.teacher_applications
for update
to authenticated
using (
  user_id = (select auth.uid())
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
)
with check (
  user_id = (select auth.uid())
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
);
