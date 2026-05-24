# FileFlow.Api

First-pass ASP.NET Core migration scaffold for the `plan.md` backend target.

## Included

- ASP.NET Core Web API project targeting `.NET 8`
- Solution file for Visual Studio Community: `FileFlow.Backend.sln`
- SQL Server connection configured for local `FileFlowDb`
- Entity Framework Core + SQL Server provider
- ASP.NET Core Identity + JWT bearer auth
- Swagger with JWT bearer support and permissive localhost CORS setup for Expo/web development
- Initial entity model set for the current Supabase tables in `supabase-schema.sql`
- Starter auth endpoints:
  - `POST /api/auth/sign-up`
  - `POST /api/auth/sign-in`
  - `POST /api/auth/sign-out`
  - `POST /api/auth/refresh-token`
  - `POST /api/auth/forgot-password`
  - `POST /api/auth/reset-password`
  - `GET /api/auth/me`
  - `PATCH /api/auth/profile`
  - `GET /api/health`
- Admin provisioning endpoint:
  - `POST /api/admin/users/provision`
- Resource-style migration endpoints:
  - `GET/POST /api/users` and `GET/PATCH/DELETE /api/users/{id}`
  - `GET/POST /api/notifications` and `PATCH /api/notifications/{id}`
  - `GET/POST /api/activityLogs`
  - `GET/POST/PATCH /api/checklistTemplates`, `POST /api/checklistTemplates/{id}/assignments`
  - `GET /api/checklistAssignments`, `GET /api/checklistAssignments/{id}`
  - `POST /api/checklistAssignments/{id}/submit`
  - `POST /api/checklistAssignments/{id}/items/{itemId}/files`
  - `POST /api/checklistAssignments/{id}/request-revision`
  - `POST /api/checklistAssignments/{id}/dept-head-approve`
  - `POST /api/checklistAssignments/{id}/bac-approve`
  - `POST /api/checklistAssignments/{id}/archive`
  - `GET/POST /api/departmentOptions` and `DELETE /api/departmentOptions/{id}`
  - `GET/POST /api/shareLinks` and `PATCH/DELETE /api/shareLinks/{id}`
  - `GET/POST /api/qrInvites` and `PATCH/DELETE /api/qrInvites/{id}`
  - `GET/POST /api/departmentAssignmentRequests` and `PATCH /api/departmentAssignmentRequests/{id}`
- Starter items CRUD endpoints:
  - `GET /api/items` or `GET /items`
  - `GET /api/items/{id}`
  - `POST /api/items`
  - `PATCH /api/items/{id}`
  - `DELETE /api/items/{id}`
- Local file storage endpoints:
  - `POST /api/files/upload`
  - `GET /api/files/download/{fileName}`
  - static files served from `/storage/uploads/{fileName}`
- PDF/signature endpoints:
  - `GET /api/signatures/me`
  - `POST /api/signatures/register`
  - `POST /api/pdfs/process`
  - `GET /api/pdfs/stored/{fileName}`
  - static files served from `/storage/signatures/{fileName}` and `/storage/signed-pdfs/{fileName}`

## Configure

Update `FileFlow.Api/appsettings.json` as needed:

- `ConnectionStrings:DefaultConnection`
- `Jwt:Key`
- `Cors:AllowedOrigins`

## Database Setup

1. Install SQL Server Express or SQL Server Developer, plus SQL Server Management Studio.
2. Open SQL Server Management Studio and note the server name you can log into.
3. Pick one connection string format for `FileFlow.Api/appsettings.json`:

```json
"ConnectionStrings": {
  "DefaultConnection": "Server=localhost\\SQLEXPRESS;Database=FileFlowDb;Trusted_Connection=True;TrustServerCertificate=True;"
}
```

or, if you use LocalDB:

```json
"ConnectionStrings": {
  "DefaultConnection": "Server=(localdb)\\MSSQLLocalDB;Database=FileFlowDb;Trusted_Connection=True;TrustServerCertificate=True;"
}
```

4. Restore the local EF tool from the repo root:

```bash
dotnet tool restore
```

5. Apply the schema from the repo root:

```bash
dotnet dotnet-ef database update --project FileFlow.Api --startup-project FileFlow.Api
```

6. Start the API:

```bash
dotnet run --project FileFlow.Api
```

7. Open Swagger at the URL shown in the terminal, usually `https://localhost:7248/swagger`.

## Architecture

- `Controllers/` holds HTTP endpoints
- `Services/` holds reusable application services
- `Data/` holds the EF Core `DbContext` and design-time factory
- `Models/` holds Identity and domain entities
- `DTOs/` holds request and response contracts
- `Infrastructure/` holds small shared backend utilities

## Next Commands

Once the .NET SDK is installed on your machine, run these from the repo root:

```bash
dotnet restore "FileFlow.Backend.sln"
dotnet tool restore
dotnet dotnet-ef database update --project FileFlow.Api --startup-project FileFlow.Api
dotnet run --project FileFlow.Api
```

For day-to-day app development from the repo root, the default combined dev command now uses the ASP.NET API instead of the legacy Node backend:

```bash
npm run dev
```

If you need to create the migration again on a fresh clone:

```bash
dotnet dotnet-ef migrations add InitialCreate --project FileFlow.Api --startup-project FileFlow.Api
```

## Migration Notes

- Default dev cutover now targets `FileFlow.Api`.
- Phase 2 now has applied EF Core migrations in `FileFlow.Api/Migrations/`, including the follow-up removal of the `items.owner -> users.Id` foreign key.
- Phase 3 now includes first-user bootstrap to `super_admin`, employee-only public sign-up after bootstrap, and admin-managed user provisioning in `POST /api/admin/users/provision`.
- Phase 4 groundwork now includes resource controllers for `users`, `notifications`, `activityLogs`, `departmentOptions`, and compatibility routes for `items`.
- Phase 5 groundwork now includes local file upload/download support and static file serving from `/storage/uploads`.
- Phase 6 groundwork now includes notification CRUD endpoints for polling-based unread/read flows.
- Phase 7 now includes ASP.NET signature registration/status endpoints and PDF stamping on the last page.
- The resource controllers also expose non-`/api` aliases like `/users` and `/items` to reduce frontend rewrite pressure during transition.
- The old Supabase `jsonb` fields are currently modeled as `nvarchar(max)` JSON text.
- Identity role tables are stored separately as `auth_*` tables.
- The `users` table is backed by ASP.NET Identity's user entity so existing frontend user fields remain available, but EF migrations will also add the extra Identity columns the framework needs.
- Frontend auth swap and storage adoption are now largely in place; remaining work is mostly data migration, deferred feature parity items, mobile/LAN setup, and any UI regressions discovered during testing.
