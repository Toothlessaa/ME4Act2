using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class ChecklistAssignmentItemFile
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string ChecklistAssignmentItemId { get; set; } = string.Empty;
    public string FileItemId { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string UploadedByEmail { get; set; } = string.Empty;
    public DateTimeOffset UploadedAt { get; set; } = DateTimeOffset.UtcNow;

    [JsonIgnore]
    public ChecklistAssignmentItem? ChecklistAssignmentItem { get; set; }
}
