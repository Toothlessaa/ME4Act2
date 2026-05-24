namespace FileFlow.Api.DTOs.Pdf;

public class SignatureStatusResponse
{
    public bool HasSignature { get; set; }
    public string? SignatureKey { get; set; }
    public string? SignatureUrl { get; set; }
}
