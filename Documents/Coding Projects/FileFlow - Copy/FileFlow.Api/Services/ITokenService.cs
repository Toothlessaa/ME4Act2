using FileFlow.Api.DTOs.Auth;
using FileFlow.Api.Models;

namespace FileFlow.Api.Services;

public interface ITokenService
{
    Task<AuthResponse> CreateAuthResponseAsync(ApplicationUser user, CancellationToken cancellationToken = default);
}
