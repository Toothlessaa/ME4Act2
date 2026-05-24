using FileFlow.Api.Data;
using FileFlow.Api.DTOs.Checklists;
using FileFlow.Api.Infrastructure;
using FileFlow.Api.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.IO;
using System.Security.Claims;

namespace FileFlow.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/checklistAssignments")]
[Route("checklistAssignments")]
public class ChecklistAssignmentsController(
    ApplicationDbContext dbContext,
    UserManager<ApplicationUser> userManager) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<ChecklistAssignment>>> List(
        [FromQuery] string? status,
        [FromQuery] string? workflowType,
        [FromQuery] string? employeeUserId,
        [FromQuery] string? templateId,
        [FromQuery] bool mine,
        CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var query = BuildAssignmentQuery();
        if (mine)
        {
            var currentEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty;
            query = query.Where(entry =>
                entry.EmployeeUserId == currentUser.Id ||
                (!string.IsNullOrWhiteSpace(currentEmail) && entry.EmployeeEmail == currentEmail));
        }
        else
        {
            query = ApplyVisibilityScope(query, currentUser);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(entry => entry.Status == status.Trim());
        }

        if (!string.IsNullOrWhiteSpace(workflowType))
        {
            query = query.Where(entry => entry.WorkflowType == NormalizeWorkflowType(workflowType));
        }

        if (!string.IsNullOrWhiteSpace(employeeUserId))
        {
            query = query.Where(entry => entry.EmployeeUserId == employeeUserId.Trim());
        }

        if (!string.IsNullOrWhiteSpace(templateId))
        {
            query = query.Where(entry => entry.ChecklistTemplateId == templateId.Trim());
        }

        var assignments = await query
            .OrderByDescending(entry => entry.UpdatedAt)
            .ThenByDescending(entry => entry.AssignedAt)
            .ToListAsync(cancellationToken);

        NormalizeAssignmentCollections(assignments);
        return Ok(assignments);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<ChecklistAssignment>> GetById(string id, CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var assignment = await BuildAssignmentQuery().FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (assignment is null)
        {
            return NotFound();
        }

        if (!CanViewAssignment(currentUser, assignment))
        {
            return Forbid();
        }

        NormalizeAssignmentCollections([assignment]);
        return Ok(assignment);
    }

    [HttpPost("{assignmentId}/items/{itemId}/files")]
    public async Task<ActionResult<ChecklistAssignment>> AttachFile(
        string assignmentId,
        string itemId,
        AttachChecklistAssignmentFileRequest request,
        CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var assignment = await BuildAssignmentQuery(tracked: true).FirstOrDefaultAsync(entry => entry.Id == assignmentId, cancellationToken);
        if (assignment is null)
        {
            return NotFound();
        }

        if (!CanEditAssignmentAsEmployee(currentUser, assignment) && !IsPrivileged(currentUser))
        {
            return Forbid();
        }

        var assignmentItem = assignment.Items.FirstOrDefault(entry => entry.Id == itemId);
        if (assignmentItem is null)
        {
            return NotFound(new { message = "Checklist item was not found." });
        }

        if (assignmentItem.Status == "approved")
        {
            return BadRequest(new { message = "Approved checklist items are locked. Only rejected items can be changed." });
        }

        var fileItemId = request.FileItemId?.Trim();
        if (string.IsNullOrWhiteSpace(fileItemId))
        {
            return BadRequest(new { message = "File item id is required." });
        }

        var linkedFile = await dbContext.Items.AsNoTracking().FirstOrDefaultAsync(entry => entry.Id == fileItemId, cancellationToken);
        if (linkedFile is null)
        {
            return BadRequest(new { message = "The selected uploaded file could not be found." });
        }

        var now = DateTimeOffset.UtcNow;
        assignmentItem.Files.Add(new ChecklistAssignmentItemFile
        {
            Id = FileFlowIdGenerator.NewId(),
            ChecklistAssignmentItemId = assignmentItem.Id,
            FileItemId = linkedFile.Id,
            FileName = string.IsNullOrWhiteSpace(request.FileName) ? linkedFile.Name : request.FileName.Trim(),
            UploadedByEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
            UploadedAt = now
        });

        assignmentItem.Status = "uploaded";
        assignmentItem.RevisionNote = null;
        assignmentItem.ApprovedAt = null;
        assignmentItem.ApprovedByEmail = null;
        assignmentItem.UpdatedAt = now;
        assignment.UpdatedAt = now;

        await dbContext.SaveChangesAsync(cancellationToken);
        NormalizeAssignmentCollections([assignment]);
        return Ok(assignment);
    }

    [HttpPost("{id}/submit")]
    public async Task<ActionResult<ChecklistAssignment>> Submit(string id, CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var assignment = await BuildAssignmentQuery(tracked: true).FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (assignment is null)
        {
            return NotFound();
        }

        if (!CanEditAssignmentAsEmployee(currentUser, assignment) && !IsPrivileged(currentUser))
        {
            return Forbid();
        }

        if (assignment.Status != "draft" && assignment.Status != "needs_revision")
        {
            return BadRequest(new { message = "Only draft or returned checklists can be submitted." });
        }

        var missingItems = assignment.Items
            .Where(item => item.IsRequired && item.Files.Count == 0)
            .Select(item => item.Label)
            .ToArray();
        if (missingItems.Length > 0)
        {
            return BadRequest(new { message = $"Upload all required files before submitting. Missing: {string.Join(", ", missingItems)}" });
        }

        var stillRejectedItems = assignment.Items.Where(item => item.Status == "needs_revision").Select(item => item.Label).ToArray();
        if (stillRejectedItems.Length > 0)
        {
            return BadRequest(new { message = $"Re-upload the rejected items before submitting again. Pending revision: {string.Join(", ", stillRejectedItems)}" });
        }

        var now = DateTimeOffset.UtcNow;
        assignment.Status = "submitted";
        assignment.SubmittedAt = now;
        assignment.UpdatedAt = now;

        dbContext.ChecklistReviewDecisions.Add(new ChecklistReviewDecision
        {
            Id = FileFlowIdGenerator.NewId(),
            ChecklistAssignmentId = assignment.Id,
            Stage = "employee",
            Action = "submitted",
            ActorUserId = currentUser.Id,
            ActorEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
            CreatedAt = now
        });

        await NotifyAsync(
            recipientEmail: assignment.DepartmentHeadEmail,
            actorEmail: currentUser.Email,
            type: "checklist_submitted",
            title: "Checklist submitted",
            message: $"{assignment.EmployeeName} submitted checklist {assignment.TemplateName}.",
            metadata: new Dictionary<string, string?>
            {
                ["checklistAssignmentId"] = assignment.Id,
                ["workflowType"] = assignment.WorkflowType
            },
            cancellationToken: cancellationToken);

        await dbContext.SaveChangesAsync(cancellationToken);
        NormalizeAssignmentCollections([assignment]);
        return Ok(assignment);
    }

    [HttpPost("{id}/request-revision")]
    public async Task<ActionResult<ChecklistAssignment>> RequestRevision(
        string id,
        ChecklistAssignmentRevisionRequest request,
        CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var assignment = await BuildAssignmentQuery(tracked: true).FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (assignment is null)
        {
            return NotFound();
        }

        var stage = GetCurrentRevisionStage(assignment);
        var canRequestRevision = stage switch
        {
            "dept_head" => CanReviewAsDepartmentHead(currentUser, assignment) || IsPrivileged(currentUser),
            "bac" => CanReviewAsBacSecretariat(currentUser, assignment) || IsPrivileged(currentUser),
            _ => false
        };
        if (!canRequestRevision)
        {
            return Forbid();
        }

        var itemIds = request.ChecklistAssignmentItemIds
            .Select(entry => entry.Trim())
            .Where(entry => !string.IsNullOrWhiteSpace(entry))
            .Distinct(StringComparer.Ordinal)
            .ToArray();
        if (itemIds.Length == 0)
        {
            return BadRequest(new { message = "Select at least one checklist item to return for revision." });
        }

        var targetItems = assignment.Items.Where(item => itemIds.Contains(item.Id)).ToList();
        if (targetItems.Count != itemIds.Length)
        {
            return BadRequest(new { message = "One or more checklist items could not be found." });
        }

        var now = DateTimeOffset.UtcNow;
        foreach (var item in targetItems)
        {
            item.Status = "needs_revision";
            item.RevisionNote = NormalizeOptional(request.Note);
            item.ApprovedAt = null;
            item.ApprovedByEmail = null;
            item.UpdatedAt = now;
            dbContext.ChecklistReviewDecisions.Add(new ChecklistReviewDecision
            {
                Id = FileFlowIdGenerator.NewId(),
                ChecklistAssignmentId = assignment.Id,
                ChecklistAssignmentItemId = item.Id,
                Stage = stage,
                Action = "revision_requested",
                ActorUserId = currentUser.Id,
                ActorEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
                Note = NormalizeOptional(request.Note),
                CreatedAt = now
            });
        }

        assignment.Status = "needs_revision";
        assignment.LastReturnedAt = now;
        assignment.UpdatedAt = now;
        assignment.DeptHeadApprovedAt = null;
        assignment.DeptHeadApprovedByEmail = null;
        assignment.BacApprovedAt = null;
        assignment.BacApprovedByEmail = null;

        await NotifyAsync(
            recipientEmail: assignment.EmployeeEmail,
            actorEmail: currentUser.Email,
            type: "checklist_revision_requested",
            title: "Action required: checklist revision requested",
            message: BuildRevisionRequestedMessage(assignment.TemplateName, targetItems.Select(item => item.Label)),
            metadata: new Dictionary<string, string?>
            {
                ["checklistAssignmentId"] = assignment.Id,
                ["stage"] = stage,
                ["note"] = NormalizeOptional(request.Note),
                ["priority"] = "high",
                ["revisionItemCount"] = targetItems.Count.ToString(),
                ["revisionItemLabels"] = string.Join(", ", targetItems.Select(item => item.Label))
            },
            cancellationToken: cancellationToken);

        await dbContext.SaveChangesAsync(cancellationToken);
        NormalizeAssignmentCollections([assignment]);
        return Ok(assignment);
    }

    [HttpPost("{id}/dept-head-approve")]
    public async Task<ActionResult<ChecklistAssignment>> ApproveAsDepartmentHead(string id, CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var assignment = await BuildAssignmentQuery(tracked: true).FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (assignment is null)
        {
            return NotFound();
        }

        if (!CanReviewAsDepartmentHead(currentUser, assignment) && !IsPrivileged(currentUser))
        {
            return Forbid();
        }

        if (assignment.Status != "submitted")
        {
            return BadRequest(new { message = "Only submitted checklists can be approved by the department head." });
        }

        var invalidMessage = ValidateChecklistReadyForApproval(assignment);
        if (invalidMessage is not null)
        {
            return BadRequest(new { message = invalidMessage });
        }

        var now = DateTimeOffset.UtcNow;
        foreach (var item in assignment.Items.Where(item => item.Status != "approved"))
        {
            item.Status = "approved";
            item.RevisionNote = null;
            item.ApprovedAt = now;
            item.ApprovedByEmail = NormalizeEmailOptional(currentUser.Email);
            item.UpdatedAt = now;
        }

        assignment.DeptHeadApprovedAt = now;
        assignment.DeptHeadApprovedByEmail = NormalizeEmailOptional(currentUser.Email);
        assignment.Status = assignment.WorkflowType == "bac" ? "bac_pending" : "dept_head_approved";
        assignment.UpdatedAt = now;

        dbContext.ChecklistReviewDecisions.Add(new ChecklistReviewDecision
        {
            Id = FileFlowIdGenerator.NewId(),
            ChecklistAssignmentId = assignment.Id,
            Stage = "dept_head",
            Action = "approved",
            ActorUserId = currentUser.Id,
            ActorEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
            CreatedAt = now
        });

        if (assignment.WorkflowType == "bac")
        {
            var bacRecipients = await GetBacSecretariatEmailsAsync(cancellationToken);
            foreach (var recipient in bacRecipients)
            {
                await NotifyAsync(
                    recipient,
                    currentUser.Email,
                    "checklist_bac_pending",
                    "BAC checklist ready for final review",
                    $"{assignment.TemplateName} for {assignment.EmployeeName} is waiting for BAC review.",
                    new Dictionary<string, string?>
                    {
                        ["checklistAssignmentId"] = assignment.Id,
                        ["workflowType"] = assignment.WorkflowType
                    },
                    cancellationToken);
            }
        }
        else
        {
            await NotifyAsync(
                assignment.EmployeeEmail,
                currentUser.Email,
                "checklist_dept_head_approved",
                "Checklist approved",
                $"{assignment.TemplateName} was approved by the department head.",
                new Dictionary<string, string?>
                {
                    ["checklistAssignmentId"] = assignment.Id
                },
                cancellationToken);
        }

        await dbContext.SaveChangesAsync(cancellationToken);
        NormalizeAssignmentCollections([assignment]);
        return Ok(assignment);
    }

    [HttpPost("{id}/bac-approve")]
    public async Task<ActionResult<ChecklistAssignment>> ApproveAsBacSecretariat(string id, CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var assignment = await BuildAssignmentQuery(tracked: true).FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (assignment is null)
        {
            return NotFound();
        }

        if (!CanReviewAsBacSecretariat(currentUser, assignment) && !IsPrivileged(currentUser))
        {
            return Forbid();
        }

        if (assignment.WorkflowType != "bac" || assignment.Status != "bac_pending")
        {
            return BadRequest(new { message = "Only BAC checklists waiting for BAC review can be approved here." });
        }

        var invalidMessage = ValidateChecklistReadyForApproval(assignment);
        if (invalidMessage is not null)
        {
            return BadRequest(new { message = invalidMessage });
        }

        var now = DateTimeOffset.UtcNow;
        assignment.Status = "bac_approved";
        assignment.BacApprovedAt = now;
        assignment.BacApprovedByEmail = NormalizeEmailOptional(currentUser.Email);
        assignment.UpdatedAt = now;

        dbContext.ChecklistReviewDecisions.Add(new ChecklistReviewDecision
        {
            Id = FileFlowIdGenerator.NewId(),
            ChecklistAssignmentId = assignment.Id,
            Stage = "bac",
            Action = "approved",
            ActorUserId = currentUser.Id,
            ActorEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
            CreatedAt = now
        });

        await NotifyAsync(
            assignment.EmployeeEmail,
            currentUser.Email,
            "checklist_bac_approved",
            "BAC checklist approved",
            $"{assignment.TemplateName} passed BAC final review.",
            new Dictionary<string, string?>
            {
                ["checklistAssignmentId"] = assignment.Id
            },
            cancellationToken);

        await dbContext.SaveChangesAsync(cancellationToken);
        NormalizeAssignmentCollections([assignment]);
        return Ok(assignment);
    }

    [HttpPost("{id}/archive")]
    public async Task<ActionResult<ChecklistAssignment>> Archive(
        string id,
        ChecklistAssignmentArchiveRequest request,
        CancellationToken cancellationToken)
    {
        var currentUser = await userManager.GetUserAsync(User);
        if (currentUser is null)
        {
            return Unauthorized();
        }

        var assignment = await BuildAssignmentQuery(tracked: true).FirstOrDefaultAsync(entry => entry.Id == id, cancellationToken);
        if (assignment is null)
        {
            return NotFound();
        }

        var canArchive = assignment.WorkflowType == "bac"
            ? CanReviewAsBacSecretariat(currentUser, assignment) || IsPrivileged(currentUser)
            : CanReviewAsDepartmentHead(currentUser, assignment) || IsPrivileged(currentUser);
        if (!canArchive)
        {
            return Forbid();
        }

        var validStatus = assignment.WorkflowType == "bac" ? assignment.Status == "bac_approved" : assignment.Status == "dept_head_approved";
        if (!validStatus)
        {
            return BadRequest(new { message = "This checklist must be fully approved before it can be archived." });
        }

        var archiveCopyResult = await CopyChecklistFilesToArchiveAsync(assignment, currentUser, request, cancellationToken);
        if (archiveCopyResult.Error is not null)
        {
            return BadRequest(new { message = archiveCopyResult.Error });
        }

        var now = DateTimeOffset.UtcNow;
        assignment.Status = "archived";
        assignment.ArchivedAt = now;
        assignment.ArchivedByEmail = NormalizeEmailOptional(currentUser.Email);
        assignment.ArchivedItemId = archiveCopyResult.ArchiveFolderId ?? assignment.ArchivedItemId ?? NormalizeOptional(request.ArchivedItemId);
        assignment.UpdatedAt = now;

        dbContext.ChecklistReviewDecisions.Add(new ChecklistReviewDecision
        {
            Id = FileFlowIdGenerator.NewId(),
            ChecklistAssignmentId = assignment.Id,
            Stage = assignment.WorkflowType == "bac" ? "bac" : "dept_head",
            Action = "archived",
            ActorUserId = currentUser.Id,
            ActorEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty,
            Note = NormalizeOptional(request.Note),
            CreatedAt = now
        });

        await NotifyAsync(
            assignment.EmployeeEmail,
            currentUser.Email,
            "checklist_archived",
            "Checklist archived",
            $"{assignment.TemplateName} was marked archived.",
            new Dictionary<string, string?>
            {
                ["checklistAssignmentId"] = assignment.Id,
                ["archivedItemId"] = assignment.ArchivedItemId
            },
            cancellationToken);

        await dbContext.SaveChangesAsync(cancellationToken);
        NormalizeAssignmentCollections([assignment]);
        return Ok(assignment);
    }

    private IQueryable<ChecklistAssignment> BuildAssignmentQuery(bool tracked = false)
    {
        var query = tracked ? dbContext.ChecklistAssignments : dbContext.ChecklistAssignments.AsNoTracking();
        return query
            .Include(entry => entry.Items)
                .ThenInclude(item => item.Files)
            .Include(entry => entry.ReviewDecisions);
    }

    private static IQueryable<ChecklistAssignment> ApplyVisibilityScope(IQueryable<ChecklistAssignment> query, ApplicationUser currentUser)
    {
        if (IsPrivileged(currentUser))
        {
            return query;
        }

        var currentEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty;
        if (currentUser.OrgRole == FileFlowRoles.BacSecretariat)
        {
            return query.Where(entry => entry.WorkflowType == "bac");
        }

        if (currentUser.OrgRole == FileFlowRoles.DepartmentHead)
        {
            return query.Where(entry =>
                (entry.DepartmentHeadUserId != null && entry.DepartmentHeadUserId == currentUser.Id) ||
                (entry.DepartmentHeadEmail != null && entry.DepartmentHeadEmail == currentEmail));
        }

        return query.Where(entry => entry.EmployeeUserId == currentUser.Id || entry.EmployeeEmail == currentEmail);
    }

    private static bool CanViewAssignment(ApplicationUser currentUser, ChecklistAssignment assignment)
    {
        return IsPrivileged(currentUser)
            || IsEmployeeOwner(currentUser, assignment)
            || CanReviewAsDepartmentHead(currentUser, assignment)
            || CanReviewAsBacSecretariat(currentUser, assignment);
    }

    private static bool CanEditAssignmentAsEmployee(ApplicationUser currentUser, ChecklistAssignment assignment)
    {
        return IsEmployeeOwner(currentUser, assignment) && (assignment.Status == "draft" || assignment.Status == "needs_revision");
    }

    private static bool IsEmployeeOwner(ApplicationUser currentUser, ChecklistAssignment assignment)
    {
        var currentEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty;
        return assignment.EmployeeUserId == currentUser.Id || assignment.EmployeeEmail == currentEmail;
    }

    private static bool CanReviewAsDepartmentHead(ApplicationUser currentUser, ChecklistAssignment assignment)
    {
        if (currentUser.OrgRole != FileFlowRoles.DepartmentHead)
        {
            return false;
        }

        var currentEmail = NormalizeEmailOptional(currentUser.Email) ?? string.Empty;
        return assignment.DepartmentHeadUserId == currentUser.Id || assignment.DepartmentHeadEmail == currentEmail;
    }

    private static bool CanReviewAsBacSecretariat(ApplicationUser currentUser, ChecklistAssignment assignment)
    {
        return currentUser.OrgRole == FileFlowRoles.BacSecretariat && assignment.WorkflowType == "bac";
    }

    private static bool IsPrivileged(ApplicationUser user)
    {
        return user.Role == FileFlowRoles.SuperAdmin || user.Role == FileFlowRoles.Admin || user.OrgRole == FileFlowRoles.Admin;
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

    private static void NormalizeAssignmentCollections(IEnumerable<ChecklistAssignment> assignments)
    {
        foreach (var assignment in assignments)
        {
            assignment.Items = assignment.Items.OrderBy(item => item.SortOrder).ThenBy(item => item.Label).ToList();
            foreach (var item in assignment.Items)
            {
                item.Files = item.Files.OrderByDescending(file => file.UploadedAt).ToList();
            }

            assignment.ReviewDecisions = assignment.ReviewDecisions.OrderByDescending(entry => entry.CreatedAt).ToList();
        }
    }

    private static string? ValidateChecklistReadyForApproval(ChecklistAssignment assignment)
    {
        var missingItems = assignment.Items.Where(item => item.IsRequired && item.Files.Count == 0).Select(item => item.Label).ToArray();
        if (missingItems.Length > 0)
        {
            return $"Missing required files: {string.Join(", ", missingItems)}";
        }

        var rejectedItems = assignment.Items.Where(item => item.Status == "needs_revision").Select(item => item.Label).ToArray();
        if (rejectedItems.Length > 0)
        {
            return $"These items still need revision: {string.Join(", ", rejectedItems)}";
        }

        return null;
    }

    private static string GetCurrentRevisionStage(ChecklistAssignment assignment)
    {
        return assignment.Status == "bac_pending" ? "bac" : "dept_head";
    }

    private static string BuildRevisionRequestedMessage(string templateName, IEnumerable<string> itemLabels)
    {
        var labels = itemLabels
            .Select(label => label.Trim())
            .Where(label => !string.IsNullOrWhiteSpace(label))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(3)
            .ToArray();

        if (labels.Length == 0)
        {
            return $"{templateName} was returned for revision. Re-upload the required checklist items and submit again.";
        }

        var suffix = labels.Length >= 3 ? ", and others" : string.Empty;
        return $"{templateName} was returned. Re-upload: {string.Join(", ", labels)}{suffix}. Submit again after updates.";
    }

    private async Task<List<string>> GetBacSecretariatEmailsAsync(CancellationToken cancellationToken)
    {
        return await dbContext.Users.AsNoTracking()
            .Where(user => user.OrgRole == FileFlowRoles.BacSecretariat && user.Email != null)
            .Select(user => user.Email!)
            .Distinct()
            .ToListAsync(cancellationToken);
    }

    private async Task NotifyAsync(
        string? recipientEmail,
        string? actorEmail,
        string type,
        string title,
        string message,
        IDictionary<string, string?> metadata,
        CancellationToken cancellationToken)
    {
        var normalizedRecipientEmail = NormalizeEmailOptional(recipientEmail);
        if (string.IsNullOrWhiteSpace(normalizedRecipientEmail))
        {
            return;
        }

        dbContext.Notifications.Add(new Notification
        {
            Id = FileFlowIdGenerator.NewId(),
            RecipientEmail = normalizedRecipientEmail,
            ActorEmail = NormalizeEmailOptional(actorEmail),
            Type = type,
            Title = title,
            Message = message,
            Read = false,
            CreatedAt = DateTimeOffset.UtcNow,
            MetadataJson = System.Text.Json.JsonSerializer.Serialize(metadata
                .Where(entry => !string.IsNullOrWhiteSpace(entry.Value))
                .ToDictionary(entry => entry.Key, entry => (object?)entry.Value))
        });

        await Task.CompletedTask;
    }

    private sealed record ArchiveCopyResult(string? Error, string? ArchiveFolderId);

    private async Task<ArchiveCopyResult> CopyChecklistFilesToArchiveAsync(
        ChecklistAssignment assignment,
        ApplicationUser actor,
        ChecklistAssignmentArchiveRequest request,
        CancellationToken cancellationToken)
    {
        if (assignment.WorkflowType != "bac")
        {
            return new ArchiveCopyResult(null, null);
        }

        var archiveRoot = SanitizeArchiveSegment(request.ArchiveRoot, "BAC_ARCHIVE");
        var documentYear = request.DocumentYear is >= 2000 and <= 9999
            ? request.DocumentYear.Value
            : DateTimeOffset.UtcNow.Year;
        var procurementType = NormalizeProcurementType(request.ProcurementType);
        var projectName = SanitizeArchiveSegment(request.ProjectName, assignment.TemplateName);
        var supplierContractor = NormalizeOptional(request.SupplierContractor);
        var bacResolutionNumber = NormalizeOptional(request.BacResolutionNumber);
        var documentDate = ParseDateOnly(request.DocumentDate);
        var ownerEmail =
            NormalizeEmailOptional(actor.Email) ??
            NormalizeEmailOptional(actor.UserName) ??
            NormalizeEmailOptional(User.FindFirstValue(ClaimTypes.Email)) ??
            NormalizeEmailOptional(User.Identity?.Name) ??
            NormalizeEmailOptional(assignment.EmployeeEmail) ??
            string.Empty;

        if (string.IsNullOrWhiteSpace(ownerEmail))
        {
            return new ArchiveCopyResult("Unable to resolve archive owner account.", null);
        }

        var archiveFolder = await EnsureArchiveFolderPathAsync(ownerEmail, assignment.Department, new[]
        {
            archiveRoot,
            documentYear.ToString(),
            procurementType,
            projectName,
        }, cancellationToken);

        if (archiveFolder is null)
        {
            return new ArchiveCopyResult("Unable to create BAC archive folder path.", null);
        }

        var now = DateTimeOffset.UtcNow;
        var sourceFiles = assignment.Items
            .SelectMany(item => item.Files)
            .GroupBy(file => file.FileItemId)
            .Select(group => group.First())
            .ToList();

        if (sourceFiles.Count == 0)
        {
            return new ArchiveCopyResult("No checklist files were found to archive.", null);
        }

        var copiedCount = 0;
        foreach (var sourceFile in sourceFiles)
        {
            var sourceItem = await dbContext.Items
                .AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == sourceFile.FileItemId, cancellationToken);
            if (sourceItem is null)
            {
                continue;
            }

            var archiveName = await ResolveUniqueChildNameAsync(archiveFolder.Id, sourceItem.Name, cancellationToken);
            var archivedCopy = new Item
            {
                Id = FileFlowIdGenerator.NewId(),
                ParentId = archiveFolder.Id,
                Name = archiveName,
                Description = sourceItem.Description,
                Type = sourceItem.Type,
                Owner = ownerEmail,
                Department = assignment.Department,
                CreatedAt = now,
                ModifiedAt = now,
                SharedWithJson = sourceItem.SharedWithJson,
                Starred = false,
                DeletedAt = null,
                MimeType = sourceItem.MimeType,
                Size = sourceItem.Size,
                Extension = sourceItem.Extension,
                PreviewUri = sourceItem.PreviewUri,
                UploadCategory = "bac",
                StoragePath = string.Join('/', new[]
                {
                    archiveRoot,
                    documentYear.ToString(),
                    procurementType,
                    projectName,
                    archiveName,
                }),
                ArchiveRoot = archiveRoot,
                DocumentYear = documentYear,
                ProcurementType = procurementType,
                ProjectName = projectName,
                DocumentType = sourceItem.DocumentType ?? sourceItem.Name,
                BacResolutionNumber = bacResolutionNumber,
                SupplierContractor = supplierContractor,
                DocumentDate = documentDate,
                UploadedBy = ownerEmail,
                UploadedAt = now,
            };

            dbContext.Items.Add(archivedCopy);
            copiedCount += 1;
        }

        if (copiedCount == 0)
        {
            return new ArchiveCopyResult("No valid checklist files could be copied into BAC archive.", null);
        }

        return new ArchiveCopyResult(null, archiveFolder.Id);
    }

    private async Task<Item?> EnsureArchiveFolderPathAsync(
        string ownerEmail,
        string? department,
        IEnumerable<string> segments,
        CancellationToken cancellationToken)
    {
        Item? current = null;
        foreach (var rawSegment in segments)
        {
            var segment = SanitizeArchiveSegment(rawSegment, "Untitled");
            var parentId = current?.Id;

            var existing = await dbContext.Items
                .FirstOrDefaultAsync(item =>
                    item.Type == "folder" &&
                    item.DeletedAt == null &&
                    item.Owner == ownerEmail &&
                    item.ParentId == parentId &&
                    item.Name == segment,
                    cancellationToken);

            if (existing is not null)
            {
                current = existing;
                continue;
            }

            var now = DateTimeOffset.UtcNow;
            var folder = new Item
            {
                Id = FileFlowIdGenerator.NewId(),
                ParentId = parentId,
                Name = segment,
                Type = "folder",
                Owner = ownerEmail,
                Department = NormalizeOptional(department),
                CreatedAt = now,
                ModifiedAt = now,
                SharedWithJson = "[]",
                Starred = false,
                UploadCategory = "bac",
                ArchiveRoot = segments.FirstOrDefault(),
                DocumentYear = int.TryParse(segments.ElementAtOrDefault(1), out var year) ? year : null,
                ProcurementType = segments.ElementAtOrDefault(2),
                ProjectName = segments.ElementAtOrDefault(3),
                UploadedBy = ownerEmail,
                UploadedAt = now,
            };

            dbContext.Items.Add(folder);
            current = folder;
        }

        return current;
    }

    private async Task<string> ResolveUniqueChildNameAsync(string? parentId, string desiredName, CancellationToken cancellationToken)
    {
        var requested = SanitizeArchiveSegment(desiredName, $"File-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}");
        var siblingNames = await dbContext.Items
            .AsNoTracking()
            .Where(item => item.ParentId == parentId && item.DeletedAt == null)
            .Select(item => item.Name)
            .ToListAsync(cancellationToken);

        if (!siblingNames.Contains(requested, StringComparer.OrdinalIgnoreCase))
        {
            return requested;
        }

        var extensionIndex = requested.LastIndexOf('.');
        var stem = extensionIndex > 0 ? requested[..extensionIndex] : requested;
        var extension = extensionIndex > 0 ? requested[extensionIndex..] : string.Empty;

        var counter = 2;
        while (counter < 10000)
        {
            var candidate = $"{stem} ({counter}){extension}";
            if (!siblingNames.Contains(candidate, StringComparer.OrdinalIgnoreCase))
            {
                return candidate;
            }

            counter += 1;
        }

        return $"{stem}-{Guid.NewGuid():N}{extension}";
    }

    private static string SanitizeArchiveSegment(string? value, string fallback)
    {
        var segment = string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();
        var invalidChars = Path.GetInvalidFileNameChars();
        var buffer = segment.Select(ch => invalidChars.Contains(ch) || ch == '/' || ch == '\\' ? '-' : ch).ToArray();
        var normalized = new string(buffer).Trim().Trim('.');
        return string.IsNullOrWhiteSpace(normalized) ? fallback : normalized;
    }

    private static string NormalizeProcurementType(string? value)
    {
        var normalized = value?.Trim();
        if (string.Equals(normalized, "Infrastructure", StringComparison.OrdinalIgnoreCase))
        {
            return "Infrastructure";
        }

        if (string.Equals(normalized, "Services", StringComparison.OrdinalIgnoreCase))
        {
            return "Services";
        }

        if (string.Equals(normalized, "Others", StringComparison.OrdinalIgnoreCase))
        {
            return "Others";
        }

        return "Goods";
    }

    private static DateOnly? ParseDateOnly(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return DateOnly.TryParse(value.Trim(), out var parsed) ? parsed : null;
    }
}
