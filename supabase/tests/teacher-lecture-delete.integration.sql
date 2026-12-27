\set ON_ERROR_STOP on
-- A teacher may delete their own pending video and receives only their own object path.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
do $$
declare result record;
begin
  select * into result from public.delete_own_lecture('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  if result.deleted is distinct from true
     or result.bucket_id is distinct from 'lecture-videos'
     or result.object_path is distinct from '11111111-1111-4111-8111-111111111111/own-pending.mp4' then
    raise exception 'Own pending video deletion did not return the expected cleanup path';
  end if;
  if exists (select 1 from public.lectures where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then
    raise exception 'Own pending video row was not deleted';
  end if;
end $$;
-- A teacher can also delete their own already-published PDF.
do $$
declare result record;
begin
  select * into result from public.delete_own_lecture('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  if result.bucket_id is distinct from 'lecture-pdfs'
     or result.object_path is distinct from '11111111-1111-4111-8111-111111111111/own-published.pdf' then
    raise exception 'Own published PDF did not return the expected cleanup path';
  end if;
end $$;
-- Another teacher's lecture must remain untouched.
do $$
begin
  begin
    perform * from public.delete_own_lecture('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    raise exception 'Teacher deleted another teacher lecture';
  exception when insufficient_privilege then
    null;
  end;
  if not exists (select 1 from public.lectures where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') then
    raise exception 'Foreign teacher lecture was removed';
  end if;
end $$;
-- Malformed path cannot be returned for storage deletion.
do $$
declare result record;
begin
  select * into result from public.delete_own_lecture('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  if result.bucket_id is not null or result.object_path is not null then
    raise exception 'Deletion returned a path outside the authenticated owner folder';
  end if;
end $$;
reset role;
-- Students and anonymous users cannot invoke the deletion RPC.
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', false);
do $$
begin
  begin
    perform * from public.delete_own_lecture('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    raise exception 'Student invoked teacher deletion RPC';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.delete_own_lecture(uuid)', 'EXECUTE') then
    raise exception 'Anonymous role can execute teacher deletion RPC';
  end if;
  if not has_function_privilege('authenticated', 'public.delete_own_lecture(uuid)', 'EXECUTE') then
    raise exception 'Authenticated role cannot execute own lecture deletion RPC';
  end if;
end $$;
