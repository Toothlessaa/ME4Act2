namespace FileFlow.Api.Services;

public interface IPdfStampingService
{
    Task StampLastPageAsync(
        string inputPdfPath,
        string signaturePngPath,
        string outputPdfPath,
        double rightOffset,
        double bottomOffset,
        double? normalizedLeft = null,
        double? normalizedTop = null,
        double? sizeScale = null,
        CancellationToken cancellationToken = default);
}
