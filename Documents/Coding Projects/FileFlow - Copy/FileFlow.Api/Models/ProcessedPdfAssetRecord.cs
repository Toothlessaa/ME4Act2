namespace FileFlow.Api.Models;

public class ProcessedPdfAssetRecord
{
    public string FileName { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public bool Stamped { get; set; }
    public string SourceFileName { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
}
