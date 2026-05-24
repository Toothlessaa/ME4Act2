using FileFlow.Api.Models;

namespace FileFlow.Api.DTOs.Auth;

public class UserResponse
{
    public string Id { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Name { get; set; }
    public string? Department { get; set; }
    public string? PhotoUrl { get; set; }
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
    public DateTimeOffset CreatedAt { get; set; }

    public static UserResponse FromUser(ApplicationUser user) => new()
    {
        Id = user.Id,
        Email = user.Email ?? string.Empty,
        Name = user.Name,
        Department = user.Department,
        PhotoUrl = user.PhotoUrl,
        Role = user.Role,
        OrgRole = user.OrgRole,
        DepartmentHeadUserId = user.DepartmentHeadUserId,
        DepartmentHeadEmail = user.DepartmentHeadEmail,
        DepartmentHeadName = user.DepartmentHeadName,
        DepartmentHeadAssignedAt = user.DepartmentHeadAssignedAt,
        DeptHeadAccessMode = user.DeptHeadAccessMode,
        DeptHeadCanRename = user.DeptHeadCanRename,
        DeptHeadCanDelete = user.DeptHeadCanDelete,
        SuspendedAt = user.SuspendedAt,
        CreatedAt = user.CreatedAt
    };
}
