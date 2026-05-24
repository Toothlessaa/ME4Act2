using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class Item
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string? ParentId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Type { get; set; } = string.Empty;
    public string Owner { get; set; } = string.Empty;
    public string? Department { get; set; }
    public DateTimeOffset? CreatedAt { get; set; }
    public DateTimeOffset? ModifiedAt { get; set; }
    public string SharedWithJson { get; set; } = "[]";
    public bool? Starred { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public string? MimeType { get; set; }
    public double? Size { get; set; }
    public string? Extension { get; set; }
    public string? PreviewUri { get; set; }
    public string UploadCategory { get; set; } = "normal";
    public string? StoragePath { get; set; }
    public string? ArchiveRoot { get; set; }
    public int? DocumentYear { get; set; }
    public string? ProcurementType { get; set; }
    public string? ProjectName { get; set; }
    public string? DocumentType { get; set; }
    public string? BacResolutionNumber { get; set; }
    public string? SupplierContractor { get; set; }
    public DateOnly? DocumentDate { get; set; }
    public string? UploadedBy { get; set; }
    public DateTimeOffset UploadedAt { get; set; } = DateTimeOffset.UtcNow;

    [JsonIgnore]
    public Item? Parent { get; set; }

    [JsonIgnore]
    public ICollection<Item> Children { get; set; } = new List<Item>();
}
