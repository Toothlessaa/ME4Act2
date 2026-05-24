namespace FileFlow.Api.DTOs.Checklists;

public class ChecklistAssignmentRevisionRequest
{
    public List<string> ChecklistAssignmentItemIds { get; set; } = [];
    public string? Note { get; set; }
}
