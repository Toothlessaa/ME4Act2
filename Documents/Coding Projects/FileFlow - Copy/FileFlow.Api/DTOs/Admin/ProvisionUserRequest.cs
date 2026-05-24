namespace FileFlow.Api.DTOs.Admin;

public class ProvisionUserRequest
{
    public string Email { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string TargetRole { get; set; } = Models.FileFlowRoles.Employee;
    public string? Department { get; set; }
    public string? PhotoUrl { get; set; }
    public string? DepartmentHeadUserId { get; set; }
    public string? DepartmentHeadEmail { get; set; }
    public string? DepartmentHeadName { get; set; }
    public DateTimeOffset? DepartmentHeadAssignedAt { get; set; }
    public string? DeptHeadAccessMode { get; set; }
    public bool? DeptHeadCanRename { get; set; }
    public bool? DeptHeadCanDelete { get; set; }
}
