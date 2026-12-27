-- Run only against the disposable PostgreSQL CI database.
\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222'),
  ('33333333-3333-4333-8333-333333333333')
on conflict do nothing;

set role service_role;

insert into public.profiles (id, role, teacher_public_status, display_name)
values
  ('11111111-1111-4111-8111-111111111111', 'student', 'not_applicable', 'Social Student A'),
  ('22222222-2222-4222-8222-222222222222', 'teacher', 'approved', 'Approved Teacher'),
  ('33333333-3333-4333-8333-333333333333', 'teacher', 'pending', 'Pending Teacher')
on conflict (id) do update set
  role = excluded.role,
  teacher_public_status = excluded.teacher_public_status,
  display_name = excluded.display_name;

insert into public.lectures (
  id, title, created_by, teacher_name, publication_status
) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Published social test lecture',
   '22222222-2222-4222-8222-222222222222', 'Approved Teacher', 'published'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Pending social test lecture',
   '22222222-2222-4222-8222-222222222222', 'Approved Teacher', 'pending')
on conflict (id) do update set publication_status = excluded.publication_status;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.teacher_follows'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.lecture_likes'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.lecture_comments'::regclass) then
    raise exception 'all social tables must have RLS enabled';
  end if;

  if has_table_privilege('anon', 'public.teacher_follows', 'SELECT')
     or has_table_privilege('anon', 'public.lecture_likes', 'INSERT')
     or has_table_privilege('anon', 'public.lecture_comments', 'SELECT') then
    raise exception 'anon must not have direct social table access';
  end if;

  if has_table_privilege('authenticated', 'public.teacher_follows', 'UPDATE')
     or has_table_privilege('authenticated', 'public.lecture_likes', 'UPDATE')
     or has_table_privilege('authenticated', 'public.lecture_comments', 'UPDATE') then
    raise exception 'authenticated users must not update social rows directly';
  end if;

  if has_function_privilege('anon', 'public.approved_teacher_follower_count(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.approved_teacher_follower_count(uuid)', 'EXECUTE') then
    raise exception 'follower aggregate RPC must be authenticated-only';
  end if;
end
$$;

-- Service-role fixture: include two followers for the approved teacher and
-- one follow targeting a pending teacher, which must never expose a count.
insert into public.teacher_follows (follower_id, teacher_id)
values
  ('33333333-3333-4333-8333-333333333333',
   '22222222-2222-4222-8222-222222222222'),
  ('22222222-2222-4222-8222-222222222222',
   '33333333-3333-4333-8333-333333333333');

-- Seed another user's engagement so the authenticated student can prove
-- that DELETE policies do not permit cross-account removal.
insert into public.lecture_likes (user_id, lecture_id)
values ('22222222-2222-4222-8222-222222222222',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.lecture_comments (user_id, lecture_id, body)
values ('22222222-2222-4222-8222-222222222222',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Teacher-owned comment.');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

-- Valid follow, idempotency via primary key, and accurate count.
insert into public.teacher_follows (follower_id, teacher_id)
values ('11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222');

do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.teacher_follows (follower_id, teacher_id)
    values ('11111111-1111-4111-8111-111111111111',
            '22222222-2222-4222-8222-222222222222');
  exception when unique_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'duplicate follow was not rejected'; end if;

  blocked := false;
  begin
    insert into public.teacher_follows (follower_id, teacher_id)
    values ('22222222-2222-4222-8222-222222222222',
            '11111111-1111-4111-8111-111111111111');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then raise exception 'spoofed follower identity was not blocked'; end if;

  blocked := false;
  begin
    insert into public.teacher_follows (follower_id, teacher_id)
    values ('11111111-1111-4111-8111-111111111111',
            '33333333-3333-4333-8333-333333333333');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then raise exception 'follow of unapproved teacher was not blocked'; end if;

  if (select count(*) from public.teacher_follows
      where teacher_id = '22222222-2222-4222-8222-222222222222') <> 1 then
    raise exception 'authenticated users must only read their own follow rows';
  end if;

  if public.approved_teacher_follower_count(
       '22222222-2222-4222-8222-222222222222') <> 2 then
    raise exception 'aggregate follower count must include all persisted followers';
  end if;

  if public.approved_teacher_follower_count(
       '33333333-3333-4333-8333-333333333333') <> 0 then
    raise exception 'pending teacher follower count must remain hidden';
  end if;
end
$$;

-- Valid like and comment on a published lecture.
insert into public.lecture_likes (user_id, lecture_id)
values ('11111111-1111-4111-8111-111111111111',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.lecture_comments (user_id, lecture_id, body)
values ('11111111-1111-4111-8111-111111111111',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Useful lecture.');

do $$
declare
  blocked boolean := false;
begin
  begin
    insert into public.lecture_likes (user_id, lecture_id)
    values ('22222222-2222-4222-8222-222222222222',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then raise exception 'spoofed like identity was not blocked'; end if;

  blocked := false;
  begin
    insert into public.lecture_likes (user_id, lecture_id)
    values ('11111111-1111-4111-8111-111111111111',
            'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then raise exception 'like on unpublished lecture was not blocked'; end if;

  blocked := false;
  begin
    insert into public.lecture_comments (user_id, lecture_id, body)
    values ('11111111-1111-4111-8111-111111111111',
            'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Not public.');
  exception when insufficient_privilege then
    blocked := true;
  end;
  if not blocked then raise exception 'comment on unpublished lecture was not blocked'; end if;

  blocked := false;
  begin
    insert into public.lecture_comments (user_id, lecture_id, body)
    values ('11111111-1111-4111-8111-111111111111',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '   ');
  exception when check_violation then
    blocked := true;
  end;
  if not blocked then raise exception 'blank comment was not blocked'; end if;

  if (select count(*) from public.lecture_likes
      where lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 1 then
    raise exception 'like count must equal persisted like rows';
  end if;
  if (select count(*) from public.lecture_comments
      where lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 2 then
    raise exception 'comment count must equal persisted comment rows';
  end if;

  -- DELETE filtered to a different owner must affect zero rows, not another
  -- user's follow, like, or comment.
  delete from public.teacher_follows
  where follower_id = '33333333-3333-4333-8333-333333333333'
    and teacher_id = '22222222-2222-4222-8222-222222222222';
  delete from public.lecture_likes
  where user_id = '22222222-2222-4222-8222-222222222222'
    and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  delete from public.lecture_comments
  where user_id = '22222222-2222-4222-8222-222222222222'
    and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  if not exists (select 1 from public.teacher_follows
      where follower_id = '33333333-3333-4333-8333-333333333333'
        and teacher_id = '22222222-2222-4222-8222-222222222222') then
    raise exception 'user deleted another account follow';
  end if;
  if not exists (select 1 from public.lecture_likes
      where user_id = '22222222-2222-4222-8222-222222222222'
        and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then
    raise exception 'user deleted another account like';
  end if;
  if not exists (select 1 from public.lecture_comments
      where user_id = '22222222-2222-4222-8222-222222222222'
        and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then
    raise exception 'user deleted another account comment';
  end if;
end
$$;

-- A user may remove their own follow/like/comment, but cannot remove another user's.
delete from public.teacher_follows
where follower_id = '11111111-1111-4111-8111-111111111111'
  and teacher_id = '22222222-2222-4222-8222-222222222222';
delete from public.lecture_likes
where user_id = '11111111-1111-4111-8111-111111111111'
  and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
delete from public.lecture_comments
where user_id = '11111111-1111-4111-8111-111111111111'
  and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

reset role;
rollback;

select 'social system SQL integration checks passed' as result;
