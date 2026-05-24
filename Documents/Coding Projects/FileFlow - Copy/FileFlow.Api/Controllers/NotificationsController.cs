using System.Text.Json;
using FileFlow.Api.Data;
using FileFlow.Api.DTOs.Notifications;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/notifications")]
[Route("notifications")]
public class NotificationsController(
    ApplicationDbContext dbContext,
    UserManager<ApplicationUser> userManager) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<NotificationResponse>>> List(CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var query = dbContext.Notifications.AsNoTracking().AsQueryable();
        if (currentUser.Role != FileFlowRoles.SuperAdmin && currentUser.Role != FileFlowRoles.Admin)
        {
            var email = (currentUser.Email ?? string.Empty).Trim().ToLowerInvariant();
            query = query.Where(entry => entry.RecipientEmail == email);
        }

        var notifications = await query
            .OrderByDescending(entry => entry.CreatedAt)
            .Take(200)
            .ToListAsync(cancellationToken);

        return Ok(notifications.Select(NotificationResponse.FromModel));
    }

    [HttpPost]
    public async Task<ActionResult<NotificationResponse>> Create(NotificationResponse request, CancellationToken cancellationToken)
    {
        var notification = new Notification
        {
            Id = string.IsNullOrWhiteSpace(request.Id) ? FileFlowIdGenerator.NewId() : request.Id,
            RecipientEmail = request.RecipientEmail.Trim().ToLowerInvariant(),
            ActorEmail = string.IsNullOrWhiteSpace(request.ActorEmail) ? null : request.ActorEmail.Trim().ToLowerInvariant(),
            Type = request.Type,
            Title = request.Title,
            Message = request.Message,
            Read = request.Read,
            CreatedAt = request.CreatedAt == default ? DateTimeOffset.UtcNow : request.CreatedAt,
            ItemId = request.ItemId,
            ItemName = request.ItemName,
            MetadataJson = request.Metadata is null ? null : JsonSerializer.Serialize(request.Metadata)
        };

        dbContext.Notifications.Add(notification);
        await dbContext.SaveChangesAsync(cancellationToken);
        return CreatedAtAction(nameof(List), new { id = notification.Id }, NotificationResponse.FromModel(notification));
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<NotificationResponse>> Update(string id, NotificationResponse request, CancellationToken cancellationToken)
    {
        var notification = await dbContext.Notifications.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (notification is null)
        {
            return NotFound();
        }

        notification.Read = request.Read;
        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(NotificationResponse.FromModel(notification));
    }
}
