using FileFlow.Api.DTOs.Auth;

namespace FileFlow.Api.DTOs.Admin;

public class ProvisionUserResponse
{
    public string AuthUserId { get; set; } = string.Empty;
    public bool RequiresEmailConfirmation { get; set; }
    public UserResponse User { get; set; } = new();
}
