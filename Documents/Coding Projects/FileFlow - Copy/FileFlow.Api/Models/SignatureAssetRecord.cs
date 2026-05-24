namespace FileFlow.Api.Models;

public class SignatureAssetRecord
{
    public string UserId { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public DateTimeOffset UpdatedAt { get; set; }
}
