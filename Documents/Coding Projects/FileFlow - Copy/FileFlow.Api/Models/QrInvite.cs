using FileFlow.Api.Infrastructure;

namespace FileFlow.Api.Models;

public class QrInvite
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string Token { get; set; } = string.Empty;
    public string TokenHash { get; set; } = string.Empty;
    public string SignatureHash { get; set; } = string.Empty;
    public string InviteType { get; set; } = string.Empty;
    public string CreatedBy { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
    public bool OneTime { get; set; } = true;
    public int RedeemCount { get; set; }
    public string? Role { get; set; }
    public string? DriveId { get; set; }
    public string? DriveRole { get; set; }
    public string? DepartmentHeadUserId { get; set; }
    public string? DepartmentHeadEmail { get; set; }
    public string? DepartmentHeadName { get; set; }
    public string? Department { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public DateTimeOffset? RedeemedAt { get; set; }
    public string? RedeemedBy { get; set; }
    public DateTimeOffset? LastRedeemedAt { get; set; }
}
