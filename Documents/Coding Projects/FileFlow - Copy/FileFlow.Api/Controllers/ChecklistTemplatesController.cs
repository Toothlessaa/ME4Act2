using System.Text.Json;
using FileFlow.Api.Data;
using FileFlow.Api.DTOs.Checklists;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/checklistTemplates")]
[Route("checklistTemplates")]
public class ChecklistTemplatesController(
    ApplicationDbContext dbContext,
    UserManager<ApplicationUser> userManager) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<ChecklistTemplate>>> List(CancellationToken cancellationToken)
    {
        var templates = await dbContext.ChecklistTemplates
            .AsNoTracking()
            .Include(template => template.Items)
            .OrderBy(template => template.Name)
            .ToListAsync(cancellationToken);

        foreach (var template in templates)
        {
            template.Items = template.Items.OrderBy(item => item.SortOrder).ThenBy(item => item.Label).ToList();
        }

        return Ok(templates);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<ChecklistTemplate>> GetById(string id, CancellationToken cancellationToken)
    {
        var template = await dbContext.ChecklistTemplates
            .AsNoTracking()
            .Include(entry => entry.Items)
            .FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);

        if (template is null)
        {
            return NotFound();
        }

        template.Items = template.Items.OrderBy(item => item.SortOrder).ThenBy(item => item.Label).ToList();
        return Ok(template);
    }

    [HttpPost]
    public async Task<ActionResult<ChecklistTemplate>> Create(UpsertChecklistTemplateRequest request, CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        if (!CanManageTemplates(currentUser))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Only admin or super admin accounts can manage checklist templates."
            });
        }

        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Template name is required." });
        }

        if (request.Items.Count == 0)
        {
            return BadRequest(new { message = "Add at least one checklist item." });
        }

        var now = DateTimeOffset.UtcNow;
        var template = new ChecklistTemplate
        {
            Id = FileFlowIdGenerator.NewId(),
            Name = request.Name.Trim(),
            Description = NormalizeOptional(request.Description),
            WorkflowType = NormalizeWorkflowType(request.WorkflowType),
            DepartmentScope = NormalizeOptional(request.DepartmentScope),
            IsActive = request.IsActive ?? true,
            Version = 1,
            CreatedByEmail = NormalizeEmailOptional(currentUser.Email),
            CreatedAt = now,
            UpdatedAt = now,
            Items = BuildTemplateItems(request.Items)
        };

        dbContext.ChecklistTemplates.Add(template);
        await dbContext.SaveChangesAsync(cancellationToken);

        return CreatedAtAction(nameof(GetById), new { id = template.Id }, template);
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<ChecklistTemplate>> Update(
        string id,
        UpsertChecklistTemplateRequest request,
        CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        if (!CanManageTemplates(currentUser))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Only admin or super admin accounts can manage checklist templates."
            });
        }

        var template = await dbContext.ChecklistTemplates
            .Include(entry => entry.Items)
            .FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);

        if (template is null)
        {
            return NotFound();
        }

        if (!string.IsNullOrWhiteSpace(request.Name))
        {
            template.Name = request.Name.Trim();
        }

        if (request.Description is not null)
        {
            template.Description = NormalizeOptional(request.Description);
        }

        if (request.WorkflowType is not null)
        {
            template.WorkflowType = NormalizeWorkflowType(request.WorkflowType);
        }

        if (request.DepartmentScope is not null)
        {
            template.DepartmentScope = NormalizeOptional(request.DepartmentScope);
        }

        if (request.IsActive.HasValue)
        {
            template.IsActive = request.IsActive.Value;
        }

        if (request.Items.Count > 0)
        {
            dbContext.ChecklistTemplateItems.RemoveRange(template.Items);
            template.Items = BuildTemplateItems(request.Items);
            template.Version += 1;
        }

        template.UpdatedAt = DateTimeOffset.UtcNow;
        await dbContext.SaveChangesAsync(cancellationToken);
        template.Items = template.Items.OrderBy(item => item.SortOrder).ThenBy(item => item.Label).ToList();
        return Ok(template);
    }

    [HttpPost("{id}/assignments")]
    public async Task<ActionResult<IEnumerable<ChecklistAssignment>>> AssignTemplate(
        string id,
        AssignChecklistTemplateRequest request,
        CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        if (!CanManageTemplates(currentUser))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Only admin or super admin accounts can assign checklist templates."
            });
        }

        var template = await dbContext.ChecklistTemplates
            .Include(entry => entry.Items)
            .FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);

        if (template is null)
        {
            return NotFound();
        }

        if (!template.IsActive)
        {
            return BadRequest(new { message = "Only active templates can be assigned." });
        }

        var employeeIds = request.EmployeeUserIds
            .Select(entry => entry.Trim())
            .Where(entry => !string.IsNullOrWhiteSpace(entry))
            .Distinct(StringComparer.Ordinal)
            .ToArray();

        if (employeeIds.Length == 0)
        {
            return BadRequest(new { message = "Choose at least one employee." });
        }

        var employees = await dbContext.Users
            .Where(user => employeeIds.Contains(user.Id))
            .ToListAsync(cancellationToken);

        if (employees.Count != employeeIds.Length)
        {
            return BadRequest(new { message = "One or more selected employees could not be found." });
        }

        var invalidEmployees = employees.Where(user => !CanReceiveAssignment(user)).Select(user => user.Email).ToArray();
        if (invalidEmployees.Length > 0)
        {
            return BadRequest(new { message = $"Only employee accounts can receive checklists. Invalid: {string.Join(", ", invalidEmployees)}" });
        }

        var now = DateTimeOffset.UtcNow;
        var assignments = employees.Select(employee => new ChecklistAssignment
        {
            Id = FileFlowIdGenerator.NewId(),
            ChecklistTemplateId = template.Id,
            TemplateName = template.Name,
            TemplateVersion = template.Version,
            WorkflowType = template.WorkflowType,
            Status = "draft",
            EmployeeUserId = employee.Id,
            EmployeeEmail = NormalizeEmailOptional(employee.Email) ?? string.Empty,
            EmployeeName = employee.Name?.Trim() ?? employee.Email?.Trim() ?? "Employee",
            Department = employee.Department?.Trim(),
            DepartmentHeadUserId = NormalizeOptional(employee.DepartmentHeadUserId),
            DepartmentHeadEmail = NormalizeEmailOptional(employee.DepartmentHeadEmail),
            DepartmentHeadName = NormalizeOptional(employee.DepartmentHeadName),
            AssignedByEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
            AssignedAt = now,
            UpdatedAt = now,
            Items = template.Items
                .OrderBy(item => item.SortOrder)
                .ThenBy(item => item.Label)
                .Select(item => new ChecklistAssignmentItem
                {
                    Id = FileFlowIdGenerator.NewId(),
                    ChecklistTemplateItemId = item.Id,
                    Label = item.Label,
                    Instructions = item.Instructions,
                    IsRequired = item.IsRequired,
                    SortOrder = item.SortOrder,
                    Status = "pending",
                    UpdatedAt = now
                })
                .ToList()
        }).ToList();

        dbContext.ChecklistAssignments.AddRange(assignments);
        dbContext.ChecklistReviewDecisions.AddRange(assignments.Select(assignment => new ChecklistReviewDecision
        {
            Id = FileFlowIdGenerator.NewId(),
            ChecklistAssignmentId = assignment.Id,
            Stage = "assignment",
            Action = "assigned",
            ActorUserId = currentUser.Id,
            ActorEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
            Note = $"Assigned template {template.Name} (v{template.Version}).",
            CreatedAt = now
        }));

        await dbContext.SaveChangesAsync(cancellationToken);
        return Ok(assignments);
    }

    private static bool CanManageTemplates(ApplicationUser user)
    {
        var role = NormalizeToken(user.Role);
        var orgRole = NormalizeToken(user.OrgRole);
        return role == FileFlowRoles.SuperAdmin || role == FileFlowRoles.Admin || orgRole == FileFlowRoles.Admin;
    }

    private static bool CanReceiveAssignment(ApplicationUser user)
    {
        var role = NormalizeToken(user.Role);
        var orgRole = NormalizeToken(user.OrgRole);
        return role == RoleMapping.User && (string.IsNullOrWhiteSpace(orgRole) || orgRole == FileFlowRoles.Employee);
    }

    private static string NormalizeToken(string? value)
    {
        return value?.Trim().ToLowerInvariant() ?? string.Empty;
    }

    private static string NormalizeWorkflowType(string? value)
    {
        return string.Equals(value?.Trim(), "bac", StringComparison.OrdinalIgnoreCase) ? "bac" : "normal";
    }

    private static string? NormalizeOptional(string? value)
    {
        var normalized = value?.Trim();
        return string.IsNullOrWhiteSpace(normalized) ? null : normalized;
    }

    private static string? NormalizeEmailOptional(string? value)
    {
        var normalized = NormalizeOptional(value);
        return normalized?.ToLowerInvariant();
    }

    private static List<ChecklistTemplateItem> BuildTemplateItems(IEnumerable<UpsertChecklistTemplateItemRequest> items)
    {
        return items
            .Where(item => !string.IsNullOrWhiteSpace(item.Label))
            .OrderBy(item => item.SortOrder)
            .ThenBy(item => item.Label)
            .Select((item, index) => new ChecklistTemplateItem
            {
                Id = string.IsNullOrWhiteSpace(item.Id) ? FileFlowIdGenerator.NewId() : item.Id.Trim(),
                Label = item.Label!.Trim(),
                Instructions = NormalizeOptional(item.Instructions),
                IsRequired = item.IsRequired,
                SortOrder = item.SortOrder == 0 ? index + 1 : item.SortOrder,
                AllowedFileTypesJson = JsonSerializer.Serialize(item.AllowedFileTypes
                    .Select(entry => entry.Trim())
                    .Where(entry => !string.IsNullOrWhiteSpace(entry))
                    .Distinct(StringComparer.OrdinalIgnoreCase))
            })
            .ToList();
    }
}
