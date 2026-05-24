using FileFlow.Api.Configuration;
using FileFlow.Api.DTOs.Files;
using FileFlow.Api.Infrastructure;
using Microsoft.Extensions.Options;

namespace FileFlow.Api.Services;

public class LocalFileStorageService(IWebHostEnvironment environment, IOptions<StorageOptions> options) : IFileStorageService
{
    private readonly StorageOptions storageOptions = options.Value;

    public async Task<FileUploadResponse> SaveAsync(IFormFile file, CancellationToken cancellationToken = default)
    {
        var uploadsPath = ResolveUploadsPath();
        Directory.CreateDirectory(uploadsPath);

        var extension = Path.GetExtension(file.FileName);
        var storedFileName = $"{FileFlowIdGenerator.NewId()}{extension}";
        var physicalPath = Path.Combine(uploadsPath, storedFileName);

        await using var stream = File.Create(physicalPath);
        await file.CopyToAsync(stream, cancellationToken);

        return new FileUploadResponse
        {
            FileName = storedFileName,
            OriginalFileName = file.FileName,
            ContentType = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType,
            Size = file.Length,
            StoragePath = storedFileName,
            Url = $"/storage/uploads/{Uri.EscapeDataString(storedFileName)}"
        };
    }

    public string GetPhysicalPath(string fileName)
    {
        return Path.Combine(ResolveUploadsPath(), fileName);
    }

    public bool Exists(string fileName)
    {
        return File.Exists(GetPhysicalPath(fileName));
    }

    public void Delete(string fileName)
    {
        var path = GetPhysicalPath(fileName);
        if (File.Exists(path))
        {
            File.Delete(path);
        }
    }

    private string ResolveUploadsPath()
    {
        var root = Path.IsPathRooted(storageOptions.RootPath)
            ? storageOptions.RootPath
            : Path.Combine(environment.ContentRootPath, storageOptions.RootPath);
        return Path.Combine(root, storageOptions.UploadsFolder);
    }
}
