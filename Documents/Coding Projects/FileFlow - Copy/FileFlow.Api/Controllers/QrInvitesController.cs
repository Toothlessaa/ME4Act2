using FileFlow.Api.Data;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/qrInvites")]
[Route("qrInvites")]
public class QrInvitesController(ApplicationDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<QrInvite>>> List(CancellationToken cancellationToken)
    {
        var invites = await dbContext.QrInvites
            .AsNoTracking()
            .OrderByDescending(entry => entry.CreatedAt)
            .ToListAsync(cancellationToken);
        return Ok(invites);
    }

    [HttpPost]
    public async Task<ActionResult<QrInvite>> Create(QrInvite request, CancellationToken cancellationToken)
    {
        request.Id = string.IsNullOrWhiteSpace(request.Id) ? Infrastructure.FileFlowIdGenerator.NewId() : request.Id;
        request.CreatedAt = request.CreatedAt == default ? DateTimeOffset.UtcNow : request.CreatedAt;
        dbContext.QrInvites.Add(request);
        await dbContext.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(List), new { id = request.Id }, request);
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<QrInvite>> Update(string id, QrInvite request, CancellationToken cancellationToken)
    {
        var invite = await dbContext.QrInvites.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (invite is null)
        {
            return NotFound();
        }

        invite.RevokedAt = request.RevokedAt ?? invite.RevokedAt;
        invite.RedeemedAt = request.RedeemedAt ?? invite.RedeemedAt;
        invite.RedeemedBy = string.IsNullOrWhiteSpace(request.RedeemedBy) ? invite.RedeemedBy : request.RedeemedBy;
        invite.LastRedeemedAt = request.LastRedeemedAt ?? invite.LastRedeemedAt;
        invite.RedeemCount = request.RedeemCount == default ? invite.RedeemCount : request.RedeemCount;
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(invite);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id, CancellationToken cancellationToken)
    {
        var invite = await dbContext.QrInvites.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (invite is null)
        {
            return NoContent();
        }

        dbContext.QrInvites.Remove(invite);
        await dbContext.SaveChangesAsync(cancellationToken);
        return NoContent();
    }
}
