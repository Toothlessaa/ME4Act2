SET NOCOUNT ON;

SELECT 'users' AS [table_name], COUNT(*) AS [row_count] FROM [users]
UNION ALL SELECT 'items', COUNT(*) FROM [items]
UNION ALL SELECT 'notifications', COUNT(*) FROM [notifications]
UNION ALL SELECT 'activity_logs', COUNT(*) FROM [activity_logs]
UNION ALL SELECT 'share_links', COUNT(*) FROM [share_links]
UNION ALL SELECT 'qr_invites', COUNT(*) FROM [qr_invites]
UNION ALL SELECT 'department_assignment_requests', COUNT(*) FROM [department_assignment_requests]
UNION ALL SELECT 'department_options', COUNT(*) FROM [department_options];

SELECT
  u.Id,
  u.Email,
  u.Name,
  u.Role,
  u.OrgRole,
  u.Department,
  u.DepartmentHeadUserId,
  u.DepartmentHeadEmail,
  u.DeptHeadAccessMode,
  u.SuspendedAt,
  u.CreatedAt
FROM [users] u
ORDER BY u.CreatedAt DESC;

SELECT
  u.Id,
  u.Email,
  u.Department,
  u.DepartmentHeadUserId,
  head.Email AS DepartmentHeadResolvedEmail
FROM [users] u
LEFT JOIN [users] head ON head.Id = u.DepartmentHeadUserId
WHERE u.OrgRole = 'employee'
ORDER BY u.Department, u.Email;

SELECT
  Department,
  COUNT(*) AS ActiveDeptHeadCount
FROM [users]
WHERE OrgRole = 'dept_head' AND SuspendedAt IS NULL
GROUP BY Department
HAVING COUNT(*) > 1;

SELECT TOP 50
  Id,
  Name,
  Owner,
  Type,
  Department,
  DeletedAt,
  StoragePath,
  PreviewUri,
  UploadedAt
FROM [items]
ORDER BY UploadedAt DESC;
