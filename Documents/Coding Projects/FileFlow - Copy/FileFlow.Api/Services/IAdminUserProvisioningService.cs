using FileFlow.Api.DTOs.Admin;
using FileFlow.Api.Models;

namespace FileFlow.Api.Services;

public interface IAdminUserProvisioningService
{
    Task<ProvisionUserResponse> ProvisionAsync(ApplicationUser actingUser, ProvisionUserRequest request, CancellationToken cancellationToken = default);
}
