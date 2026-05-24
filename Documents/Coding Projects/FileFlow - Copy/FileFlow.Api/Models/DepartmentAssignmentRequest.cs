using FileFlow.Api.Infrastructure;

namespace FileFlow.Api.Models;

public class DepartmentAssignmentRequest
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string RequesterUserId { get; set; } = string.Empty;
    public string RequesterEmail { get; set; } = string.Empty;
    public string RequesterName { get; set; } = string.Empty;
    public string? RequesterDepartment { get; set; }
    public string DepartmentHeadUserId { get; set; } = string.Empty;
    public string DepartmentHeadEmail { get; set; } = string.Empty;
    public string DepartmentHeadName { get; set; } = string.Empty;
    public string? Department { get; set; }
    public string SourceInviteId { get; set; } = string.Empty;
    public string SourceInviteTokenHash { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? DecidedAt { get; set; }
    public string? DecidedByUserId { get; set; }
    public string? DecidedByEmail { get; set; }
    public string? DecisionNote { get; set; }
}
