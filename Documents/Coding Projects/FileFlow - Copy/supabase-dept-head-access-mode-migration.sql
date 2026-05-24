-- FileFlow delegated department access support
-- Run this in the Supabase SQL editor.
-- Simpler copy is also available at:
-- supabase-migrations/20260317-add-dept-head-access-mode.sql

alter table public.users
add column if not exists "deptHeadAccessMode" text;

update public.users
set "deptHeadAccessMode" = 'view_only'
where coalesce(trim("deptHeadAccessMode"), '') = ''
  and coalesce(trim(role), '') = 'user'
  and coalesce(trim("orgRole"), 'employee') = 'employee';

alter table public.users
drop constraint if exists users_dept_head_access_mode_check;

alter table public.users
add constraint users_dept_head_access_mode_check
check (
  "deptHeadAccessMode" is null
  or "deptHeadAccessMode" in ('view_only', 'uploader')
);

select id, email, role, "orgRole", "deptHeadAccessMode"
from public.users
order by "createdAt" desc nulls last
limit 20;
