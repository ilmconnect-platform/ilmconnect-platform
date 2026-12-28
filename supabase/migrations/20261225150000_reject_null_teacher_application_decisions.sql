-- Reject NULL decisions before any teacher application or profile changes.
-- Preserve the existing Founder-only review flow and audit behavior.

create or replace function public.founder_review_teacher_application(
  p_application_id uuid,
  p_decision text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_application public.teacher_applications%rowtype;
  v_role text;
  v_public_status text;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles
    where id = v_actor and role = 'founder'
  ) then
    raise exception 'Founder permission required' using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in (
    'approved','rejected','under_review','needs_information','suspended','appealed'
  ) then
    raise exception 'Invalid teacher application decision' using errcode = '22023';
  end if;

  select * into v_application
  from public.teacher_applications
  where id = p_application_id
  for update;

  if not found then
    raise exception 'Teacher application not found' using errcode = 'P0002';
  end if;

  if p_decision = 'approved' then
    v_role := 'teacher';
    v_public_status := 'approved';
  elsif p_decision = 'suspended' then
    v_role := 'teacher';
    v_public_status := 'suspended';
  else
    v_role := 'student';
    v_public_status := case when p_decision = 'rejected' then 'rejected' else 'pending' end;
  end if;

  update public.teacher_applications
  set status = p_decision,
      reviewed_by = v_actor,
      reviewed_at = now(),
      review_notes = p_notes,
      updated_at = now()
  where id = p_application_id;

  update public.profiles
  set role = v_role,
      teacher_public_status = v_public_status
  where id = v_application.user_id;

  insert into public.audit_log(actor_id, actor_type, action, target_table, target_id, before_data, after_data, reason)
  values (
    v_actor, 'founder', 'teacher_application_' || p_decision,
    'teacher_applications', p_application_id,
    jsonb_build_object('status', v_application.status),
    jsonb_build_object('status', p_decision, 'user_id', v_application.user_id),
    p_notes
  );

  return jsonb_build_object(
    'application_id', p_application_id,
    'user_id', v_application.user_id,
    'decision', p_decision,
    'profile_role', v_role,
    'teacher_public_status', v_public_status
  );
end;
$function$;
