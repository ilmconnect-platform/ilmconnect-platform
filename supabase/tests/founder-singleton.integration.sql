\set ON_ERROR_STOP on
begin;
-- Existing Founder cannot be demoted, replaced, or deleted.
do $$ begin
  begin
    update public.profiles set role='student'
    where id='10000000-0000-0000-0000-000000000005';
    raise exception 'Founder demotion unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.profiles set role='founder'
    where id='10000000-0000-0000-0000-000000000006';
    raise exception 'Second Founder appointment unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  begin
    delete from public.profiles
    where id='10000000-0000-0000-0000-000000000005';
    raise exception 'Founder deletion unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  if (select count(*) from public.profiles where role='founder') <> 1 then
    raise exception 'Founder singleton invariant was violated';
  end if;
end $$;
rollback;
