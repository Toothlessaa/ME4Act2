using FileFlow.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/signatures")]
public class SignaturesController(ISignatureAssetService signatureAssetService) : ControllerBase
{
    [HttpGet("me")]
    public async Task<IActionResult> GetMine(CancellationToken cancellationToken)
    {
        var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (string.IsNullOrWhiteSpace(userId))
        {
            return Unauthorized();
        }

        return Ok(await signatureAssetService.GetStatusAsync(userId, cancellationToken));
    }

    [HttpPost("register")]
    [RequestSizeLimit(3_000_000)]
    public async Task<IActionResult> Register(IFormFile signature, CancellationToken cancellationToken)
    {
        if (signature is null || signature.Length == 0)
        {
            return BadRequest(new { message = "Missing signature file (field name: signature)" });
        }

        if (!string.Equals(signature.ContentType, "image/png", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(Path.GetExtension(signature.FileName), ".png", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Only PNG signature images are allowed" });
        }

        var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (string.IsNullOrWhiteSpace(userId))
        {
            return Unauthorized();
        }

        await using var stream = signature.OpenReadStream();
        var saved = await signatureAssetService.SaveAsync(userId, stream, cancellationToken);
        return StatusCode(201, new
        {
            message = "Signature registered successfully",
            signatureKey = saved.Key,
            signatureUrl = saved.Url
        });
    }
}
