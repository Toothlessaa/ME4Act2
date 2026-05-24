# RBAC Preview Regression Checklist

Use this checklist after role/permission updates to validate file preview navigation and access boundaries.

## Scope

- Preview navigation entry points:
  - Drive and Shared screens
  - Recent activity
  - Notifications
  - Admin user inspector (owned files)
  - Department Head users inspector (owned files)
- API-level guard for `getAnyItemDetails` / `getItemDetails`

## Preflight Setup

- Start services:
  - `npm run web` (or run native target)
  - Ensure the app API env vars are configured (`EXPO_PUBLIC_API_URL`, plus `EXPO_PUBLIC_PDF_SIGNING_API_URL` if PDF preview/signing flows are included in the test pass)
- Ensure these accounts exist:
  - `super_admin`
  - `admin`
  - `dept_head`
  - `employee_a` assigned to the dept head
  - `employee_b` not assigned to that dept head
- Ensure sample files exist for each account so ownership differences are testable.

## Current Audit Snapshot

- `getAnyItemDetails` and `getItemDetails` now enforce access checks before returning item data.
- All high-risk preview entry points that resolve by ID (`Recent`, `Notifications`, admin/dept-head user inspectors) now rely on guarded item resolution.
- Unauthorized resolution should fail with `FORBIDDEN` and surface a warning toast.
- Note: some list endpoints still depend on caller/context scoping patterns. Keep this checklist focused on preview-entry enforcement and role-path navigation behavior.

## Manual Regression Checklist

### Super Admin

- [ ] Can open own files from Drive and Shared.
- [ ] Can open any user-owned file from Admin -> Users -> Owned files.
- [ ] Can open files from notification/recent entries across users.

### Admin

- [ ] Can open own files from Drive and Shared.
- [ ] Cannot see super admin accounts in Admin -> Users list.
- [ ] Clicking a user in Admin -> Users opens dedicated user detail page.
- [ ] Detail page shows: uploads, activity, owned files, own storage, and department drive sections.
- [ ] Department drive section lists each drive with member count (Drive 1, Drive 2, ...).
- [ ] Can open regular user-owned files from Admin -> Users -> Owned files.
- [ ] Can open notification/recent entries for user activity.
- [ ] Cannot perform super-admin-only management actions (sanity check in same session).

### Department Head

- [ ] Can open own files.
- [ ] Can open assigned employee-owned files from Department Head -> Users -> Owned files.
- [ ] Can open assigned employee activity entries from Recent.
- [ ] Cannot open unrelated employee files (should show warning toast / inaccessible behavior).

### Employee

- [ ] Can open own files from Drive.
- [ ] Can open files shared with them from Shared.
- [ ] Can open their own activity entries from Recent.
- [ ] Cannot open unrelated item links surfaced from stale notifications/activity (if present).

## Cross-Entry Validation

For each role above, test at least one preview open from each location:

- [ ] Drive list row/cell click
- [ ] Shared drive item click
- [ ] Recent activity row
- [ ] Notification row

## Expected Failure Behavior

- [ ] Unauthorized preview attempts do not navigate to a readable preview.
- [ ] User sees warning toast (for example: linked file unavailable / unable to open).
- [ ] No app crash; user remains on the current screen.

## Pass Criteria

- All allowed paths open preview successfully.
- All denied paths are blocked consistently.
- No role can bypass access by opening item IDs through recent/notification/admin/dept-head inspector routes.
