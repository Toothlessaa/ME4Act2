using FileFlow.Api.Data;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/shareLinks")]
[Route("shareLinks")]
public class ShareLinksController(ApplicationDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<ShareLink>>> List(CancellationToken cancellationToken)
    {
        var links = await dbContext.ShareLinks
            .AsNoTracking()
            .OrderByDescending(entry => entry.CreatedAt)
            .ToListAsync(cancellationToken);
        return Ok(links);
    }

    [HttpPost]
    public async Task<ActionResult<ShareLink>> Create(ShareLink request, CancellationToken cancellationToken)
    {
        request.Id = string.IsNullOrWhiteSpace(request.Id) ? Infrastructure.FileFlowIdGenerator.NewId() : request.Id;
        request.CreatedAt = request.CreatedAt == default ? DateTimeOffset.UtcNow : request.CreatedAt;
        dbContext.ShareLinks.Add(request);
        await dbContext.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(List), new { id = request.Id }, request);
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<ShareLink>> Update(string id, ShareLink request, CancellationToken cancellationToken)
    {
        var link = await dbContext.ShareLinks.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (link is null)
        {
            return NotFound();
        }

        link.AllowDownload = request.AllowDownload;
        link.RequireSignIn = request.RequireSignIn;
        link.MaxViews = request.MaxViews;
        link.ViewCount = request.ViewCount == default ? link.ViewCount : request.ViewCount;
        link.ExpiresAt = request.ExpiresAt ?? link.ExpiresAt;
        link.LastAccessedAt = request.LastAccessedAt ?? link.LastAccessedAt;
        link.RevokedAt = request.RevokedAt ?? link.RevokedAt;
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(link);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id, CancellationToken cancellationToken)
    {
        var link = await dbContext.ShareLinks.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (link is null)
        {
            return NoContent();
        }

        dbContext.ShareLinks.Remove(link);
        await dbContext.SaveChangesAsync(cancellationToken);
        return NoContent();
    }
}
