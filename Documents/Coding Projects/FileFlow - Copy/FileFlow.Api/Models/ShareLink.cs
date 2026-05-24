using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class ShareLink
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string ItemId { get; set; } = string.Empty;
    public string ItemName { get; set; } = string.Empty;
    public string ItemType { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public string? DriveId { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public string Token { get; set; } = string.Empty;
    public string TokenHash { get; set; } = string.Empty;
    public string? PasswordHash { get; set; }
    public bool AllowDownload { get; set; } = true;
    public bool RequireSignIn { get; set; }
    public int? MaxViews { get; set; }
    public int ViewCount { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ExpiresAt { get; set; }
    public DateTimeOffset? LastAccessedAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }

    [JsonIgnore]
    public Item? Item { get; set; }
}
