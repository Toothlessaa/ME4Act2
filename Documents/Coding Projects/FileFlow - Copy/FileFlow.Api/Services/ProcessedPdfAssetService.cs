using System.Text.Json;
using FileFlow.Api.Configuration;
using FileFlow.Api.Models;
using Microsoft.Extensions.Options;

namespace FileFlow.Api.Services;

public class ProcessedPdfAssetService(IWebHostEnvironment environment, IOptions<StorageOptions> options) : IProcessedPdfAssetService
{
    private readonly StorageOptions storageOptions = options.Value;
    private readonly SemaphoreSlim gate = new(1, 1);

    public async Task SaveAsync(ProcessedPdfAssetRecord record, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var records = await ReadInternalAsync(cancellationToken);
            var existing = records.FirstOrDefault(entry => entry.FileName == record.FileName);
            if (existing is not null)
            {
                records.Remove(existing);
            }

            records.Add(record);

            var indexPath = GetIndexPath();
            Directory.CreateDirectory(Path.GetDirectoryName(indexPath)!);
            await using var stream = File.Create(indexPath);
            await JsonSerializer.SerializeAsync(stream, records, cancellationToken: cancellationToken);
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<ProcessedPdfAssetRecord?> GetByFileNameAsync(string fileName, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var records = await ReadInternalAsync(cancellationToken);
            return records.FirstOrDefault(entry => entry.FileName == fileName);
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<List<ProcessedPdfAssetRecord>> ReadInternalAsync(CancellationToken cancellationToken)
    {
        var indexPath = GetIndexPath();
        if (!File.Exists(indexPath))
        {
            return [];
        }

        await using var stream = File.OpenRead(indexPath);
        var records = await JsonSerializer.DeserializeAsync<List<ProcessedPdfAssetRecord>>(stream, cancellationToken: cancellationToken);
        return records ?? [];
    }

    private string GetIndexPath()
    {
        var root = Path.IsPathRooted(storageOptions.RootPath)
            ? storageOptions.RootPath
            : Path.Combine(environment.ContentRootPath, storageOptions.RootPath);
        return Path.Combine(root, storageOptions.ProcessedPdfIndexFileName);
    }
}
