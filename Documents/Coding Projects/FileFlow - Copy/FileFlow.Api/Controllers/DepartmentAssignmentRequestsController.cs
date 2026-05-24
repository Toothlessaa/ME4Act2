using FileFlow.Api.Data;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/departmentAssignmentRequests")]
[Route("departmentAssignmentRequests")]
public class DepartmentAssignmentRequestsController(ApplicationDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<DepartmentAssignmentRequest>>> List(CancellationToken cancellationToken)
    {
        var requests = await dbContext.DepartmentAssignmentRequests
            .AsNoTracking()
            .OrderByDescending(entry => entry.CreatedAt)
            .ToListAsync(cancellationToken);
        return Ok(requests);
    }

    [HttpPost]
    public async Task<ActionResult<DepartmentAssignmentRequest>> Create(DepartmentAssignmentRequest request, CancellationToken cancellationToken)
    {
        request.Id = string.IsNullOrWhiteSpace(request.Id) ? Infrastructure.FileFlowIdGenerator.NewId() : request.Id;
        request.CreatedAt = request.CreatedAt == default ? DateTimeOffset.UtcNow : request.CreatedAt;
        request.UpdatedAt = request.UpdatedAt == default ? request.CreatedAt : request.UpdatedAt;
        dbContext.DepartmentAssignmentRequests.Add(request);
        await dbContext.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(List), new { id = request.Id }, request);
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<DepartmentAssignmentRequest>> Update(string id, DepartmentAssignmentRequest request, CancellationToken cancellationToken)
    {
        var existing = await dbContext.DepartmentAssignmentRequests.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (existing is null)
        {
            return NotFound();
        }

        existing.Status = string.IsNullOrWhiteSpace(request.Status) ? existing.Status : request.Status;
        existing.UpdatedAt = request.UpdatedAt == default ? DateTimeOffset.UtcNow : request.UpdatedAt;
        existing.DecidedAt = request.DecidedAt ?? existing.DecidedAt;
        existing.DecidedByUserId = string.IsNullOrWhiteSpace(request.DecidedByUserId) ? existing.DecidedByUserId : request.DecidedByUserId;
        existing.DecidedByEmail = string.IsNullOrWhiteSpace(request.DecidedByEmail) ? existing.DecidedByEmail : request.DecidedByEmail;
        existing.DecisionNote = request.DecisionNote ?? existing.DecisionNote;
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(existing);
    }
}
