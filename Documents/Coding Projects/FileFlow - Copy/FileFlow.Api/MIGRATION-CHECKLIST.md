# FileFlow Cutover Checklist

## Phase 8 - Frontend Swap

- Point resource calls at the ASP.NET API base URL instead of Supabase REST.
- Replace Supabase session handling in `src/context/AuthContext.tsx` with JWT storage and `/api/auth/*` calls.
- Keep resource paths stable where possible by targeting the backend routes that also expose `/users`, `/items`, `/notifications`, `/activityLogs`, and `/departmentOptions`.
- Move share/invite flows to `/shareLinks`, `/qrInvites`, and `/departmentAssignmentRequests` on the ASP.NET API.
- Move upload flows to `POST /api/files/upload` and store returned `storagePath` / `url` on item records.

## Phase 9 - Data Migration

- Export current Supabase tables to JSON or CSV.
- Import users first, preserving `id`, `email`, role fields, department-head assignments, and `createdAt`.
- Import `department_options`, then `items`, `notifications`, `activity_logs`, `share_links`, `qr_invites`, and `department_assignment_requests`.
- Validate row counts and spot-check relationships after each import batch.

## Phase 10 - Testing and Cutover

- Test sign-up, sign-in, auth refresh, forgot password, reset password, and profile update.
- Test admin account provisioning for `admin`, `dept_head`, `employee`, and `bac_secretariat`.
- Test user suspension, notifications read/unread flows, department option CRUD, and item trash/permanent delete flows.
- Test QR invite create/revoke/delete/redeem and secure share-link create/revoke/resolve flows.
- Test file upload/download and preview access from `/storage/uploads/{fileName}`.
- Test PDF signature registration/status and PDF stamping flows on the ASP.NET API.
- Run the Node and ASP.NET backends side by side only while validating parity, fixing regressions, or completing any still-deferred features.
- Remove Supabase config only after frontend auth and resource calls are fully switched.
