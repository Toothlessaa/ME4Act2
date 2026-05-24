using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class ActivityLog
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string ItemId { get; set; } = string.Empty;
    public string ItemName { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string Actor { get; set; } = string.Empty;
    public DateTimeOffset Timestamp { get; set; } = DateTimeOffset.UtcNow;
    public string? Details { get; set; }

    [JsonIgnore]
    public Item? Item { get; set; }
}
