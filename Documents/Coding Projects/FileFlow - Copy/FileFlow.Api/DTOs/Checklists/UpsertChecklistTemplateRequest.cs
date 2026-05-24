namespace FileFlow.Api.DTOs.Checklists;

public class UpsertChecklistTemplateRequest
{
    public string? Name { get; set; }
    public string? Description { get; set; }
    public string? WorkflowType { get; set; }
    public string? DepartmentScope { get; set; }
    public bool? IsActive { get; set; }
    public List<UpsertChecklistTemplateItemRequest> Items { get; set; } = [];
}

public class UpsertChecklistTemplateItemRequest
{
    public string? Id { get; set; }
    public string? Label { get; set; }
    public string? Instructions { get; set; }
    public bool IsRequired { get; set; } = true;
    public int SortOrder { get; set; }
    public List<string> AllowedFileTypes { get; set; } = [];
}
