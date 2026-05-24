alter table public.items add column if not exists "uploadCategory" text;
alter table public.items add column if not exists "storagePath" text;
alter table public.items add column if not exists "archiveRoot" text;
alter table public.items add column if not exists "documentYear" integer;
alter table public.items add column if not exists "procurementType" text;
alter table public.items add column if not exists "projectName" text;
alter table public.items add column if not exists "documentType" text;
alter table public.items add column if not exists "bacResolutionNumber" text;
alter table public.items add column if not exists "supplierContractor" text;
alter table public.items add column if not exists "documentDate" date;
alter table public.items add column if not exists "uploadedBy" text;
alter table public.items add column if not exists "uploadedAt" timestamptz;

update public.items
set "uploadCategory" = coalesce("uploadCategory", 'normal'),
    "uploadedAt" = coalesce("uploadedAt", now())
where "uploadCategory" is null
   or "uploadedAt" is null;

alter table public.items alter column "uploadCategory" set default 'normal';
alter table public.items alter column "uploadCategory" set not null;
alter table public.items alter column "uploadedAt" set default now();
alter table public.items alter column "uploadedAt" set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'items_upload_category_check'
  ) then
    alter table public.items
    add constraint items_upload_category_check
    check ("uploadCategory" in ('normal', 'bac'));
  end if;

end $$;

create index if not exists idx_items_upload_category on public.items ("uploadCategory");
create index if not exists idx_items_document_year on public.items ("documentYear");
create index if not exists idx_items_procurement_type on public.items ("procurementType");
create index if not exists idx_items_project_name on public.items ("projectName");
create index if not exists idx_items_document_type on public.items ("documentType");
create index if not exists idx_items_bac_resolution_number on public.items ("bacResolutionNumber");
create index if not exists idx_items_supplier_contractor on public.items ("supplierContractor");
create index if not exists idx_items_document_date on public.items ("documentDate");
