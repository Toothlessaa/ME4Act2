-- FileFlow Supabase schema
-- Uses snake_case table names and camelCase column names to stay app-compatible.

create extension if not exists pgcrypto;

create table if not exists public.users (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  email text not null unique,
  name text,
  department text,
  "photoUrl" text,
  password text,
  "passwordHash" text,
  role text,
  "orgRole" text,
  "departmentHeadUserId" text,
  "departmentHeadEmail" text,
  "departmentHeadName" text,
  "departmentHeadAssignedAt" text,
  "deptHeadAccessMode" text,
  "suspendedAt" text,
  "createdAt" text
);

create table if not exists public.items (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  "parentId" text,
  name text not null,
  description text,
  type text not null,
  owner text not null,
  department text,
  "createdAt" text,
  "modifiedAt" text,
  "sharedWith" jsonb not null default '[]'::jsonb,
  starred boolean,
  "deletedAt" text,
  "mimeType" text,
  size double precision,
  extension text,
  "previewUri" text,
  "uploadCategory" text not null default 'normal',
  "storagePath" text,
  "archiveRoot" text,
  "documentYear" integer,
  "procurementType" text,
  "projectName" text,
  "documentType" text,
  "bacResolutionNumber" text,
  "supplierContractor" text,
  "documentDate" date,
  "uploadedBy" text,
  "uploadedAt" timestamptz not null default now(),
  constraint items_upload_category_check check ("uploadCategory" in ('normal', 'bac'))
);

create table if not exists public.activity_logs (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  "itemId" text not null,
  "itemName" text not null,
  action text not null,
  actor text not null,
  "timestamp" text not null,
  details text
);

create table if not exists public.share_links (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  "itemId" text not null,
  "itemName" text not null,
  "itemType" text not null,
  "targetType" text not null,
  "driveId" text,
  "createdBy" text not null,
  token text not null,
  "tokenHash" text not null,
  "passwordHash" text,
  "allowDownload" boolean not null default true,
  "requireSignIn" boolean not null default false,
  "maxViews" integer,
  "viewCount" integer not null default 0,
  "createdAt" text not null,
  "expiresAt" text,
  "lastAccessedAt" text,
  "revokedAt" text
);

create table if not exists public.notifications (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  "recipientEmail" text not null,
  "actorEmail" text,
  type text not null,
  title text not null,
  message text not null,
  read boolean not null default false,
  "createdAt" text not null,
  "itemId" text,
  "itemName" text,
  "driveId" text,
  metadata jsonb
);

create table if not exists public.qr_invites (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  token text not null,
  "tokenHash" text not null,
  "signatureHash" text not null,
  "inviteType" text not null,
  "createdBy" text not null,
  "createdAt" text not null,
  "expiresAt" text not null,
  "oneTime" boolean not null default true,
  "redeemCount" integer not null default 0,
  role text,
  "driveId" text,
  "driveRole" text,
  "departmentHeadUserId" text,
  "departmentHeadEmail" text,
  "departmentHeadName" text,
  department text,
  note text,
  "revokedAt" text,
  "redeemedAt" text,
  "redeemedBy" text,
  "lastRedeemedAt" text
);

create table if not exists public.department_assignment_requests (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  "requesterUserId" text not null,
  "requesterEmail" text not null,
  "requesterName" text not null,
  "requesterDepartment" text,
  "departmentHeadUserId" text not null,
  "departmentHeadEmail" text not null,
  "departmentHeadName" text not null,
  department text,
  "sourceInviteId" text not null,
  "sourceInviteTokenHash" text not null,
  status text not null,
  "createdAt" text not null,
  "updatedAt" text not null,
  "decidedAt" text,
  "decidedByUserId" text,
  "decidedByEmail" text,
  "decisionNote" text
);

create table if not exists public.department_options (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  name text not null,
  "createdAt" text,
  "createdBy" text
);

