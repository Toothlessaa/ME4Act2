using FileFlow.Api.Data;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/departmentOptions")]
[Route("departmentOptions")]
public class DepartmentOptionsController(
    ApplicationDbContext dbContext,
    UserManager<ApplicationUser> userManager) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<DepartmentOption>>> List(CancellationToken cancellationToken)
    {
        var options = await dbContext.DepartmentOptions
            .AsNoTracking()
            .OrderBy(entry => entry.Name)
            .ToListAsync(cancellationToken);

        return Ok(options);
    }

    [HttpPost]
    public async Task<ActionResult<DepartmentOption>> Create(DepartmentOption request, CancellationToken cancellationToken)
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

        var name = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { message = "Department name is required." });
        }

        var existing = await dbContext.DepartmentOptions
            .AsNoTracking()
            .FirstOrDefaultAsync(entry => entry.Name == name, cancellationToken);
        if (existing is not null)
        {
            return Ok(existing);
        }

        var option = new DepartmentOption
        {
            Id = string.IsNullOrWhiteSpace(request.Id) ? Infrastructure.FileFlowIdGenerator.NewId() : request.Id,
            Name = name,
            CreatedAt = request.CreatedAt ?? DateTimeOffset.UtcNow,
            CreatedBy = string.IsNullOrWhiteSpace(request.CreatedBy) ? currentUser.Email : request.CreatedBy.Trim().ToLowerInvariant()
        };

        dbContext.DepartmentOptions.Add(option);
        await dbContext.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(List), new { id = option.Id }, option);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id, CancellationToken cancellationToken)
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

        var option = await dbContext.DepartmentOptions.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (option is null)
        {
            return NoContent();
        }

        dbContext.DepartmentOptions.Remove(option);
        await dbContext.SaveChangesAsync(cancellationToken);
        return NoContent();
    }
}
