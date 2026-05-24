using FileFlow.Api.Models;

namespace FileFlow.Api.Services;

public interface IProcessedPdfAssetService
{
    Task SaveAsync(ProcessedPdfAssetRecord record, CancellationToken cancellationToken = default);
    Task<ProcessedPdfAssetRecord?> GetByFileNameAsync(string fileName, CancellationToken cancellationToken = default);
}
