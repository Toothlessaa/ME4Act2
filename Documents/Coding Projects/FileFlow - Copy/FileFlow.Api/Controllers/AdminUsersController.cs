using FileFlow.Api.DTOs.Admin;
using FileFlow.Api.Models;
using FileFlow.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace FileFlow.Api.Controllers;

[ApiController]
[Route("api/admin/users")]
[Authorize]
public class AdminUsersController(
    UserManager<ApplicationUser> userManager,
    IAdminUserProvisioningService provisioningService) : ControllerBase
{
    [HttpPost("provision")]
    public async Task<ActionResult<ProvisionUserResponse>> Provision(ProvisionUserRequest request, CancellationToken cancellationToken)
    {
        var actingUser = await userManager.GetUserAsync(User);
        if (actingUser is null)
        {
            return Unauthorized();
        }

        try
        {
            var response = await provisioningService.ProvisionAsync(actingUser, request, cancellationToken);
            return Ok(response);
        }
        catch (InvalidOperationException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
    }
}
