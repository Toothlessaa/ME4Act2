using FileFlow.Api.Data;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/activityLogs")]
[Route("activityLogs")]
public class ActivityLogsController(ApplicationDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<ActivityLog>>> List(
        [FromQuery(Name = "_limit")] int? limit,
        CancellationToken cancellationToken)
    {
        var query = dbContext.ActivityLogs
            .AsNoTracking()
            .OrderByDescending(entry => entry.Timestamp)
            .AsQueryable();

        if (limit is > 0)
        {
            query = query.Take(limit.Value);
        }

        var logs = await query.ToListAsync(cancellationToken);
        return Ok(logs);
    }

    [HttpPost]
    public async Task<ActionResult<ActivityLog>> Create(ActivityLog request, CancellationToken cancellationToken)
    {
        request.Id = string.IsNullOrWhiteSpace(request.Id) ? Infrastructure.FileFlowIdGenerator.NewId() : request.Id;
        request.Timestamp = request.Timestamp == default ? DateTimeOffset.UtcNow : request.Timestamp;

        dbContext.ActivityLogs.Add(request);
        await dbContext.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(List), new { id = request.Id }, request);
    }
}
