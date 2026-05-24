using FileFlow.Api.Infrastructure;

namespace FileFlow.Api.Models;

public class ChecklistTemplate
{
    public string Id { get; set; } = FileFlowIdGenerator.NewId();
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string WorkflowType { get; set; } = "normal";
    public string? DepartmentScope { get; set; }
    public bool IsActive { get; set; } = true;
    public int Version { get; set; } = 1;
    public string? CreatedByEmail { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<ChecklistTemplateItem> Items { get; set; } = new List<ChecklistTemplateItem>();
}
