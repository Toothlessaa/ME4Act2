using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class PasswordResetToken
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string UserId { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string TokenHash { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }

    [JsonIgnore]
    public ApplicationUser? User { get; set; }
}
