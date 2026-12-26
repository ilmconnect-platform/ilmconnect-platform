-- Server-backed social relationships and engagement.
-- Prepared on the feature branch only. Do not apply to production without explicit approval.

-- Profiles intentionally expose only their own full row; use a private boolean
-- helper so follow policies can verify teacher approval without exposing emails.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_approved_social_teacher(target_teacher_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $social$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles as teacher
      where teacher.id = target_teacher_id
        and teacher.role = 'teacher'
        and teacher.teacher_public_status = 'approved'
    );
$social$;

revoke all on function private.is_approved_social_teacher(uuid) from public, anon;
grant execute on function private.is_approved_social_teacher(uuid) to authenticated;

create table if not exists public.teacher_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint teacher_follows_pk primary key (follower_id, teacher_id),
  constraint teacher_follows_not_self check (follower_id <> teacher_id)
);

create index if not exists teacher_follows_teacher_created_idx
  on public.teacher_follows (teacher_id, created_at desc);

create table if not exists public.lecture_likes (
  user_id uuid not null references auth.users(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint lecture_likes_pk primary key (user_id, lecture_id)
);

create index if not exists lecture_likes_lecture_created_idx
  on public.lecture_likes (lecture_id, created_at desc);

create table if not exists public.lecture_comments (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  constraint lecture_comments_body_length check (
    char_length(btrim(body)) between 1 and 1000
  )
);

create index if not exists lecture_comments_lecture_created_idx
  on public.lecture_comments (lecture_id, created_at desc, id);

alter table public.teacher_follows enable row level security;
alter table public.lecture_likes enable row level security;
alter table public.lecture_comments enable row level security;

revoke all on table public.teacher_follows from public, anon, authenticated;
revoke all on table public.lecture_likes from public, anon, authenticated;
revoke all on table public.lecture_comments from public, anon, authenticated;

grant all on table public.teacher_follows to service_role;
grant all on table public.lecture_likes to service_role;
grant all on table public.lecture_comments to service_role;

grant select, insert, delete on table public.teacher_follows to authenticated;
grant select, insert, delete on table public.lecture_likes to authenticated;
grant select, insert, delete on table public.lecture_comments to authenticated;

drop policy if exists teacher_follows_read_authenticated on public.teacher_follows;
create policy teacher_follows_read_authenticated
on public.teacher_follows for select to authenticated
using (true);

drop policy if exists teacher_follows_insert_self_to_approved_teacher on public.teacher_follows;
create policy teacher_follows_insert_self_to_approved_teacher
on public.teacher_follows for insert to authenticated
with check (
  follower_id = (select auth.uid())
  and private.is_approved_social_teacher(teacher_id)
);

drop policy if exists teacher_follows_delete_self on public.teacher_follows;
create policy teacher_follows_delete_self
on public.teacher_follows for delete to authenticated
using (follower_id = (select auth.uid()));

drop policy if exists lecture_likes_read_published on public.lecture_likes;
create policy lecture_likes_read_published
on public.lecture_likes for select to authenticated
using (
  exists (
    select 1 from public.lectures as lecture
    where lecture.id = lecture_id
      and lecture.publication_status in ('approved', 'published')
  )
);

drop policy if exists lecture_likes_insert_self_published on public.lecture_likes;
create policy lecture_likes_insert_self_published
on public.lecture_likes for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.lectures as lecture
    where lecture.id = lecture_id
      and lecture.publication_status in ('approved', 'published')
  )
);

drop policy if exists lecture_likes_delete_self on public.lecture_likes;
create policy lecture_likes_delete_self
on public.lecture_likes for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists lecture_comments_read_published on public.lecture_comments;
create policy lecture_comments_read_published
on public.lecture_comments for select to authenticated
using (
  exists (
    select 1 from public.lectures as lecture
    where lecture.id = lecture_id
      and lecture.publication_status in ('approved', 'published')
  )
);

drop policy if exists lecture_comments_insert_self_published on public.lecture_comments;
create policy lecture_comments_insert_self_published
on public.lecture_comments for insert to authenticated
with check (
  user_id = (select auth.uid())
  and char_length(btrim(body)) between 1 and 1000
  and exists (
    select 1 from public.lectures as lecture
    where lecture.id = lecture_id
      and lecture.publication_status in ('approved', 'published')
  )
);

drop policy if exists lecture_comments_delete_self on public.lecture_comments;
create policy lecture_comments_delete_self
on public.lecture_comments for delete to authenticated
using (user_id = (select auth.uid()));

comment on table public.teacher_follows is
  'Authenticated follow relationships. Counts must be derived from these rows, never synthetic values.';
comment on table public.lecture_likes is
  'One authenticated like per user and lecture; counts must be derived from these rows.';
comment on table public.lecture_comments is
  'Authenticated comments on published lectures; users may delete only their own comments.';
