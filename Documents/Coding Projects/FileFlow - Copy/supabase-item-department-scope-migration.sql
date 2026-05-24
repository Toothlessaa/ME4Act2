-- FileFlow item department visibility support
-- Run this in the Supabase SQL editor.

alter table public.items
add column if not exists department text;

update public.items as items
set department = users.department
from public.users as users
where lower(users.email) = lower(items.owner)
  and coalesce(trim(items.department), '') = ''
  and coalesce(trim(users.department), '') <> '';

create index if not exists idx_items_department on public.items (department);
FEF
select id, name, owner, department
from public.items
order by "createdAt" desc nulls last
limit 20;
