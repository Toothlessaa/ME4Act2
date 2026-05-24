using FileFlow.Api.Infrastructure;

namespace FileFlow.Api.Models;

public class ChecklistAssignment
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string ChecklistTemplateId { get; set; } = string.Empty;
    public string TemplateName { get; set; } = string.Empty;
    public int TemplateVersion { get; set; } = 1;
    public string WorkflowType { get; set; } = "normal";
    public string Status { get; set; } = "draft";
    public string EmployeeUserId { get; set; } = string.Empty;
    public string EmployeeEmail { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? Department { get; set; }
    public string? DepartmentHeadUserId { get; set; }
    public string? DepartmentHeadEmail { get; set; }
    public string? DepartmentHeadName { get; set; }
    public string AssignedByEmail { get; set; } = string.Empty;
    public DateTimeOffset AssignedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? SubmittedAt { get; set; }
    public DateTimeOffset? LastReturnedAt { get; set; }
    public DateTimeOffset? DeptHeadApprovedAt { get; set; }
    public string? DeptHeadApprovedByEmail { get; set; }
    public DateTimeOffset? BacApprovedAt { get; set; }
    public string? BacApprovedByEmail { get; set; }
    public DateTimeOffset? ArchivedAt { get; set; }
    public string? ArchivedByEmail { get; set; }
    public string? ArchivedItemId { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<ChecklistAssignmentItem> Items { get; set; } = new List<ChecklistAssignmentItem>();
    public ICollection<ChecklistReviewDecision> ReviewDecisions { get; set; } = new List<ChecklistReviewDecision>();
}
