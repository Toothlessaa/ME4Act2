namespace FileFlow.Api.DTOs.Auth;

public class RegisterRequest
{
    public string Email { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string? Name { get; set; }
    public string? Department { get; set; }
    public string? PhotoUrl { get; set; }
    public string OrgRole { get; set; } = Models.FileFlowRoles.Employee;
}
