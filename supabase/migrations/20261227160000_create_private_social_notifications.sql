-- Account-scoped in-app notifications for authenticated social events.
-- Feature branch only. Do not apply to production without explicit approval.

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('teacher_follow', 'lecture_like', 'lecture_comment')),
  lecture_id uuid references public.lectures(id) on delete set null,
  comment_id uuid references public.lecture_comments(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint user_notifications_not_self check (actor_id is null or actor_id <> recipient_id),
  constraint user_notifications_event_reference check (
    (event_type = 'teacher_follow' and lecture_id is null and comment_id is null)
    or (event_type = 'lecture_like' and lecture_id is not null and comment_id is null)
    or (event_type = 'lecture_comment' and lecture_id is not null and comment_id is not null)
  )
);

create index if not exists user_notifications_recipient_created_idx
  on public.user_notifications (recipient_id, created_at desc, id desc);
create index if not exists user_notifications_unread_idx
  on public.user_notifications (recipient_id, created_at desc)
  where read_at is null;

alter table public.user_notifications enable row level security;
revoke all on table public.user_notifications from public, anon, authenticated;
grant all on table public.user_notifications to service_role;
grant select on table public.user_notifications to authenticated;
grant update (read_at) on table public.user_notifications to authenticated;

drop policy if exists user_notifications_read_own on public.user_notifications;
create policy user_notifications_read_own
on public.user_notifications for select to authenticated
using (recipient_id = (select auth.uid()));

drop policy if exists user_notifications_mark_own_read on public.user_notifications;
create policy user_notifications_mark_own_read
on public.user_notifications for update to authenticated
using (
  recipient_id = (select auth.uid())
  and read_at is null
)
with check (
  recipient_id = (select auth.uid())
  and read_at is not null
);

create or replace function private.insert_social_notification(
  target_recipient uuid,
  source_actor uuid,
  source_event text,
  target_lecture uuid default null,
  target_comment uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $notify$
begin
  if target_recipient is null or source_actor is null or target_recipient = source_actor then
    return;
  end if;

  insert into public.user_notifications (
    recipient_id, actor_id, event_type, lecture_id, comment_id
  ) values (
    target_recipient, source_actor, source_event, target_lecture, target_comment
  );
end;
$notify$;

revoke all on function private.insert_social_notification(uuid, uuid, text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.insert_social_notification(uuid, uuid, text, uuid, uuid)
  to service_role;

create or replace function private.notify_teacher_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trigger$
begin
  perform private.insert_social_notification(
    new.teacher_id, new.follower_id, 'teacher_follow', null, null
  );
  return new;
end;
$trigger$;

create or replace function private.notify_lecture_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trigger$
declare owner_id uuid;
begin
  select lecture.created_by into owner_id
  from public.lectures as lecture
  where lecture.id = new.lecture_id
    and lecture.publication_status in ('approved', 'published');

  perform private.insert_social_notification(
    owner_id, new.user_id, 'lecture_like', new.lecture_id, null
  );
  return new;
end;
$trigger$;

create or replace function private.notify_lecture_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trigger$
declare owner_id uuid;
begin
  select lecture.created_by into owner_id
  from public.lectures as lecture
  where lecture.id = new.lecture_id
    and lecture.publication_status in ('approved', 'published');

  perform private.insert_social_notification(
    owner_id, new.user_id, 'lecture_comment', new.lecture_id, new.id
  );
  return new;
end;
$trigger$;

revoke all on function private.notify_teacher_follow() from public, anon, authenticated;
revoke all on function private.notify_lecture_like() from public, anon, authenticated;
revoke all on function private.notify_lecture_comment() from public, anon, authenticated;

drop trigger if exists social_follow_notification on public.teacher_follows;
create trigger social_follow_notification
after insert on public.teacher_follows
for each row execute function private.notify_teacher_follow();

drop trigger if exists social_like_notification on public.lecture_likes;
create trigger social_like_notification
after insert on public.lecture_likes
for each row execute function private.notify_lecture_like();

drop trigger if exists social_comment_notification on public.lecture_comments;
create trigger social_comment_notification
after insert on public.lecture_comments
for each row execute function private.notify_lecture_comment();

comment on table public.user_notifications is
  'Private account-scoped in-app notifications. Only the recipient may read or mark read; event rows are created by trusted database triggers.';