create table if not exists public.password_reset_tokens (
  id text primary key default ('ff-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  "userId" text not null,
  email text not null,
  "tokenHash" text not null,
  "createdAt" text not null,
  "expiresAt" text not null,
  "usedAt" text
);

create index if not exists idx_users_email on public.users (email);
create index if not exists idx_items_owner on public.items (owner);
create index if not exists idx_items_upload_category on public.items ("uploadCategory");
create index if not exists idx_items_document_year on public.items ("documentYear");
create index if not exists idx_items_procurement_type on public.items ("procurementType");
create index if not exists idx_items_project_name on public.items ("projectName");
create index if not exists idx_items_document_type on public.items ("documentType");
create index if not exists idx_items_bac_resolution_number on public.items ("bacResolutionNumber");
create index if not exists idx_items_supplier_contractor on public.items ("supplierContractor");
create index if not exists idx_items_document_date on public.items ("documentDate");
create index if not exists idx_activity_logs_actor on public.activity_logs (actor);
create index if not exists idx_activity_logs_timestamp on public.activity_logs ("timestamp");
create unique index if not exists idx_share_links_token_hash on public.share_links ("tokenHash");
create index if not exists idx_notifications_recipient on public.notifications ("recipientEmail");
create index if not exists idx_notifications_read on public.notifications (read);
create index if not exists idx_qr_invites_token_hash on public.qr_invites ("tokenHash");
create index if not exists idx_department_requests_head_email on public.department_assignment_requests ("departmentHeadEmail");
create index if not exists idx_password_tokens_email on public.password_reset_tokens (email);

insert into storage.buckets (id, name, public)
values ('fileflow-previews', 'fileflow-previews', true)
on conflict (id) do nothing;

do $$
declare
  table_name text;
  tables text[] := array[
    'users',
    'items',
    'activity_logs',
    'share_links',
    'notifications',
    'qr_invites',
    'department_assignment_requests',
    'department_options',
    'password_reset_tokens'
  ];
begin
  foreach table_name in array tables loop
    begin
      execute format('alter table public.%I enable row level security', table_name);
      execute format('drop policy if exists "fileflow_dev_full_access" on public.%I', table_name);
      execute format('drop policy if exists "fileflow_authenticated_select" on public.%I', table_name);
      execute format('drop policy if exists "fileflow_authenticated_insert" on public.%I', table_name);
      execute format('drop policy if exists "fileflow_authenticated_update" on public.%I', table_name);
      execute format('drop policy if exists "fileflow_authenticated_delete" on public.%I', table_name);
      execute format(
        'create policy "fileflow_authenticated_select" on public.%I for select to authenticated using (true)',
        table_name
      );
      execute format(
        'create policy "fileflow_authenticated_insert" on public.%I for insert to authenticated with check (true)',
        table_name
      );
      execute format(
        'create policy "fileflow_authenticated_update" on public.%I for update to authenticated using (true) with check (true)',
        table_name
      );
      execute format(
        'create policy "fileflow_authenticated_delete" on public.%I for delete to authenticated using (true)',
        table_name
      );
    exception
      when insufficient_privilege then
        raise notice 'Skipping RLS/policy setup for public.% due to ownership/privilege limits.', table_name;
    end;
  end loop;
end
$$;

do $$
begin
  begin
    drop policy if exists "fileflow_previews_select" on storage.objects;
    drop policy if exists "fileflow_previews_insert" on storage.objects;
    drop policy if exists "fileflow_previews_update" on storage.objects;
    drop policy if exists "fileflow_previews_delete" on storage.objects;

    create policy "fileflow_previews_select"
    on storage.objects
    for select
    to authenticated
    using (bucket_id = 'fileflow-previews');

    create policy "fileflow_previews_insert"
    on storage.objects
    for insert
    to authenticated
    with check (bucket_id = 'fileflow-previews');

    create policy "fileflow_previews_update"
    on storage.objects
    for update
    to authenticated
    using (bucket_id = 'fileflow-previews')
    with check (bucket_id = 'fileflow-previews');

    create policy "fileflow_previews_delete"
    on storage.objects
    for delete
    to authenticated
    using (bucket_id = 'fileflow-previews');
  exception
    when insufficient_privilege then
      raise notice 'Skipping storage.objects policies due to ownership/privilege limits. Configure Storage policies in Dashboard if needed.';
  end;
end
$$;
