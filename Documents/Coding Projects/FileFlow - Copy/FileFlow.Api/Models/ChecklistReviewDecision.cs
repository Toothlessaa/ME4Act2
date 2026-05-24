using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class ChecklistReviewDecision
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string ChecklistAssignmentId { get; set; } = string.Empty;
    public string? ChecklistAssignmentItemId { get; set; }
    public string Stage { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string ActorUserId { get; set; } = string.Empty;
    public string ActorEmail { get; set; } = string.Empty;
    public string? Note { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    [JsonIgnore]
    public ChecklistAssignment? ChecklistAssignment { get; set; }
}
