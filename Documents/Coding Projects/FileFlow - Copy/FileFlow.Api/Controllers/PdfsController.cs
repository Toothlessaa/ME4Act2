using FileFlow.Api.Configuration;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using FileFlow.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/pdfs")]
public class PdfsController(
    IWebHostEnvironment environment,
    IOptions<StorageOptions> options,
    IPdfStampingService pdfStampingService,
    ISignatureAssetService signatureAssetService,
    IProcessedPdfAssetService processedPdfAssetService) : ControllerBase
{
    private readonly StorageOptions storageOptions = options.Value;

    [HttpPost("process")]
    [RequestSizeLimit(25_000_000)]
    public async Task<IActionResult> Process(IFormFile pdf, CancellationToken cancellationToken)
    {
        if (pdf is null || pdf.Length == 0)
        {
            return BadRequest(new { message = "Missing PDF file (field name: pdf)" });
        }

        if (!string.Equals(pdf.ContentType, "application/pdf", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(Path.GetExtension(pdf.FileName), ".pdf", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Only PDF files are allowed" });
        }

        var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (string.IsNullOrWhiteSpace(userId))
        {
            return Unauthorized();
        }

        var shouldStamp = ParseShouldStamp(Request.Form["shouldStamp"].ToString());
        var stampPlacement = ParseStampPlacement(Request.Form["stampPositionX"].ToString(), Request.Form["stampPositionY"].ToString());
        var stampScale = ParseStampScale(Request.Form["stampScale"].ToString());

        var tempInputPath = Path.Combine(GetSignedPdfRoot(), $"temp-{FileFlowIdGenerator.NewId()}.pdf");
        var originalBaseName = SanitizeBaseName(Path.GetFileNameWithoutExtension(pdf.FileName));
        var outputFileName = $"{originalBaseName}-{(shouldStamp ? "signed" : "original")}-{FileFlowIdGenerator.NewId()}.pdf";
        var outputPath = Path.Combine(GetSignedPdfRoot(), outputFileName);
        Directory.CreateDirectory(GetSignedPdfRoot());

        try
        {
            await using (var input = System.IO.File.Create(tempInputPath))
            {
                await pdf.CopyToAsync(input, cancellationToken);
            }

            if (shouldStamp)
            {
                var signaturePath = await signatureAssetService.GetSignaturePathAsync(userId, cancellationToken);
                if (string.IsNullOrWhiteSpace(signaturePath))
                {
                    return StatusCode(409, new { message = "Signature required. Register your signature before stamping.", code = "SIGNATURE_REQUIRED" });
                }

                await pdfStampingService.StampLastPageAsync(
                    tempInputPath,
                    signaturePath,
                    outputPath,
                    40,
                    40,
                    stampPlacement?.Left,
                    stampPlacement?.Top,
                    stampScale,
                    cancellationToken);
            }
            else
            {
                System.IO.File.Copy(tempInputPath, outputPath, overwrite: true);
            }

            await processedPdfAssetService.SaveAsync(new ProcessedPdfAssetRecord
            {
                FileName = outputFileName,
                UserId = userId,
                Stamped = shouldStamp,
                SourceFileName = pdf.FileName,
                CreatedAt = DateTimeOffset.UtcNow
            }, cancellationToken);

            Response.Headers.Append("X-Stored-File-Name", outputFileName);
            Response.Headers.Append("X-Stamped", shouldStamp.ToString().ToLowerInvariant());
            return PhysicalFile(outputPath, "application/pdf", outputFileName);
        }
        finally
        {
            if (System.IO.File.Exists(tempInputPath))
            {
                System.IO.File.Delete(tempInputPath);
            }
        }
    }

    [HttpGet("stored/{fileName}")]
    public async Task<IActionResult> DownloadStored(string fileName, CancellationToken cancellationToken)
    {
        var requestedName = Path.GetFileName(fileName);
        var record = await processedPdfAssetService.GetByFileNameAsync(requestedName, cancellationToken);
        if (record is null)
        {
            return NotFound(new { message = "Stored PDF metadata not found" });
        }

        var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (!string.Equals(record.UserId, userId, StringComparison.Ordinal))
        {
            return Forbid();
        }

        var path = Path.Combine(GetSignedPdfRoot(), requestedName);
        if (!System.IO.File.Exists(path))
        {
            return NotFound(new { message = "Stored PDF not found" });
        }

        return PhysicalFile(path, "application/pdf", requestedName);
    }

    private string GetSignedPdfRoot()
    {
        var root = Path.IsPathRooted(storageOptions.RootPath)
            ? storageOptions.RootPath
            : Path.Combine(environment.ContentRootPath, storageOptions.RootPath);
        return Path.Combine(root, storageOptions.SignedPdfsFolder);
    }

    private static bool ParseShouldStamp(string? value)
    {
        var normalized = (value ?? string.Empty).Trim().ToLowerInvariant();
        return normalized is "true" or "1" or "yes" or "on";
    }

    private static (double Left, double Top)? ParseStampPlacement(string? leftValue, string? topValue)
    {
        var leftProvided = !string.IsNullOrWhiteSpace(leftValue);
        var topProvided = !string.IsNullOrWhiteSpace(topValue);
        if (!leftProvided && !topProvided)
        {
            return null;
        }

        if (!leftProvided || !topProvided ||
            !double.TryParse(leftValue, out var left) ||
            !double.TryParse(topValue, out var top) ||
            left < 0 || left > 1 || top < 0 || top > 1)
        {
            throw new BadHttpRequestException("Invalid stamp position. stampPositionX and stampPositionY must be numbers between 0 and 1.");
        }

        return (left, top);
    }

    private static double? ParseStampScale(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (!double.TryParse(value, out var scale) || scale < 0.5 || scale > 2)
        {
            throw new BadHttpRequestException("Invalid stamp scale. stampScale must be a number between 0.5 and 2.");
        }

        return scale;
    }

    private static string SanitizeBaseName(string value)
    {
        var cleaned = string.Concat(value.Select(character => Path.GetInvalidFileNameChars().Contains(character) ? '-' : character));
        return string.IsNullOrWhiteSpace(cleaned) ? "document" : cleaned.Trim();
    }
}
