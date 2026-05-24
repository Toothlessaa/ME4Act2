namespace FileFlow.Api.DTOs.Users;

public class UpsertUserRequest
{
    public string? Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string? Name { get; set; }
    public string? Department { get; set; }
    public string? PhotoUrl { get; set; }
    public string? Password { get; set; }
    public string? Role { get; set; }
    public string? OrgRole { get; set; }
    public string? DepartmentHeadUserId { get; set; }
    public string? DepartmentHeadEmail { get; set; }
    public string? DepartmentHeadName { get; set; }
    public DateTimeOffset? DepartmentHeadAssignedAt { get; set; }
    public string? DeptHeadAccessMode { get; set; }
    public bool? DeptHeadCanRename { get; set; }
    public bool? DeptHeadCanDelete { get; set; }
    public DateTimeOffset? SuspendedAt { get; set; }
    public DateTimeOffset? CreatedAt { get; set; }
}
