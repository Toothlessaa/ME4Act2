using FileFlow.Api.Data;
using FileFlow.Api.DTOs.Admin;
using FileFlow.Api.DTOs.Auth;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Services;

public class AdminUserProvisioningService(
    ApplicationDbContext dbContext,
    UserManager<ApplicationUser> userManager) : IAdminUserProvisioningService
{
    public async Task<ProvisionUserResponse> ProvisionAsync(ApplicationUser actingUser, ProvisionUserRequest request, CancellationToken cancellationToken = default)
    {
        var actingRole = actingUser.Role;
        if (!RoleMapping.IsPrivileged(actingRole))
        {
            throw new InvalidOperationException("Only admin-level accounts can create users.");
        }

        var targetRole = RoleMapping.NormalizeManagedTargetRole(request.TargetRole);
        if (targetRole == FileFlowRoles.Admin && actingRole != FileFlowRoles.SuperAdmin)
        {
            throw new InvalidOperationException("Only super admins can create admin accounts.");
        }

        var email = request.Email.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
        {
            throw new InvalidOperationException("Enter a valid email address.");
        }

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 8 || !request.Password.Any(char.IsDigit))
        {
            throw new InvalidOperationException("Password is too weak. Use at least 8 characters with one number.");
        }

        var existingUser = await userManager.FindByEmailAsync(email);
        if (existingUser is not null)
        {
            throw new InvalidOperationException("Email already exists. Use a different email address.");
        }

        var department = request.Department?.Trim();
        if (targetRole == FileFlowRoles.DepartmentHead && string.IsNullOrWhiteSpace(department))
        {
            throw new InvalidOperationException("Department is required for department head accounts.");
        }

        if (targetRole == FileFlowRoles.DepartmentHead)
        {
            var existingHead = await dbContext.Users
                .Where(user => user.OrgRole == FileFlowRoles.DepartmentHead && user.SuspendedAt == null && user.Department == department)
                .FirstOrDefaultAsync(cancellationToken);

            if (existingHead is not null)
            {
                var displayName = string.IsNullOrWhiteSpace(existingHead.Name) ? existingHead.Email : existingHead.Name;
                throw new InvalidOperationException($"Department '{department}' already has an active department head ({displayName}).");
            }
        }

        var storedOrgRole = RoleMapping.GetStoredOrgRole(targetRole);
        var storedSystemRole = targetRole == FileFlowRoles.Admin ? FileFlowRoles.Admin : RoleMapping.User;
        var name = string.IsNullOrWhiteSpace(request.Name) ? email.Split('@')[0] : request.Name.Trim();

        var autoAssignedHead = targetRole == FileFlowRoles.Employee && !string.IsNullOrWhiteSpace(department)
            ? await dbContext.Users
                .Where(user => user.OrgRole == FileFlowRoles.DepartmentHead && user.SuspendedAt == null && user.Department == department)
                .OrderBy(user => user.CreatedAt)
                .FirstOrDefaultAsync(cancellationToken)
            : null;

        var delegatedAccessMode = NormalizeDeptHeadAccessMode(request.DeptHeadAccessMode);
        var delegatedCanRename = targetRole == FileFlowRoles.Employee ? request.DeptHeadCanRename == true : false;
        var delegatedCanDelete = targetRole == FileFlowRoles.Employee ? request.DeptHeadCanDelete == true : false;
        EnforceDelegatedArchivePermissionRules(ref delegatedAccessMode, ref delegatedCanRename, ref delegatedCanDelete);

        var user = new ApplicationUser
        {
            Email = email,
            UserName = email,
            Name = name,
            Department = department,
            PhotoUrl = request.PhotoUrl?.Trim(),
            Role = storedSystemRole,
            OrgRole = storedOrgRole,
            DepartmentHeadUserId = targetRole == FileFlowRoles.DepartmentHead
                ? null
                : string.IsNullOrWhiteSpace(request.DepartmentHeadUserId) ? autoAssignedHead?.Id : request.DepartmentHeadUserId.Trim(),
            DepartmentHeadEmail = targetRole == FileFlowRoles.DepartmentHead
                ? null
                : string.IsNullOrWhiteSpace(request.DepartmentHeadEmail) ? autoAssignedHead?.Email : request.DepartmentHeadEmail.Trim().ToLowerInvariant(),
            DepartmentHeadName = targetRole == FileFlowRoles.DepartmentHead
                ? null
                : string.IsNullOrWhiteSpace(request.DepartmentHeadName) ? autoAssignedHead?.Name : request.DepartmentHeadName.Trim(),
            DepartmentHeadAssignedAt = targetRole == FileFlowRoles.DepartmentHead
                ? null
                : request.DepartmentHeadAssignedAt ?? (autoAssignedHead is null ? null : DateTimeOffset.UtcNow),
            DeptHeadAccessMode = targetRole == FileFlowRoles.Employee ? delegatedAccessMode : null,
            DeptHeadCanRename = targetRole == FileFlowRoles.Employee ? delegatedCanRename : null,
            DeptHeadCanDelete = targetRole == FileFlowRoles.Employee ? delegatedCanDelete : null,
            CreatedAt = DateTimeOffset.UtcNow
        };

        var createResult = await userManager.CreateAsync(user, request.Password);
        if (!createResult.Succeeded)
        {
            var error = createResult.Errors.FirstOrDefault()?.Description ?? "Failed to create user.";
            throw new InvalidOperationException(error);
        }

        var identityRole = targetRole;
        var roleResult = await userManager.AddToRoleAsync(user, identityRole);
        if (!roleResult.Succeeded)
        {
            var error = roleResult.Errors.FirstOrDefault()?.Description ?? "User was created but role assignment failed.";
            throw new InvalidOperationException(error);
        }

        if (targetRole == FileFlowRoles.DepartmentHead && !string.IsNullOrWhiteSpace(department))
        {
            var employees = await dbContext.Users
                .Where(candidate => candidate.Id != user.Id && candidate.Department == department && candidate.OrgRole == FileFlowRoles.Employee)
                .ToListAsync(cancellationToken);

            foreach (var employee in employees)
            {
                employee.DepartmentHeadUserId = user.Id;
                employee.DepartmentHeadEmail = user.Email;
                employee.DepartmentHeadName = user.Name;
                employee.DepartmentHeadAssignedAt = DateTimeOffset.UtcNow;
            }

            await dbContext.SaveChangesAsync(cancellationToken);
        }

        return new ProvisionUserResponse
        {
            AuthUserId = user.Id,
            RequiresEmailConfirmation = false,
            User = UserResponse.FromUser(user)
        };
    }

    private static string? NormalizeDeptHeadAccessMode(string? value)
    {
        return value switch
        {
            "view_only" => "view_only",
            "uploader" => "uploader",
            _ => null
        };
    }

    private static void EnforceDelegatedArchivePermissionRules(
        ref string? accessMode,
        ref bool delegatedCanRename,
        ref bool delegatedCanDelete)
    {
        if (accessMode != "uploader")
        {
            accessMode = "view_only";
            delegatedCanRename = false;
            delegatedCanDelete = false;
            return;
        }

        if (delegatedCanDelete)
        {
            delegatedCanRename = true;
        }

        if (!delegatedCanRename)
        {
            delegatedCanDelete = false;
        }
    }
}
