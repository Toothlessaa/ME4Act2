using System.Security.Claims;
using System.Text.Json;
using FileFlow.Api.Data;
using FileFlow.Api.DTOs.Auth;
using FileFlow.Api.DTOs.Users;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/users")]
[Route("users")]
public class UsersController(
    ApplicationDbContext dbContext,
    UserManager<ApplicationUser> userManager) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<UserResponse>>> List(
        [FromQuery] string? email,
        [FromQuery] string? department,
        [FromQuery] string? role,
        [FromQuery] string? orgRole,
        [FromQuery(Name = "_sort")] string? sort,
        [FromQuery(Name = "_order")] string? order,
        [FromQuery(Name = "_limit")] int? limit,
        CancellationToken cancellationToken)
    {
        var query = dbContext.Users.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(email))
        {
            query = query.Where(user => user.Email == email.Trim().ToLowerInvariant());
        }

        if (!string.IsNullOrWhiteSpace(department))
        {
            query = query.Where(user => user.Department == department);
        }

        if (!string.IsNullOrWhiteSpace(role))
        {
            query = query.Where(user => user.Role == role);
        }

        if (!string.IsNullOrWhiteSpace(orgRole))
        {
            query = query.Where(user => user.OrgRole == orgRole);
        }

        var descending = !string.Equals(order, "asc", StringComparison.OrdinalIgnoreCase);
        query = (sort?.Trim().ToLowerInvariant(), descending) switch
        {
            ("email", false) => query.OrderBy(user => user.Email),
            ("email", true) => query.OrderByDescending(user => user.Email),
            ("createdat", false) => query.OrderBy(user => user.CreatedAt),
            ("createdat", true) => query.OrderByDescending(user => user.CreatedAt),
            (_, false) => query.OrderBy(user => user.Name).ThenBy(user => user.Email),
            _ => query.OrderByDescending(user => user.CreatedAt)
        };

        if (limit is > 0)
        {
            query = query.Take(limit.Value);
        }

        var users = await query.ToListAsync(cancellationToken);
        return Ok(users.Select(UserResponse.FromUser));
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<UserResponse>> GetById(string id, CancellationToken cancellationToken)
    {
        var user = await dbContext.Users.AsNoTracking().FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        return user is null ? NotFound() : Ok(UserResponse.FromUser(user));
    }

    [HttpPost]
    public async Task<ActionResult<UserResponse>> Create(UpsertUserRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Email))
        {
            return BadRequest(new { message = "Email is required." });
        }

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var existing = !string.IsNullOrWhiteSpace(request.Id)
            ? await userManager.FindByIdAsync(request.Id)
            : await userManager.FindByEmailAsync(normalizedEmail);

        if (existing is not null)
        {
            ApplyMutableFields(existing, request);
            existing.Email = normalizedEmail;
            existing.UserName = normalizedEmail;
            await userManager.UpdateAsync(existing);
            await EnsureRoleAssignmentAsync(existing, request.Role, request.OrgRole);
            return Ok(UserResponse.FromUser(existing));
        }

        var user = new ApplicationUser
        {
            Id = string.IsNullOrWhiteSpace(request.Id) ? FileFlowIdGenerator.NewId() : request.Id.Trim(),
            Email = normalizedEmail,
            UserName = normalizedEmail,
            Name = request.Name?.Trim(),
            Department = request.Department?.Trim(),
            PhotoUrl = request.PhotoUrl?.Trim(),
            Role = ResolveStoredRole(request.Role, request.OrgRole),
            OrgRole = ResolveStoredOrgRole(request.Role, request.OrgRole),
            DepartmentHeadUserId = NormalizeOptional(request.DepartmentHeadUserId),
            DepartmentHeadEmail = NormalizeEmailOptional(request.DepartmentHeadEmail),
            DepartmentHeadName = NormalizeOptional(request.DepartmentHeadName),
            DepartmentHeadAssignedAt = request.DepartmentHeadAssignedAt,
            DeptHeadAccessMode = NormalizeDeptHeadAccessMode(request.DeptHeadAccessMode),
            DeptHeadCanRename = request.DeptHeadCanRename == true,
            DeptHeadCanDelete = request.DeptHeadCanDelete == true,
            SuspendedAt = request.SuspendedAt,
            CreatedAt = request.CreatedAt ?? DateTimeOffset.UtcNow
        };

        EnforceDelegatedArchivePermissionRules(user);

        IdentityResult result;
        if (!string.IsNullOrWhiteSpace(request.Password))
        {
            result = await userManager.CreateAsync(user, request.Password);
        }
        else
        {
            result = await userManager.CreateAsync(user);
        }

        if (!result.Succeeded)
        {
            return BadRequest(new { message = result.Errors.FirstOrDefault()?.Description ?? "Failed to create user." });
        }

        await EnsureRoleAssignmentAsync(user, request.Role, request.OrgRole);
        return CreatedAtAction(nameof(GetById), new { id = user.Id }, UserResponse.FromUser(user));
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<UserResponse>> Update(string id, JsonElement request, CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var targetUser = await userManager.FindByIdAsync(id);
        if (targetUser is null)
        {
            return NotFound();
        }

        var canManageOthers = RoleMapping.IsPrivileged(currentUser.Role);
        var isSelf = string.Equals(currentUser.Id, targetUser.Id, StringComparison.Ordinal);
        var isDeptHeadDelegatedAccessUpdate =
            !isSelf &&
            !canManageOthers &&
            CanDepartmentHeadManageDelegatedAccess(currentUser, targetUser, request);

        if (!isSelf && !canManageOthers && !isDeptHeadDelegatedAccessUpdate)
        {
            return Forbid();
        }

        if (TryReadString(request, "email", out var requestedEmail))
        {
            var normalizedEmail = requestedEmail?.Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(normalizedEmail))
            {
                return BadRequest(new { message = "Email cannot be empty." });
            }

            var collision = await dbContext.Users.AsNoTracking()
                .AnyAsync(user => user.Id != targetUser.Id && user.Email == normalizedEmail, cancellationToken);
            if (collision)
            {
                return Conflict(new { message = "Email already exists. Use a different email address." });
            }

            targetUser.Email = normalizedEmail;
            targetUser.UserName = normalizedEmail;
        }

        if (TryReadString(request, "name", out var requestedName))
        {
            if (isSelf || canManageOthers)
            {
                targetUser.Name = requestedName?.Trim();
            }
        }

        if (TryReadString(request, "department", out var requestedDepartment))
        {
            targetUser.Department = requestedDepartment?.Trim();
        }

        if (TryReadString(request, "photoUrl", out var requestedPhotoUrl))
        {
            targetUser.PhotoUrl = requestedPhotoUrl?.Trim();
        }

        var roleProvided = TryReadString(request, "role", out var requestedRole);
        var orgRoleProvided = TryReadString(request, "orgRole", out var requestedOrgRole);
        if (canManageOthers && (roleProvided || orgRoleProvided))
        {
            targetUser.Role = ResolveStoredRole(roleProvided ? requestedRole : null, orgRoleProvided ? requestedOrgRole : null, targetUser.Role, targetUser.OrgRole);
            targetUser.OrgRole = ResolveStoredOrgRole(roleProvided ? requestedRole : null, orgRoleProvided ? requestedOrgRole : null, targetUser.Role, targetUser.OrgRole);
        }

        if (canManageOthers && TryReadString(request, "departmentHeadUserId", out var departmentHeadUserId))
        {
            targetUser.DepartmentHeadUserId = NormalizeOptional(departmentHeadUserId);
        }

        if (canManageOthers && TryReadString(request, "departmentHeadEmail", out var departmentHeadEmail))
        {
            targetUser.DepartmentHeadEmail = NormalizeEmailOptional(departmentHeadEmail);
        }

        if (canManageOthers && TryReadString(request, "departmentHeadName", out var departmentHeadName))
        {
            targetUser.DepartmentHeadName = NormalizeOptional(departmentHeadName);
        }

        if (canManageOthers && TryReadDateTimeOffset(request, "departmentHeadAssignedAt", out var departmentHeadAssignedAt))
        {
            targetUser.DepartmentHeadAssignedAt = departmentHeadAssignedAt;
        }

        if ((canManageOthers || isDeptHeadDelegatedAccessUpdate) && TryReadString(request, "deptHeadAccessMode", out var deptHeadAccessMode))
        {
            targetUser.DeptHeadAccessMode = NormalizeDeptHeadAccessMode(deptHeadAccessMode);
        }

        if ((canManageOthers || isDeptHeadDelegatedAccessUpdate) && TryReadBoolean(request, "deptHeadCanRename", out var deptHeadCanRename))
        {
            targetUser.DeptHeadCanRename = deptHeadCanRename;
        }

        if ((canManageOthers || isDeptHeadDelegatedAccessUpdate) && TryReadBoolean(request, "deptHeadCanDelete", out var deptHeadCanDelete))
        {
            targetUser.DeptHeadCanDelete = deptHeadCanDelete;
        }

        EnforceDelegatedArchivePermissionRules(targetUser);

        if (canManageOthers && TryReadDateTimeOffset(request, "suspendedAt", out var suspendedAt))
        {
            targetUser.SuspendedAt = suspendedAt;
        }

        var result = await userManager.UpdateAsync(targetUser);
        if (!result.Succeeded)
        {
            return BadRequest(new { message = result.Errors.FirstOrDefault()?.Description ?? "Failed to update user." });
        }

        if (canManageOthers)
        {
            await EnsureRoleAssignmentAsync(targetUser, roleProvided ? requestedRole : null, orgRoleProvided ? requestedOrgRole : null);
        }

        return Ok(UserResponse.FromUser(targetUser));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        if (!RoleMapping.IsPrivileged(currentUser.Role))
        {
            return Forbid();
        }

        var user = await userManager.FindByIdAsync(id);
        if (user is null)
        {
            return NoContent();
        }

        var roles = await userManager.GetRolesAsync(user);
        if (roles.Count > 0)
        {
            await userManager.RemoveFromRolesAsync(user, roles);
        }

        var result = await userManager.DeleteAsync(user);
        if (!result.Succeeded)
        {
            return BadRequest(new { message = result.Errors.FirstOrDefault()?.Description ?? "Failed to delete user." });
        }

        return NoContent();
    }

    private static void ApplyMutableFields(ApplicationUser targetUser, UpsertUserRequest request)
    {
        targetUser.Name = request.Name?.Trim() ?? targetUser.Name;
        targetUser.Department = request.Department?.Trim() ?? targetUser.Department;
        targetUser.PhotoUrl = request.PhotoUrl?.Trim() ?? targetUser.PhotoUrl;
        targetUser.Role = ResolveStoredRole(request.Role, request.OrgRole);
        targetUser.OrgRole = ResolveStoredOrgRole(request.Role, request.OrgRole);
        targetUser.DepartmentHeadUserId = request.DepartmentHeadUserId is null ? targetUser.DepartmentHeadUserId : NormalizeOptional(request.DepartmentHeadUserId);
        targetUser.DepartmentHeadEmail = request.DepartmentHeadEmail is null ? targetUser.DepartmentHeadEmail : NormalizeEmailOptional(request.DepartmentHeadEmail);
        targetUser.DepartmentHeadName = request.DepartmentHeadName is null ? targetUser.DepartmentHeadName : NormalizeOptional(request.DepartmentHeadName);
        targetUser.DepartmentHeadAssignedAt = request.DepartmentHeadAssignedAt ?? targetUser.DepartmentHeadAssignedAt;
        targetUser.DeptHeadAccessMode = request.DeptHeadAccessMode is null ? targetUser.DeptHeadAccessMode : NormalizeDeptHeadAccessMode(request.DeptHeadAccessMode);
        targetUser.DeptHeadCanRename = request.DeptHeadCanRename ?? targetUser.DeptHeadCanRename;
        targetUser.DeptHeadCanDelete = request.DeptHeadCanDelete ?? targetUser.DeptHeadCanDelete;
        targetUser.SuspendedAt = request.SuspendedAt ?? targetUser.SuspendedAt;
        EnforceDelegatedArchivePermissionRules(targetUser);
    }

    private async Task EnsureRoleAssignmentAsync(ApplicationUser user, string? role, string? orgRole)
    {
        var targetIdentityRole = ResolveIdentityRole(role, orgRole);
        var existingRoles = await userManager.GetRolesAsync(user);
        var removable = existingRoles.Where(entry => entry != targetIdentityRole).ToArray();
        if (removable.Length > 0)
        {
            await userManager.RemoveFromRolesAsync(user, removable);
        }

        if (!existingRoles.Contains(targetIdentityRole))
        {
            await userManager.AddToRoleAsync(user, targetIdentityRole);
        }
    }

    private static string ResolveIdentityRole(string? role, string? orgRole)
    {
        if (role == FileFlowRoles.SuperAdmin)
        {
            return FileFlowRoles.SuperAdmin;
        }

        return orgRole == FileFlowRoles.Admin || role == FileFlowRoles.Admin
            ? FileFlowRoles.Admin
            : RoleMapping.NormalizeManagedTargetRole(orgRole ?? role);
    }

    private static string ResolveStoredRole(string? role, string? orgRole, string? existingRole = null, string? existingOrgRole = null)
    {
        if (role == FileFlowRoles.SuperAdmin || existingRole == FileFlowRoles.SuperAdmin)
        {
            return FileFlowRoles.SuperAdmin;
        }

        var targetOrgRole = orgRole ?? existingOrgRole ?? role;
        return targetOrgRole == FileFlowRoles.Admin || role == FileFlowRoles.Admin
            ? FileFlowRoles.Admin
            : RoleMapping.User;
    }

    private static string? ResolveStoredOrgRole(string? role, string? orgRole, string? existingRole = null, string? existingOrgRole = null)
    {
        if (role == FileFlowRoles.SuperAdmin || existingRole == FileFlowRoles.SuperAdmin)
        {
            return null;
        }

        var target = orgRole ?? existingOrgRole ?? role;
        if (target == FileFlowRoles.Admin || role == FileFlowRoles.Admin)
        {
            return null;
        }

        return RoleMapping.NormalizeManagedTargetRole(target);
    }

    private static string? NormalizeOptional(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrWhiteSpace(trimmed) ? null : trimmed;
    }

    private static string? NormalizeEmailOptional(string? value)
    {
        var trimmed = value?.Trim().ToLowerInvariant();
        return string.IsNullOrWhiteSpace(trimmed) ? null : trimmed;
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

    private static void EnforceDelegatedArchivePermissionRules(ApplicationUser targetUser)
    {
        if (targetUser.DeptHeadAccessMode != "uploader")
        {
            targetUser.DeptHeadAccessMode = "view_only";
            targetUser.DeptHeadCanRename = false;
            targetUser.DeptHeadCanDelete = false;
            return;
        }

        if (targetUser.DeptHeadCanDelete == true)
        {
            targetUser.DeptHeadCanRename = true;
        }

        if (targetUser.DeptHeadCanRename != true)
        {
            targetUser.DeptHeadCanRename = false;
            targetUser.DeptHeadCanDelete = false;
        }
    }

    private static bool CanDepartmentHeadManageDelegatedAccess(
        ApplicationUser currentUser,
        ApplicationUser targetUser,
        JsonElement request)
    {
        if (currentUser.OrgRole != FileFlowRoles.DepartmentHead)
        {
            return false;
        }

        if (request.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        var allowedProperties = new HashSet<string>(StringComparer.Ordinal)
        {
            "deptHeadAccessMode",
            "deptHeadCanRename",
            "deptHeadCanDelete"
        };
        var propertyNames = request.EnumerateObject().Select(property => property.Name).ToArray();
        if (propertyNames.Length == 0 || propertyNames.Any(propertyName => !allowedProperties.Contains(propertyName)))
        {
            return false;
        }

        if (targetUser.Role != RoleMapping.User || targetUser.OrgRole != FileFlowRoles.Employee)
        {
            return false;
        }

        var currentEmail = currentUser.Email?.Trim().ToLowerInvariant();
        var targetHeadEmail = targetUser.DepartmentHeadEmail?.Trim().ToLowerInvariant();

        return (!string.IsNullOrWhiteSpace(currentUser.Id) && currentUser.Id == targetUser.DepartmentHeadUserId)
            || (!string.IsNullOrWhiteSpace(currentEmail) && currentEmail == targetHeadEmail);
    }

    private static bool TryReadString(JsonElement element, string propertyName, out string? value)
    {
        value = null;
        if (!element.TryGetProperty(propertyName, out var property))
        {
            return false;
        }

        value = property.ValueKind == JsonValueKind.Null ? null : property.GetString();
        return true;
    }

    private static bool TryReadDateTimeOffset(JsonElement element, string propertyName, out DateTimeOffset? value)
    {
        value = null;
        if (!element.TryGetProperty(propertyName, out var property))
        {
            return false;
        }

        if (property.ValueKind == JsonValueKind.Null)
        {
            value = null;
            return true;
        }

        if (property.ValueKind == JsonValueKind.String && DateTimeOffset.TryParse(property.GetString(), out var parsed))
        {
            value = parsed;
            return true;
        }

        return false;
    }

    private static bool TryReadBoolean(JsonElement element, string propertyName, out bool? value)
    {
        value = null;
        if (!element.TryGetProperty(propertyName, out var property))
        {
            return false;
        }

        value = property.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            JsonValueKind.Null => null,
            _ => null
        };
        return property.ValueKind == JsonValueKind.True || property.ValueKind == JsonValueKind.False || property.ValueKind == JsonValueKind.Null;
    }
}
