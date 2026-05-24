using System.Text.Json;
using FileFlow.Api.Configuration;
using FileFlow.Api.DTOs.Pdf;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.Extensions.Options;

namespace FileFlow.Api.Services;

public class SignatureAssetService(IWebHostEnvironment environment, IOptions<StorageOptions> options) : ISignatureAssetService
{
    private readonly StorageOptions storageOptions = options.Value;
    private readonly SemaphoreSlim gate = new(1, 1);

    public async Task<(string Key, string Url)> SaveAsync(string userId, Stream pngStream, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var existingRecords = await ReadInternalAsync(cancellationToken);
            var existingRecord = existingRecords.FirstOrDefault(entry => entry.UserId == userId);

            var fileName = $"signature-{SanitizeFileSegment(userId)}-{FileFlowIdGenerator.NewId()}.png";
            var destinationPath = Path.Combine(GetSignaturesRoot(), fileName);
            Directory.CreateDirectory(GetSignaturesRoot());

            await using (var output = File.Create(destinationPath))
            {
                await pngStream.CopyToAsync(output, cancellationToken);
            }

            if (existingRecord is not null)
            {
                var previousPath = Path.Combine(GetSignaturesRoot(), existingRecord.FileName);
                if (File.Exists(previousPath))
                {
                    File.Delete(previousPath);
                }

                existingRecord.FileName = fileName;
                existingRecord.UpdatedAt = DateTimeOffset.UtcNow;
            }
            else
            {
                existingRecords.Add(new SignatureAssetRecord
                {
                    UserId = userId,
                    FileName = fileName,
                    UpdatedAt = DateTimeOffset.UtcNow
                });
            }

            await WriteInternalAsync(existingRecords, cancellationToken);
            return (fileName, $"/storage/signatures/{Uri.EscapeDataString(fileName)}");
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<string?> GetSignaturePathAsync(string userId, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var records = await ReadInternalAsync(cancellationToken);
            var record = records.FirstOrDefault(entry => entry.UserId == userId);
            if (record is null)
            {
                return null;
            }

            var path = Path.Combine(GetSignaturesRoot(), record.FileName);
            return File.Exists(path) ? path : null;
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<SignatureStatusResponse> GetStatusAsync(string userId, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var records = await ReadInternalAsync(cancellationToken);
            var record = records.FirstOrDefault(entry => entry.UserId == userId);
            if (record is null)
            {
                return new SignatureStatusResponse();
            }

            var path = Path.Combine(GetSignaturesRoot(), record.FileName);
            if (!File.Exists(path))
            {
                return new SignatureStatusResponse();
            }

            return new SignatureStatusResponse
            {
                HasSignature = true,
                SignatureKey = record.FileName,
                SignatureUrl = $"/storage/signatures/{Uri.EscapeDataString(record.FileName)}"
            };
        }
        finally
        {
            gate.Release();
        }
    }

    private string GetSignaturesRoot()
    {
        var root = Path.IsPathRooted(storageOptions.RootPath)
            ? storageOptions.RootPath
            : Path.Combine(environment.ContentRootPath, storageOptions.RootPath);
        return Path.Combine(root, storageOptions.SignaturesFolder);
    }

    private string GetIndexPath()
    {
        var root = Path.IsPathRooted(storageOptions.RootPath)
            ? storageOptions.RootPath
            : Path.Combine(environment.ContentRootPath, storageOptions.RootPath);
        return Path.Combine(root, storageOptions.SignatureIndexFileName);
    }

    private async Task<List<SignatureAssetRecord>> ReadInternalAsync(CancellationToken cancellationToken)
    {
        var indexPath = GetIndexPath();
        if (!File.Exists(indexPath))
        {
            return [];
        }

        await using var stream = File.OpenRead(indexPath);
        var records = await JsonSerializer.DeserializeAsync<List<SignatureAssetRecord>>(stream, cancellationToken: cancellationToken);
        return records ?? [];
    }

    private async Task WriteInternalAsync(List<SignatureAssetRecord> records, CancellationToken cancellationToken)
    {
        var indexPath = GetIndexPath();
        Directory.CreateDirectory(Path.GetDirectoryName(indexPath)!);
        await using var stream = File.Create(indexPath);
        await JsonSerializer.SerializeAsync(stream, records, cancellationToken: cancellationToken);
    }

    private static string SanitizeFileSegment(string value)
    {
        return string.Concat(value.Select(character => char.IsLetterOrDigit(character) ? character : '-')).Trim('-');
    }
}
