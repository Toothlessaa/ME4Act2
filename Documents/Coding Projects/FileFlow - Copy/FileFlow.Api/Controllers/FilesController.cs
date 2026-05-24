using FileFlow.Api.DTOs.Files;
using FileFlow.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/files")]
public class FilesController(IFileStorageService fileStorageService) : ControllerBase
{
    [HttpPost("upload")]
    [RequestSizeLimit(100_000_000)]
    public async Task<ActionResult<FileUploadResponse>> Upload(IFormFile file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new { message = "File is required." });
        }

        var result = await fileStorageService.SaveAsync(file, cancellationToken);
        return Ok(result);
    }

    [HttpGet("download/{fileName}")]
    [AllowAnonymous]
    public IActionResult Download(string fileName)
    {
        if (!fileStorageService.Exists(fileName))
        {
            return NotFound();
        }

        var path = fileStorageService.GetPhysicalPath(fileName);
        return PhysicalFile(path, "application/octet-stream", fileName);
    }

    [HttpDelete("{fileName}")]
    public IActionResult Delete(string fileName)
    {
        fileStorageService.Delete(fileName);
        return NoContent();
    }
}
