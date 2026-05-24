using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class Notification
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string RecipientEmail { get; set; } = string.Empty;
    public string? ActorEmail { get; set; }
    public string Type { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public bool Read { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public string? ItemId { get; set; }
    public string? ItemName { get; set; }
    public string? DriveId { get; set; }
    public string? MetadataJson { get; set; }

    [JsonIgnore]
    public Item? Item { get; set; }
}
