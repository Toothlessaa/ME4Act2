using FileFlow.Api.DTOs.Pdf;

namespace FileFlow.Api.Services;

public interface ISignatureAssetService
{
    Task<(string Key, string Url)> SaveAsync(string userId, Stream pngStream, CancellationToken cancellationToken = default);
    Task<string?> GetSignaturePathAsync(string userId, CancellationToken cancellationToken = default);
    Task<SignatureStatusResponse> GetStatusAsync(string userId, CancellationToken cancellationToken = default);
}
