-- Reject NULL review decisions before a pending test can be changed.
-- Keep the existing Founder-only review checks and validation behavior.

create or replace function public.founder_review_test(
  p_test_id uuid,
  p_decision text,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_test public.tests%rowtype;
  v_question_count integer;
  v_question_marks numeric(10,2);
  v_missing_keys integer;
  v_new_status text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if not exists(select 1 from public.profiles where id=v_uid and role='founder') then
    raise exception 'Only the founder can review tests';
  end if;
  if p_decision is null or p_decision not in ('approve','request_changes','reject') then
    raise exception 'Invalid review decision' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_notes,''))) < 5 then
    raise exception 'Please provide a meaningful review note';
  end if;

  select * into v_test
  from public.tests
  where id=p_test_id
  for update;
  if not found then
    raise exception 'Test not found';
  end if;
  if v_test.status <> 'pending_review' then
    raise exception 'Only tests awaiting review can be decided';
  end if;

  select count(*),coalesce(sum(marks),0)
  into v_question_count,v_question_marks
  from public.test_questions
  where test_id=p_test_id;

  if p_decision='approve' then
    if v_question_count=0 or v_question_marks<>v_test.total_marks then
      raise exception 'Test question count or marks total is invalid';
    end if;
    select count(*) into v_missing_keys
    from public.test_questions q
    left join public.test_question_keys k on k.question_id=q.id
    where q.test_id=p_test_id and q.question_type='mcq' and k.question_id is null;
    if v_missing_keys>0 then
      raise exception 'One or more MCQ answer keys are missing';
    end if;
    v_new_status := 'published';
  elsif p_decision='request_changes' then
    v_new_status := 'draft';
  else
    v_new_status := 'archived';
  end if;

  update public.tests
  set status=v_new_status,
      review_notes=left(trim(p_notes),2000),
      reviewed_by=v_uid,
      reviewed_at=now(),
      updated_at=now()
  where id=p_test_id;

  return jsonb_build_object('test_id',p_test_id,'status',v_new_status);
end;
$function$;
