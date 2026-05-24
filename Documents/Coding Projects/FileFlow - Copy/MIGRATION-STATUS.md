# Migration Status

## Done

- Frontend auth and resource calls use the ASP.NET API by default.
- Default local env points to `http://localhost:5184`.
- Default dev script now runs Expo plus `FileFlow.Api`.
- ASP.NET API is the only supported default dev backend.
- Admin provisioning request now sends department/profile fields needed by the ASP.NET provisioning endpoint.
- Super admin dashboard item normalization and dept-head delegated access update are fixed.

## Current SQL Server Counts

- `users`: 6
- `items`: 7
- `notifications`: 10
- `activity_logs`: 7
- `share_links`: 0
- `qr_invites`: 1
- `department_assignment_requests`: 0
- `department_options`: 1

## Remaining For Final Cutover

- Source data migration is intentionally skipped because this deployment will start fresh on SQL Server.
- Spot-check relationship integrity in the SQL-backed data set:
  - employee -> department head assignment
  - one active dept head per department
  - item ownership and storage paths
  - notifications, share links, and QR invite records

## Validation Helper

- Run `sqlcmd -S localhost -E -d FileFlowDb -i "FileFlow.Api/validate-migration.sql"` to re-check counts and relationships.
