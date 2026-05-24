# FileFlow Implementation Context (Current Session)

## Main Goals

- Improve web upload/signature stamping workflow usability and confidence.
- Implement secure admin-managed user provisioning and role governance.
- Tighten suspension enforcement so suspended users cannot continue using write flows.
- Improve progress/cancel UX for long-running delete/upload operations.

## Requests Covered In This Session

- PDF stamp upload workflow improvements (last-page stamp, draggable/zoomable placement, fullscreen placement, scale controls).
- Super admin/admin can create real login accounts for `admin`, `dept_head`, `employee` with usable credentials.
- Fix backend auth mismatch (`Invalid or expired bearer token`) when using hybrid auth.
- Add top-right notification bell with attention animation and live unread count behavior.
- Make bell count update instantly after reading notifications (no page refresh required).
- Ensure suspended users are blocked from write actions and auto-logged-out shortly after suspension.
- Dept head view should show suspended accounts and receive notifications on suspension/reactivation.
- Admin Users filter UX should scale for many departments (searchable department selector).
- Add pagination controls with rows-per-page in Users table (default 10 rows).
- Add bulk unsuspend action and department option deletion support.
- Show department head information per employee in admin users list.
- Enforce one active department head per department; suspended heads can be replaced.

## Implemented Changes

### PDF Signing Backend + Upload UX

- Last-page stamping behavior implemented with validated optional stamp fields (`stampPositionX`, `stampPositionY`, `stampScale`).
- Upload placement UX includes draggable marker, zoom controls, size controls, fullscreen placement, and persisted placement/scale.
- Theme token sync fix in `src/theme/ThemeProvider.tsx` sets root CSS vars so tokenized upload styles render correctly.

### Admin-Managed Provisioning (Backend)

- Admin provisioning now targets the ASP.NET API:
  - `POST /api/admin/users/provision`
  - files: `FileFlow.Api/Controllers/AdminUsersController.cs`, `FileFlow.Api/Services/AdminUserProvisioningService.cs`, `FileFlow.Api/DTOs/Admin/ProvisionUserRequest.cs`
- Frontend provisioning now sends the ASP.NET payload fields needed for department-head and employee creation.

### Admin API + Frontend Provisioning Flow

- `src/api/adminApi.ts` now targets the ASP.NET provisioning endpoint directly.
- Updated environment docs for API routing in `.env.example`.

### Notification UX (Web)

- Added animated top-bar notification bell with unread badge in `src/components/web/WebWorkspaceShell.tsx`.
- Added smooth badge pulse/open-close animation refinement.
- Added live unread count sync channel via `src/services/NotificationEvents.ts`.
- `src/screens/web/WebNotificationsScreen.tsx` now emits unread count updates immediately when read state changes.

### Suspension Enforcement

- `src/config/dataApi.ts` blocks mutating requests (`POST/PATCH/PUT/DELETE`) for suspended users.
- `src/context/AuthContext.tsx` periodically re-checks suspension and auto-signs-out suspended accounts.
- Admin suspension flow enhancements in `src/api/adminApi.ts`:
  - notifies assigned dept head on suspension/reactivation,
  - when suspending a dept head, strips dept-head role (`orgRole -> employee`) and clears dept-head assignment fields,
  - dependent employees are reassigned to replacement active head (if available) or cleared.

### Admin Users UX + Governance

- Department filter refactored to searchable dropdown (instead of growing tile grid) in `src/screens/AdminScreen.tsx`.
- Added Users pagination controls with rows-per-page selector; default set to 10.
- Added bulk `Unsuspend selected` action.
- Department management modal now supports deleting department options (with dependency checks) via `deleteDepartmentOption` in `src/api/adminApi.ts`.
- Added `Dept head` visibility in users listing and mobile cards so admins can see employee reporting assignment.
- Department-head assignment rules:
  - only departments without active dept head appear when creating/editing a dept head,
  - save disabled if no eligible departments,
  - backend enforces one active dept head per department on create/update,
  - appointing a new dept head auto-assigns employees in that department to the new head.

### Dept Head Workspace

- Added suspended status indicators in dept head assigned users list and inspector in `src/screens/deptHead/DeptHeadUsersScreen.tsx`.

### Delete/Upload Progress UX

- Drive delete now has centered animated overlay with realtime progress in `src/screens/web/WebDriveScreen.tsx`.
- Trash bulk delete now has realtime percentage + cancel support and centered animated overlay in `src/screens/web/WebTrashScreen.tsx`.
- Folder upload has progress/cancel handling in `src/screens/web/WebDriveScreen.tsx`.
- Note: unified centered upload overlay refactor in `src/screens/web/WebDriveScreen.tsx` is partially staged and should be completed/cleaned before final release.

## Key Files Changed (Latest Session)

- `src/screens/web/WebDriveScreen.tsx`
- `src/screens/web/WebTrashScreen.tsx`
- `src/components/web/WebWorkspaceShell.tsx`
- `src/screens/web/WebNotificationsScreen.tsx`
- `src/services/NotificationEvents.ts`
- `src/screens/AdminScreen.tsx`
- `src/screens/deptHead/DeptHeadUsersScreen.tsx`
- `src/api/adminApi.ts`
- `src/config/dataApi.ts`
- `src/context/AuthContext.tsx`
- `src/types/api/DbUserRecord.ts`
- `FileFlow.Api/Controllers/UsersController.cs`
- `FileFlow.Api/Controllers/AdminUsersController.cs`
- `FileFlow.Api/Services/AdminUserProvisioningService.cs`
- `FileFlow.Api/FileFlow.Api.csproj`
- `FileFlow.Api/README.md`
- `MIGRATION-STATUS.md`
- `.env.example`

## Validation

- `npx tsc --noEmit` passed.
- `dotnet build "FileFlow.Api/FileFlow.Api.csproj" -o /tmp/fileflow-api-build` passed.

## Workspace Notes

- Working tree intentionally remains dirty with ongoing feature work.
- Local env files were used for runtime configuration and should be treated as local-only.
- Service-role credentials must remain backend-only and never be exposed in frontend/public envs.

## Follow-Up Items

- Complete and finalize the centered upload overlay/cancel UX unification in `src/screens/web/WebDriveScreen.tsx`.
- Confirm whether upload progress should always use centered modal (instead of header card) for folder uploads.
