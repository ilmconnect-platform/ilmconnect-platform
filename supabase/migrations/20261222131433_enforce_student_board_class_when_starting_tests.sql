-- Enforce a student's stored board and class in the server-side test-start RPC.
create or replace function public.start_test(p_test_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_test public.tests%rowtype;
  v_count integer;
  v_attempt_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into v_profile from public.profiles where id = v_uid and role = 'student' for update;
  if not found then raise exception 'Only student accounts can start tests' using errcode = '42501'; end if;
  if nullif(trim(coalesce(v_profile.board, '')), '') is null
     or nullif(trim(coalesce(v_profile.education_level, '')), '') is null then
    raise exception 'Complete your educational board and class in your profile before starting a test' using errcode = '22023';
  end if;
  select * into v_test from public.tests
   where id = p_test_id and status = 'published'
     and (available_from is null or available_from <= now())
     and (available_until is null or available_until > now())
   for share;
  if not found then raise exception 'Test is not currently available' using errcode = 'P0002'; end if;
  if lower(trim(coalesce(v_profile.board, ''))) <> lower(trim(coalesce(v_test.board, '')))
     or lower(trim(coalesce(v_profile.education_level, ''))) <> lower(trim(coalesce(v_test.class_level, ''))) then
    raise exception 'This test is not assigned to your educational board and class' using errcode = '42501';
  end if;
  select count(*) into v_count from public.test_attempts where test_id = p_test_id and student_id = v_uid;
  if v_count >= v_test.max_attempts then raise exception 'Maximum attempts reached' using errcode = '22023'; end if;
  insert into public.test_attempts(test_id, student_id, started_at, expires_at)
  values (p_test_id, v_uid, now(), now() + make_interval(mins => v_test.duration_minutes))
  returning id into v_attempt_id;
  return v_attempt_id;
end;
$function$;
