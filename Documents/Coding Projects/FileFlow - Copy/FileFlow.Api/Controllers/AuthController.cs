using System.Security.Claims;
using FileFlow.Api.Data;
using FileFlow.Api.DTOs.Auth;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using FileFlow.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(
    UserManager<ApplicationUser> userManager,
    SignInManager<ApplicationUser> signInManager,
    ApplicationDbContext dbContext,
    ITokenService tokenService,
    IWebHostEnvironment environment) : ControllerBase
{
    [HttpPost("sign-up")]
    public async Task<ActionResult<AuthResponse>> SignUp(RegisterRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
        {
            return BadRequest(new { message = "Email and password are required." });
        }

        var email = request.Email.Trim().ToLowerInvariant();
        var existingUser = await userManager.FindByEmailAsync(email);
        if (existingUser is not null)
        {
            return Conflict(new { message = "A user with that email already exists." });
        }

        var hasAnyUsers = await userManager.Users.AnyAsync(cancellationToken);
        var orgRole = hasAnyUsers ? FileFlowRoles.Employee : null;
        var systemRole = hasAnyUsers ? RoleMapping.User : FileFlowRoles.SuperAdmin;
        var identityRole = hasAnyUsers ? FileFlowRoles.Employee : FileFlowRoles.SuperAdmin;
        var user = new ApplicationUser
        {
            Email = email,
            UserName = email,
            Name = request.Name?.Trim(),
            Department = request.Department?.Trim(),
            PhotoUrl = request.PhotoUrl?.Trim(),
            OrgRole = orgRole,
            Role = systemRole,
            CreatedAt = DateTimeOffset.UtcNow
        };

        var createResult = await userManager.CreateAsync(user, request.Password);
        if (!createResult.Succeeded)
        {
            return BadRequest(new { message = "Failed to create user.", errors = createResult.Errors });
        }

        var roleResult = await userManager.AddToRoleAsync(user, identityRole);
        if (!roleResult.Succeeded)
        {
            return BadRequest(new { message = "User was created but role assignment failed.", errors = roleResult.Errors });
        }

        return Ok(await tokenService.CreateAuthResponseAsync(user, cancellationToken));
    }

    [HttpPost("sign-in")]
    public async Task<ActionResult<AuthResponse>> SignIn(LoginRequest request, CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await userManager.FindByEmailAsync(email);
        if (user is null)
        {
            return Unauthorized(new { message = "Invalid email or password." });
        }

        if (user.SuspendedAt.HasValue)
        {
            return Forbid();
        }

        var signInResult = await signInManager.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: false);
        if (!signInResult.Succeeded)
        {
            return Unauthorized(new { message = "Invalid email or password." });
        }

        return Ok(await tokenService.CreateAuthResponseAsync(user, cancellationToken));
    }

    [Authorize]
    [HttpPost("refresh-token")]
    public async Task<ActionResult<AuthResponse>> RefreshToken(CancellationToken cancellationToken)
    {
        var user = await FindCurrentUserAsync();
        if (user is null)
        {
            return Unauthorized();
        }

        return Ok(await tokenService.CreateAuthResponseAsync(user, cancellationToken));
    }

    [Authorize]
    [HttpPost("sign-out")]
    public IActionResult SignOutUser() => Ok(new { message = "Client should discard the bearer token." });

    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest request, CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await userManager.FindByEmailAsync(email);
        if (user is null)
        {
            return Ok(new { message = "If the account exists, a reset token has been generated." });
        }

        var rawToken = HashingUtility.RandomToken();
        var resetToken = new PasswordResetToken
        {
            UserId = user.Id,
            Email = email,
            TokenHash = HashingUtility.Sha256(rawToken),
            CreatedAt = DateTimeOffset.UtcNow,
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(30)
        };

        dbContext.PasswordResetTokens.Add(resetToken);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Ok(new
        {
            message = "If the account exists, a reset token has been generated.",
            resetToken = environment.IsDevelopment() ? rawToken : null
        });
    }

    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var tokenHash = HashingUtility.Sha256(request.Token.Trim());
        var resetToken = await dbContext.PasswordResetTokens
            .Where(token => token.Email == email && token.TokenHash == tokenHash && token.UsedAt == null)
            .OrderByDescending(token => token.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);

        if (resetToken is null || resetToken.ExpiresAt <= DateTimeOffset.UtcNow)
        {
            return BadRequest(new { message = "Invalid or expired reset token." });
        }

        var user = await userManager.FindByIdAsync(resetToken.UserId);
        if (user is null)
        {
            return NotFound(new { message = "User no longer exists." });
        }

        var identityResetToken = await userManager.GeneratePasswordResetTokenAsync(user);
        var passwordResult = await userManager.ResetPasswordAsync(user, identityResetToken, request.NewPassword);
        if (!passwordResult.Succeeded)
        {
            return BadRequest(new { message = "Failed to reset password.", errors = passwordResult.Errors });
        }

        resetToken.UsedAt = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);

        return Ok(new { message = "Password reset successful." });
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserResponse>> Me()
    {
        var user = await FindCurrentUserAsync();
        return user is null ? Unauthorized() : Ok(UserResponse.FromUser(user));
    }

    [Authorize]
    [HttpPatch("profile")]
    public async Task<ActionResult<UserResponse>> UpdateProfile(UpdateProfileRequest request, CancellationToken cancellationToken)
    {
        var user = await FindCurrentUserAsync();
        if (user is null)
        {
            return Unauthorized();
        }

        user.Name = request.Name?.Trim() ?? user.Name;
        user.Department = request.Department?.Trim() ?? user.Department;
        user.PhotoUrl = request.PhotoUrl?.Trim() ?? user.PhotoUrl;

        await userManager.UpdateAsync(user);
        await dbContext.SaveChangesAsync(cancellationToken);

        return Ok(UserResponse.FromUser(user));
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request)
    {
        var user = await FindCurrentUserAsync();
        if (user is null)
        {
            return Unauthorized();
        }

        if (string.IsNullOrWhiteSpace(request.CurrentPassword) || string.IsNullOrWhiteSpace(request.NewPassword))
        {
            return BadRequest(new { message = "Current password and new password are required." });
        }

        var result = await userManager.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
        {
            var currentPasswordError = result.Errors.FirstOrDefault(error =>
                error.Code.Contains("PasswordMismatch", StringComparison.OrdinalIgnoreCase));
            if (currentPasswordError is not null)
            {
                return BadRequest(new { message = "Current password is incorrect." });
            }

            return BadRequest(new
            {
                message = result.Errors.FirstOrDefault()?.Description ?? "Failed to change password.",
                errors = result.Errors
            });
        }

        return Ok(new { message = "Password changed successfully." });
    }

    private async Task<ApplicationUser?> FindCurrentUserAsync()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(ClaimTypes.Name);
        return string.IsNullOrWhiteSpace(userId) ? null : await userManager.FindByIdAsync(userId);
    }
}
