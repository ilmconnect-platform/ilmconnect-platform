-- Run only against the disposable social PostgreSQL CI database.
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
 ('11111111-1111-4111-8111-111111111111','student','not_applicable','Student'),
 ('22222222-2222-4222-8222-222222222222','teacher','approved','Approved teacher'),
 ('33333333-3333-4333-8333-333333333333','student','not_applicable','Other student')
on conflict (id) do nothing;

insert into public.lectures (id,title,created_by,teacher_name,publication_status)
values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Notification test lecture',
  '22222222-2222-4222-8222-222222222222','Approved teacher','published'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Student-owned notification test lecture',
  '11111111-1111-4111-8111-111111111111','Student','published'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Unpublished notification test lecture',
  '22222222-2222-4222-8222-222222222222','Approved teacher','pending')
on conflict (id) do nothing;

-- Trusted fixture writes verify unpublished engagement never generates notifications.
insert into public.lecture_likes (user_id,lecture_id)
values ('33333333-3333-4333-8333-333333333333',
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
insert into public.lecture_comments (user_id,lecture_id,body)
values ('33333333-3333-4333-8333-333333333333',
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc','Unpublished lecture comment.');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);

insert into public.teacher_follows (follower_id,teacher_id)
values ('11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222');
insert into public.lecture_likes (user_id,lecture_id)
values ('11111111-1111-4111-8111-111111111111',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.lecture_comments (user_id,lecture_id,body)
values ('11111111-1111-4111-8111-111111111111',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Notification test comment.');

-- Self-engagement on a learner-owned published lecture must not notify its owner.
insert into public.lecture_likes (user_id,lecture_id)
values ('11111111-1111-4111-8111-111111111111',
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.lecture_comments (user_id,lecture_id,body)
values ('11111111-1111-4111-8111-111111111111',
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Self-engagement test comment.');

do $$
begin
 if (select count(*) from public.user_notifications) <> 0 then
   raise exception 'a non-recipient must not read another account notifications';
 end if;
 if exists (
   select 1 from public.user_notifications
   where recipient_id = '11111111-1111-4111-8111-111111111111'
 ) then
   raise exception 'self-engagement or unpublished activity created a notification';
 end if;
 if not has_table_privilege('authenticated','public.user_notifications','SELECT')
    or has_table_privilege('authenticated','public.user_notifications','INSERT')
    or has_table_privilege('authenticated','public.user_notifications','DELETE')
    or has_table_privilege('authenticated','public.user_notifications','UPDATE')
    or not has_column_privilege('authenticated','public.user_notifications','read_at','UPDATE')
    or has_column_privilege('authenticated','public.user_notifications','recipient_id','UPDATE') then
   raise exception 'notification table or column privileges are too broad or incomplete';
 end if;
end
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);

-- A different authenticated account cannot mark another recipient's notification read.
do $$
declare affected integer;
begin
 update public.user_notifications set read_at = now()
 where recipient_id = '22222222-2222-4222-8222-222222222222'
   and event_type = 'teacher_follow';
 get diagnostics affected = row_count;
 if affected <> 0 then
   raise exception 'non-recipient unexpectedly changed another account notification';
 end if;
end
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);

do $$
declare n integer;
begin
 select count(*) into n from public.user_notifications;
 if n <> 3 then raise exception 'expected follow, like and comment notifications; got %', n; end if;
 if (select count(*) from public.user_notifications where read_at is null) <> 3 then
   raise exception 'new notifications must start unread';
 end if;
end
$$;

-- Recipient may mark an owned notification read.
update public.user_notifications set read_at = now()
where recipient_id = '22222222-2222-4222-8222-222222222222'
  and event_type = 'teacher_follow';
do $$
begin
 if (select count(*) from public.user_notifications where read_at is not null) <> 1 then
   raise exception 'recipient read-state update did not persist';
 end if;
end
$$;

-- An already-read notification cannot have its timestamp changed or be marked unread.
do $$
declare affected integer;
begin
 update public.user_notifications set read_at = now() + interval '1 minute'
 where recipient_id = '22222222-2222-4222-8222-222222222222'
   and event_type = 'teacher_follow';
 get diagnostics affected = row_count;
 if affected <> 0 then
   raise exception 'already-read notification timestamp was unexpectedly mutable';
 end if;

 update public.user_notifications set read_at = null
 where recipient_id = '22222222-2222-4222-8222-222222222222'
   and event_type = 'teacher_follow';
 get diagnostics affected = row_count;
 if affected <> 0 then
   raise exception 'already-read notification was unexpectedly marked unread';
 end if;

 if (select count(*) from public.user_notifications
     where recipient_id = '22222222-2222-4222-8222-222222222222'
       and event_type = 'teacher_follow' and read_at is not null) <> 1 then
   raise exception 'read state was not preserved after rejected updates';
 end if;
end
$$;

-- Authenticated clients cannot create arbitrary notifications.
do $$
declare blocked boolean := false;
begin
 begin
  insert into public.user_notifications(recipient_id,actor_id,event_type)
  values ('22222222-2222-4222-8222-222222222222',
          '11111111-1111-4111-8111-111111111111','teacher_follow');
 exception when insufficient_privilege then blocked := true;
 end;
 if not blocked then raise exception 'client-created notification was not blocked'; end if;
end
$$;


-- A different authenticated student cannot delete another user's comment.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
delete from public.lecture_comments
where lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  and body = 'Notification test comment.';
reset role;
set local role service_role;
do $$
begin
 if not exists (
   select 1 from public.lecture_comments
   where lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
     and body = 'Notification test comment.'
     and user_id = '11111111-1111-4111-8111-111111111111'
 ) then
   raise exception 'non-owner unexpectedly deleted another student comment';
 end if;
 if not exists (
   select 1 from public.user_notifications
   where event_type = 'lecture_comment'
     and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
     and comment_id in (
       select id from public.lecture_comments
       where body = 'Notification test comment.'
     )
 ) then
   raise exception 'non-owner deletion attempt removed the comment notification';
 end if;
end
$$;

-- The comment owner may delete their own comment; its notification must disappear.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
delete from public.lecture_comments
where lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  and body = 'Notification test comment.';
reset role;
set local role service_role;
do $$
begin
 if exists (
   select 1 from public.lecture_comments
   where body = 'Notification test comment.'
 ) then
   raise exception 'comment owner could not delete their own comment';
 end if;
 if exists (
   select 1 from public.user_notifications
   where event_type = 'lecture_comment'
     and lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
 ) then
   raise exception 'deleting an owned comment did not cascade its notification';
 end if;
end
$$;

-- Deleting a lecture must also remove its remaining like notification.
delete from public.lectures
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$
begin
 if exists (
   select 1 from public.user_notifications
   where lecture_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
 ) then
   raise exception 'deleting a lecture did not cascade its notifications';
 end if;
end
$$;


-- Remove fixture lectures before deleting their creator accounts.
delete from public.lectures
where id in (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
);

-- Removing an actor account preserves the recipient's notification history
-- while anonymizing the actor reference; removing the recipient removes their inbox.
delete from auth.users
where id = '11111111-1111-4111-8111-111111111111';
do $$
begin
 if not exists (
   select 1 from public.user_notifications
   where recipient_id = '22222222-2222-4222-8222-222222222222'
     and event_type = 'teacher_follow'
     and actor_id is null
 ) then
   raise exception 'deleting an actor account did not preserve and anonymize the recipient notification';
 end if;
end
$$;

delete from auth.users
where id = '22222222-2222-4222-8222-222222222222';
do $$
begin
 if exists (
   select 1 from public.user_notifications
   where recipient_id = '22222222-2222-4222-8222-222222222222'
 ) then
   raise exception 'deleting a recipient account did not cascade its private notifications';
 end if;
end
$$;

reset role;
rollback;
select 'social notifications integration checks passed' as result;
