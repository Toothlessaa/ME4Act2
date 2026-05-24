using FileFlow.Api.Infrastructure;

namespace FileFlow.Api.Models;

public class DepartmentOption
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string Name { get; set; } = string.Empty;
    public DateTimeOffset? CreatedAt { get; set; }
    public string? CreatedBy { get; set; }
}
