-- FileFlow role update for BAC Secretariat access
-- Run this in the Supabase SQL Editor.

-- 1) Optional sanity check: view current org roles
select distinct "orgRole"
from public.users
order by 1;

-- 2) Assign the new BAC Secretariat role to selected users
-- Replace the emails below with the actual accounts you want to promote.
update public.users
set "orgRole" = 'bac_secretariat'
where lower(email) in (
  'replace-this-user-1@example.com',
  'replace-this-user-2@example.com'
);

-- 3) Optional verification
select id, email, role, "orgRole", department
from public.users
where "orgRole" = 'bac_secretariat'
order by email;
