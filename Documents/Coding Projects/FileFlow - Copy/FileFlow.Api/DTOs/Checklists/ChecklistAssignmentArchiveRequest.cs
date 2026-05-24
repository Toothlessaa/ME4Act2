namespace FileFlow.Api.DTOs.Checklists;

public class ChecklistAssignmentArchiveRequest
{
    public string? ArchivedItemId { get; set; }
    public string? ArchiveRoot { get; set; }
    public int? DocumentYear { get; set; }
    public string? ProcurementType { get; set; }
    public string? ProjectName { get; set; }
    public string? BacResolutionNumber { get; set; }
    public string? SupplierContractor { get; set; }
    public string? DocumentDate { get; set; }
    public string? Note { get; set; }
}
