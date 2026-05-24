using FileFlow.Api.DTOs.Files;
using Microsoft.AspNetCore.Http;

namespace FileFlow.Api.Services;

public interface IFileStorageService
{
    Task<FileUploadResponse> SaveAsync(IFormFile file, CancellationToken cancellationToken = default);
    string GetPhysicalPath(string fileName);
    bool Exists(string fileName);
    void Delete(string fileName);
}
