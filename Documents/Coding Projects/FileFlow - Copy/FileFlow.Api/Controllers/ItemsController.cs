using System.Security.Claims;
using System.Text.Json;
using FileFlow.Api.Data;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/items")]
[Route("items")]
public class ItemsController(ApplicationDbContext dbContext) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<Item>>> List(
        [FromQuery] string? owner,
        [FromQuery] string? department,
        [FromQuery] string? type,
        [FromQuery] string? parentId,
        [FromQuery] string? deletedAt,
        [FromQuery] string? search,
        [FromQuery] bool includeDeleted = false,
        [FromQuery] string? sort = null,
        [FromQuery(Name = "_sort")] string? jsonSort = null,
        [FromQuery] bool desc = true,
        [FromQuery(Name = "_order")] string? order = null,
        [FromQuery(Name = "_limit")] int? limit = null,
        CancellationToken cancellationToken = default)
    {
        var query = dbContext.Items.AsNoTracking().AsQueryable();

        var deletedFilter = deletedAt?.Trim().ToLowerInvariant();
        if (deletedFilter == "is.null")
        {
            query = query.Where(item => item.DeletedAt == null);
        }
        else if (deletedFilter == "not.is.null")
        {
            query = query.Where(item => item.DeletedAt != null);
        }
        else if (!includeDeleted)
        {
            query = query.Where(item => item.DeletedAt == null);
        }

        if (!string.IsNullOrWhiteSpace(parentId))
        {
            if (string.Equals(parentId, "is.null", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(item => item.ParentId == null);
            }
            else
            {
                var normalizedParentId = parentId.StartsWith("eq.", StringComparison.OrdinalIgnoreCase)
                    ? parentId[3..]
                    : parentId;
                query = query.Where(item => item.ParentId == normalizedParentId);
            }
        }

        if (!string.IsNullOrWhiteSpace(owner))
        {
            query = query.Where(item => item.Owner == owner);
        }

        if (!string.IsNullOrWhiteSpace(department))
        {
            query = query.Where(item => item.Department == department);
        }

        if (!string.IsNullOrWhiteSpace(type))
        {
            query = query.Where(item => item.Type == type);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(item =>
                item.Name.Contains(term) ||
                (item.Description != null && item.Description.Contains(term)) ||
                (item.ProjectName != null && item.ProjectName.Contains(term)) ||
                (item.SupplierContractor != null && item.SupplierContractor.Contains(term)));
        }

        var effectiveSort = string.IsNullOrWhiteSpace(jsonSort) ? sort : jsonSort;
        var descending = string.Equals(order, "asc", StringComparison.OrdinalIgnoreCase) ? false : desc;

        query = (effectiveSort?.ToLowerInvariant(), descending) switch
        {
            ("name", false) => query.OrderBy(item => item.Name),
            ("name", true) => query.OrderByDescending(item => item.Name),
            ("createdat", false) => query.OrderBy(item => item.CreatedAt),
            ("createdat", true) => query.OrderByDescending(item => item.CreatedAt),
            ("modifiedat", false) => query.OrderBy(item => item.ModifiedAt),
            ("modifiedat", true) => query.OrderByDescending(item => item.ModifiedAt),
            (_, false) => query.OrderBy(item => item.UploadedAt),
            _ => query.OrderByDescending(item => item.UploadedAt)
        };

        var items = await query
            .Take(limit is > 0 ? Math.Min(limit.Value, 500) : 500)
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<Item>> GetById(string id, CancellationToken cancellationToken)
    {
        var item = await dbContext.Items.AsNoTracking().FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        return item is null ? NotFound() : Ok(item);
    }

    [HttpPost]
    public async Task<ActionResult<Item>> Create(Item request, CancellationToken cancellationToken)
    {
        if (await IsSuspendedAsync(cancellationToken))
        {
            return Forbid();
        }

        if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Type))
        {
            return BadRequest(new { message = "Name and type are required." });
        }

        var currentUserId = CurrentUserId();
        if (string.IsNullOrWhiteSpace(request.Owner) && string.IsNullOrWhiteSpace(currentUserId))
        {
            return Unauthorized();
        }

        request.Id = string.IsNullOrWhiteSpace(request.Id) ? FileFlowIdGenerator.NewId() : request.Id;
        request.Owner = string.IsNullOrWhiteSpace(request.Owner) ? currentUserId! : request.Owner;
        request.CreatedAt ??= DateTimeOffset.UtcNow;
        request.ModifiedAt ??= request.CreatedAt;
        request.UploadedAt = request.UploadedAt == default ? DateTimeOffset.UtcNow : request.UploadedAt;

        dbContext.Items.Add(request);
        await dbContext.SaveChangesAsync(cancellationToken);

        return CreatedAtAction(nameof(GetById), new { id = request.Id }, request);
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<Item>> Update(string id, JsonElement request, CancellationToken cancellationToken)
    {
        if (await IsSuspendedAsync(cancellationToken))
        {
            return Forbid();
        }

        var item = await dbContext.Items.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (item is null)
        {
            return NotFound();
        }

        if (request.TryGetProperty("parentId", out var parentIdElement))
        {
            item.ParentId = ReadNullableString(parentIdElement);
        }

        if (TryReadNonEmptyString(request, "name", out var name))
        {
            item.Name = name;
        }

        if (request.TryGetProperty("description", out var descriptionElement))
        {
            item.Description = ReadNullableString(descriptionElement);
        }

        if (TryReadNonEmptyString(request, "type", out var type))
        {
            item.Type = type;
        }

        if (request.TryGetProperty("department", out var departmentElement))
        {
            item.Department = ReadNullableString(departmentElement);
        }

        if (request.TryGetProperty("sharedWithJson", out var sharedWithJsonElement))
        {
            var sharedWithJson = ReadNullableString(sharedWithJsonElement);
            if (!string.IsNullOrWhiteSpace(sharedWithJson))
            {
                item.SharedWithJson = sharedWithJson;
            }
        }

        if (request.TryGetProperty("starred", out var starredElement) && starredElement.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            item.Starred = starredElement.GetBoolean();
        }

        if (request.TryGetProperty("deletedAt", out var deletedAtElement))
        {
            item.DeletedAt = ReadNullableDateTimeOffset(deletedAtElement);
        }

        if (request.TryGetProperty("mimeType", out var mimeTypeElement))
        {
            item.MimeType = ReadNullableString(mimeTypeElement);
        }

        if (request.TryGetProperty("size", out var sizeElement) && sizeElement.ValueKind == JsonValueKind.Number && sizeElement.TryGetDouble(out var size))
        {
            item.Size = size;
        }

        if (request.TryGetProperty("extension", out var extensionElement))
        {
            item.Extension = ReadNullableString(extensionElement);
        }

        if (request.TryGetProperty("previewUri", out var previewUriElement))
        {
            item.PreviewUri = ReadNullableString(previewUriElement);
        }

        if (TryReadNonEmptyString(request, "uploadCategory", out var uploadCategory))
        {
            item.UploadCategory = uploadCategory;
        }

        if (request.TryGetProperty("storagePath", out var storagePathElement))
        {
            item.StoragePath = ReadNullableString(storagePathElement);
        }

        if (request.TryGetProperty("archiveRoot", out var archiveRootElement))
        {
            item.ArchiveRoot = ReadNullableString(archiveRootElement);
        }

        if (request.TryGetProperty("documentYear", out var documentYearElement) && documentYearElement.ValueKind == JsonValueKind.Number && documentYearElement.TryGetInt32(out var documentYear))
        {
            item.DocumentYear = documentYear;
        }

        if (request.TryGetProperty("procurementType", out var procurementTypeElement))
        {
            item.ProcurementType = ReadNullableString(procurementTypeElement);
        }

        if (request.TryGetProperty("projectName", out var projectNameElement))
        {
            item.ProjectName = ReadNullableString(projectNameElement);
        }

        if (request.TryGetProperty("documentType", out var documentTypeElement))
        {
            item.DocumentType = ReadNullableString(documentTypeElement);
        }

        if (request.TryGetProperty("bacResolutionNumber", out var bacResolutionNumberElement))
        {
            item.BacResolutionNumber = ReadNullableString(bacResolutionNumberElement);
        }

        if (request.TryGetProperty("supplierContractor", out var supplierContractorElement))
        {
            item.SupplierContractor = ReadNullableString(supplierContractorElement);
        }

        if (request.TryGetProperty("documentDate", out var documentDateElement))
        {
            item.DocumentDate = ReadNullableDateOnly(documentDateElement);
        }
        item.ModifiedAt = DateTimeOffset.UtcNow;

        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(item);
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> SoftDelete(
        string id,
        [FromQuery] bool hard = false,
        CancellationToken cancellationToken = default)
    {
        if (await IsSuspendedAsync(cancellationToken))
        {
            return Forbid();
        }

        var item = await dbContext.Items.FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (item is null)
        {
            return NotFound();
        }

        if (hard)
        {
            if (item.DeletedAt is null)
            {
                return BadRequest(new { message = "Item must be in bin before permanent delete." });
            }

            dbContext.Items.Remove(item);
            await dbContext.SaveChangesAsync(cancellationToken);
            return NoContent();
        }

        if (item.DeletedAt is null)
        {
            item.DeletedAt = DateTimeOffset.UtcNow;
            item.ModifiedAt = DateTimeOffset.UtcNow;
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        return NoContent();
    }

    private string? CurrentUserId() => User.FindFirstValue(ClaimTypes.NameIdentifier);

    private async Task<bool> IsSuspendedAsync(CancellationToken cancellationToken)
    {
        var currentUserId = CurrentUserId();
        if (string.IsNullOrWhiteSpace(currentUserId))
        {
            return false;
        }

        return await dbContext.Users
            .AsNoTracking()
            .Where(user => user.Id == currentUserId)
            .Select(user => user.SuspendedAt != null)
            .FirstOrDefaultAsync(cancellationToken);
    }

    private static bool TryReadNonEmptyString(JsonElement element, string propertyName, out string value)
    {
        value = string.Empty;
        if (!element.TryGetProperty(propertyName, out var property) || property.ValueKind != JsonValueKind.String)
        {
            return false;
        }

        var raw = property.GetString()?.Trim();
        if (string.IsNullOrWhiteSpace(raw))
        {
            return false;
        }

        value = raw;
        return true;
    }

    private static string? ReadNullableString(JsonElement element)
    {
        return element.ValueKind switch
        {
            JsonValueKind.Null => null,
            JsonValueKind.String => element.GetString(),
            _ => null
        };
    }

    private static DateTimeOffset? ReadNullableDateTimeOffset(JsonElement element)
    {
        if (element.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        if (element.ValueKind == JsonValueKind.String && DateTimeOffset.TryParse(element.GetString(), out var value))
        {
            return value;
        }

        return null;
    }

    private static DateOnly? ReadNullableDateOnly(JsonElement element)
    {
        if (element.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        if (element.ValueKind == JsonValueKind.String && DateOnly.TryParse(element.GetString(), out var value))
        {
            return value;
        }

        return null;
    }
}
