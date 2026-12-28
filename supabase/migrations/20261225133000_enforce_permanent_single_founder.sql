-- Enforce a single permanent Founder identity.
-- The existing Founder row is preserved; trusted server operations cannot
-- create a second Founder, demote/delete the current Founder, or replace it.
create unique index if not exists profiles_single_founder_uidx
on public.profiles ((role))
where role = 'founder';

create or replace function public.enforce_single_founder_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.role = 'founder' and exists (
      select 1 from public.profiles where role = 'founder'
    ) then
      raise exception 'The platform already has its permanent Founder'
        using errcode = '42501';
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if old.role = 'founder' and new.role is distinct from 'founder' then
      raise exception 'The permanent Founder role cannot be removed or transferred'
        using errcode = '42501';
    end if;
    if old.role is distinct from 'founder' and new.role = 'founder' then
      raise exception 'A second Founder cannot be appointed'
        using errcode = '42501';
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.role = 'founder' then
      raise exception 'The permanent Founder account cannot be deleted'
        using errcode = '42501';
    end if;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists profiles_enforce_single_founder on public.profiles;
create trigger profiles_enforce_single_founder
before insert or update of role or delete on public.profiles
for each row execute function public.enforce_single_founder_identity();
