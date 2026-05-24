using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class ChecklistAssignmentItem
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string ChecklistAssignmentId { get; set; } = string.Empty;
    public string? ChecklistTemplateItemId { get; set; }
    public string Label { get; set; } = string.Empty;
    public string? Instructions { get; set; }
    public bool IsRequired { get; set; } = true;
    public int SortOrder { get; set; }
    public string Status { get; set; } = "pending";
    public string? RevisionNote { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public string? ApprovedByEmail { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<ChecklistAssignmentItemFile> Files { get; set; } = new List<ChecklistAssignmentItemFile>();

    [JsonIgnore]
    public ChecklistAssignment? ChecklistAssignment { get; set; }
}
