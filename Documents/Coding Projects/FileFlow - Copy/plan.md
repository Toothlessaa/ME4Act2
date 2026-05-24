# FileFlow Migration Plan

## Target Stack

- Frontend: keep current Expo/React Native app in `src/`
- Backend: `ASP.NET Core Web API` in C#
- ORM: `Entity Framework Core`
- Database: `SQL Server Express` or `SQL Server Developer`
- Auth: `ASP.NET Core Identity` + JWT
- File storage: local server storage first, optional Azure Blob later
- IDE: `Visual Studio Community`

## Goal

- Remove Supabase from auth, CRUD, storage, and realtime
- Replace it with a C# API and SQL Server
- Keep the UI working with minimal frontend rewrite

## Phase 1: Setup and Architecture

- Create a new C# solution for the backend using Visual Studio Community
- Add folders or projects for `Controllers`, `Services`, `Data`, `Models`, and `DTOs`
- Configure SQL Server connection
- Add Entity Framework Core, Identity, JWT auth, Swagger, and CORS
- Use `FileFlow.Api` as the default backend for local and production app flows

## Phase 2: Database Design

- Convert the current schema in `supabase-schema.sql` into SQL Server tables
- Create SQL Server equivalents for:
  - `users`
  - `items`
  - `activity_logs`
  - `share_links`
  - `notifications`
  - `qr_invites`
  - `department_assignment_requests`
  - `department_options`
  - `password_reset_tokens`
- Normalize `jsonb` columns where possible; keep some as JSON text only if needed
- Define foreign keys, indexes, and constraints
- Use EF Core migrations instead of Supabase SQL scripts

## Phase 3: Authentication and Users

- Replace Supabase auth used in `src/context/AuthContext.tsx`
- Build C# endpoints for:
  - sign in
  - sign up
  - sign out
  - refresh token
  - forgot password
  - reset password
  - profile update
- Use ASP.NET Identity tables plus your app `users` profile table
- Rebuild admin-managed account creation now handled by `src/api/adminApi.ts` and `FileFlow.Api/Services/AdminUserProvisioningService.cs`
- Preserve role rules for `super_admin`, `admin`, `dept_head`, `employee`, and `bac_secretariat`

## Phase 4: Core CRUD API

- Replace the direct Supabase/PostgREST usage in `src/config/dataApi.ts`
- Create REST endpoints in C# for all current resources
- Mirror current client needs so frontend changes stay small
- Move filtering, sorting, pagination, and permission checks into backend services

## Phase 5: File and Preview Storage

- Replace Supabase Storage usage in `src/api/filesApi.ts`
- Build upload and download endpoints in C#
- Store files locally first, using database metadata for paths and ownership
- Generate preview URLs from your backend instead of `getPublicUrl()`
- Keep room for future Azure Blob migration if needed

## Phase 6: Notifications and Live Updates

- First version: use polling for notifications and suspension state
- Later version: add SignalR if live updates are required
- Replace `postgres_changes` subscriptions currently used in `src/context/AuthContext.tsx` and `src/screens/AdminScreen.tsx`

## Phase 7: PDF and Signature Backend

- Rebuild the existing PDF and signature endpoints in ASP.NET Core and retire the legacy Node implementation after validation
- Port PDF stamping and signature upload logic to C#
- Keep the endpoint contract similar so frontend changes are smaller
- Decide whether to use a .NET PDF library immediately or keep the old backend temporarily during transition

## Phase 8: Frontend Refactor

- Replace the remaining Supabase-era frontend integration points in `src/config/dataApi.ts`, `src/context/AuthContext.tsx`, `src/api/adminApi.ts`, and `src/api/filesApi.ts`
- Point the app to the new C# API
- Keep screens and components mostly unchanged where possible

## Phase 9: Data Migration

- Export existing Supabase data
- Import it into SQL Server
- Preserve ids and relationship fields carefully
- Verify:
  - user roles
  - department assignments
  - notifications
  - file ownership
  - suspension rules
  - share links and invite flows

## Phase 10: Testing and Cutover

- Test login, user creation, file upload, preview, delete, notification read and unread behavior, suspension, admin flows, and PDF stamping
- Run parity validation against `FileFlow.Api`
- Remove Supabase env/config and any leftover legacy backend usage after the C# backend is fully verified

## Recommended Build Order

1. C# backend skeleton
2. SQL Server schema and EF Core migrations
3. Auth and users
4. Items and files CRUD
5. Notifications and admin flows
6. Storage uploads and previews
7. PDF and signature endpoints
8. Frontend swap from Supabase to C# API
9. Data migration
10. Final testing

## Biggest Risks

- Auth migration from Supabase to ASP.NET Identity
- Replacing direct frontend-to-Supabase CRUD
- Replacing storage URLs and preview persistence
- Rebuilding realtime behavior
- Porting PDF and signature logic if exact behavior must match

## Good School-Friendly Deliverable

- `FileFlow.Api` in C#
- `FileFlow.Database` via EF Core migrations
- Existing React frontend connected to the C# API
- SQL Server as the database
- Visual Studio Community for backend development

## Practical Scope Recommendation

- Do backend-only migration first
- Keep realtime as polling initially
- Keep storage local initially
- Add SignalR or Azure only if your instructor asks for it

## Default Implementation Decision

- Migrate auth and data first
- Migrate the PDF and signing backend second
- Keep the frontend as-is unless your instructor explicitly requires a frontend rewrite
