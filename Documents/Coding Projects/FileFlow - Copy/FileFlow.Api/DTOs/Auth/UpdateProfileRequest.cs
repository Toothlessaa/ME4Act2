namespace FileFlow.Api.DTOs.Auth;

public class UpdateProfileRequest
{
    public string? Name { get; set; }
    public string? Department { get; set; }
    public string? PhotoUrl { get; set; }
}
