using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using FileFlow.Api.DTOs.Auth;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;

namespace FileFlow.Api.Services;

public class TokenService(IConfiguration configuration, UserManager<ApplicationUser> userManager) : ITokenService
{
    public async Task<AuthResponse> CreateAuthResponseAsync(ApplicationUser user, CancellationToken cancellationToken = default)
    {
        var issuer = configuration["Jwt:Issuer"] ?? "FileFlow.Api";
        var audience = configuration["Jwt:Audience"] ?? "FileFlow.Client";
        var key = configuration["Jwt:Key"]
            ?? throw new InvalidOperationException("Jwt:Key configuration is missing.");
        var accessTokenMinutes = int.TryParse(configuration["Jwt:AccessTokenMinutes"], out var configuredMinutes)
            ? configuredMinutes
            : 120;
        var expiresAt = DateTimeOffset.UtcNow.AddMinutes(accessTokenMinutes);
        var roles = await userManager.GetRolesAsync(user);

        if (!string.IsNullOrWhiteSpace(user.Role) && !roles.Contains(user.Role))
        {
            roles.Add(user.Role);
        }

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id),
            new(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
            new(ClaimTypes.NameIdentifier, user.Id),
            new(ClaimTypes.Email, user.Email ?? string.Empty),
            new(ClaimTypes.Name, user.Name ?? user.Email ?? user.Id)
        };

        if (!string.IsNullOrWhiteSpace(user.OrgRole))
        {
            claims.Add(new Claim("orgRole", user.OrgRole));
        }

        foreach (var role in roles.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            claims.Add(new Claim(ClaimTypes.Role, role));
        }

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)),
            SecurityAlgorithms.HmacSha256);

        var tokenDescriptor = new JwtSecurityToken(
            issuer,
            audience,
            claims,
            expires: expiresAt.UtcDateTime,
            signingCredentials: credentials);

        return new AuthResponse
        {
            AccessToken = new JwtSecurityTokenHandler().WriteToken(tokenDescriptor),
            ExpiresAt = expiresAt,
            User = UserResponse.FromUser(user)
        };
    }
}
