using FileFlow.Api.Infrastructure;
using System.Text.Json.Serialization;

namespace FileFlow.Api.Models;

public class ChecklistTemplateItem
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string ChecklistTemplateId { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string? Instructions { get; set; }
    public bool IsRequired { get; set; } = true;
    public int SortOrder { get; set; }
    [JsonPropertyName("allowedFileTypes")]
    public string AllowedFileTypesJson { get; set; } = "[]";

    [JsonIgnore]
    public ChecklistTemplate? ChecklistTemplate { get; set; }
}
