using FileFlow.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace FileFlow.Api.Data;

public class ApplicationDbContext(DbContextOptions<ApplicationDbContext> options)
    : IdentityDbContext<ApplicationUser, IdentityRole, string>(options)
{
    public DbSet<Item> Items => Set<Item>();
    public DbSet<ActivityLog> ActivityLogs => Set<ActivityLog>();
    public DbSet<ShareLink> ShareLinks => Set<ShareLink>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<QrInvite> QrInvites => Set<QrInvite>();
    public DbSet<DepartmentAssignmentRequest> DepartmentAssignmentRequests => Set<DepartmentAssignmentRequest>();
    public DbSet<DepartmentOption> DepartmentOptions => Set<DepartmentOption>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<ChecklistTemplate> ChecklistTemplates => Set<ChecklistTemplate>();
    public DbSet<ChecklistTemplateItem> ChecklistTemplateItems => Set<ChecklistTemplateItem>();
    public DbSet<ChecklistAssignment> ChecklistAssignments => Set<ChecklistAssignment>();
    public DbSet<ChecklistAssignmentItem> ChecklistAssignmentItems => Set<ChecklistAssignmentItem>();
    public DbSet<ChecklistAssignmentItemFile> ChecklistAssignmentItemFiles => Set<ChecklistAssignmentItemFile>();
    public DbSet<ChecklistReviewDecision> ChecklistReviewDecisions => Set<ChecklistReviewDecision>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<ApplicationUser>(entity =>
        {
            entity.ToTable("users");
            entity.Property(user => user.Id).HasMaxLength(50);
            entity.Property(user => user.Email).HasColumnName("email");
            entity.Property(user => user.Name).HasColumnName("name");
            entity.Property(user => user.Department).HasColumnName("department");
            entity.Property(user => user.PhotoUrl).HasColumnName("photoUrl");
            entity.Property(user => user.Password).HasColumnName("password");
            entity.Property(user => user.PasswordHash).HasColumnName("passwordHash");
            entity.Property(user => user.Role).HasColumnName("role");
            entity.Property(user => user.OrgRole).HasColumnName("orgRole");
            entity.Property(user => user.DepartmentHeadUserId).HasColumnName("departmentHeadUserId");
            entity.Property(user => user.DepartmentHeadEmail).HasColumnName("departmentHeadEmail");
            entity.Property(user => user.DepartmentHeadName).HasColumnName("departmentHeadName");
            entity.Property(user => user.DepartmentHeadAssignedAt).HasColumnName("departmentHeadAssignedAt");
            entity.Property(user => user.DeptHeadAccessMode).HasColumnName("deptHeadAccessMode");
            entity.Property(user => user.DeptHeadCanRename).HasColumnName("deptHeadCanRename");
            entity.Property(user => user.DeptHeadCanDelete).HasColumnName("deptHeadCanDelete");
            entity.Property(user => user.SuspendedAt).HasColumnName("suspendedAt");
            entity.Property(user => user.CreatedAt).HasColumnName("createdAt");
            entity.HasIndex(user => user.Email).HasDatabaseName("idx_users_email").IsUnique();
        });

        builder.Entity<IdentityRole>(entity => entity.ToTable("auth_roles"));
        builder.Entity<IdentityUserRole<string>>(entity => entity.ToTable("auth_user_roles"));
        builder.Entity<IdentityUserClaim<string>>(entity => entity.ToTable("auth_user_claims"));
        builder.Entity<IdentityUserLogin<string>>(entity => entity.ToTable("auth_user_logins"));
        builder.Entity<IdentityRoleClaim<string>>(entity => entity.ToTable("auth_role_claims"));
        builder.Entity<IdentityUserToken<string>>(entity => entity.ToTable("auth_user_tokens"));

        builder.Entity<IdentityRole>().HasData(FileFlowRoles.All.Select(role => new IdentityRole
        {
            Id = $"role-{role}",
            Name = role,
            NormalizedName = role.ToUpperInvariant()
        }));

        builder.Entity<Item>(entity =>
        {
            entity.ToTable("items");
            entity.Property(item => item.ParentId).HasColumnName("parentId");
            entity.Property(item => item.Name).HasColumnName("name");
            entity.Property(item => item.Description).HasColumnName("description");
            entity.Property(item => item.Type).HasColumnName("type");
            entity.Property(item => item.Owner).HasColumnName("owner");
            entity.Property(item => item.Department).HasColumnName("department");
            entity.Property(item => item.CreatedAt).HasColumnName("createdAt");
            entity.Property(item => item.ModifiedAt).HasColumnName("modifiedAt");
            entity.Property(item => item.SharedWithJson).HasColumnName("sharedWith").HasColumnType("nvarchar(max)");
            entity.Property(item => item.Starred).HasColumnName("starred");
            entity.Property(item => item.DeletedAt).HasColumnName("deletedAt");
            entity.Property(item => item.MimeType).HasColumnName("mimeType");
            entity.Property(item => item.Size).HasColumnName("size");
            entity.Property(item => item.Extension).HasColumnName("extension");
            entity.Property(item => item.PreviewUri).HasColumnName("previewUri");
            entity.Property(item => item.UploadCategory).HasColumnName("uploadCategory").HasDefaultValue("normal");
            entity.Property(item => item.StoragePath).HasColumnName("storagePath");
            entity.Property(item => item.ArchiveRoot).HasColumnName("archiveRoot");
            entity.Property(item => item.DocumentYear).HasColumnName("documentYear");
            entity.Property(item => item.ProcurementType).HasColumnName("procurementType");
            entity.Property(item => item.ProjectName).HasColumnName("projectName");
            entity.Property(item => item.DocumentType).HasColumnName("documentType");
            entity.Property(item => item.BacResolutionNumber).HasColumnName("bacResolutionNumber");
            entity.Property(item => item.SupplierContractor).HasColumnName("supplierContractor");
            entity.Property(item => item.DocumentDate).HasColumnName("documentDate");
            entity.Property(item => item.UploadedBy).HasColumnName("uploadedBy");
            entity.Property(item => item.UploadedAt).HasColumnName("uploadedAt");
            entity.HasIndex(item => item.Owner).HasDatabaseName("idx_items_owner");
            entity.HasIndex(item => item.UploadCategory).HasDatabaseName("idx_items_upload_category");
            entity.HasIndex(item => item.DocumentYear).HasDatabaseName("idx_items_document_year");
            entity.HasIndex(item => item.ProcurementType).HasDatabaseName("idx_items_procurement_type");
            entity.HasIndex(item => item.ProjectName).HasDatabaseName("idx_items_project_name");
            entity.HasIndex(item => item.DocumentType).HasDatabaseName("idx_items_document_type");
            entity.HasIndex(item => item.BacResolutionNumber).HasDatabaseName("idx_items_bac_resolution_number");
            entity.HasIndex(item => item.SupplierContractor).HasDatabaseName("idx_items_supplier_contractor");
            entity.HasIndex(item => item.DocumentDate).HasDatabaseName("idx_items_document_date");
            entity.HasOne(item => item.Parent)
                .WithMany(parent => parent.Children)
                .HasForeignKey(item => item.ParentId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(table =>
                table.HasCheckConstraint("CK_items_uploadCategory", "[uploadCategory] IN ('normal', 'bac')"));
        });

        builder.Entity<ActivityLog>(entity =>
        {
            entity.ToTable("activity_logs");
            entity.Property(log => log.ItemId).HasColumnName("itemId");
            entity.Property(log => log.ItemName).HasColumnName("itemName");
            entity.Property(log => log.Action).HasColumnName("action");
            entity.Property(log => log.Actor).HasColumnName("actor");
            entity.Property(log => log.Timestamp).HasColumnName("timestamp");
            entity.Property(log => log.Details).HasColumnName("details");
            entity.HasIndex(log => log.Actor).HasDatabaseName("idx_activity_logs_actor");
            entity.HasIndex(log => log.Timestamp).HasDatabaseName("idx_activity_logs_timestamp");
            entity.HasOne(log => log.Item)
                .WithMany()
                .HasForeignKey(log => log.ItemId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<ShareLink>(entity =>
        {
            entity.ToTable("share_links");
            entity.Property(link => link.ItemId).HasColumnName("itemId");
            entity.Property(link => link.ItemName).HasColumnName("itemName");
            entity.Property(link => link.ItemType).HasColumnName("itemType");
            entity.Property(link => link.TargetType).HasColumnName("targetType");
            entity.Property(link => link.DriveId).HasColumnName("driveId");
            entity.Property(link => link.CreatedBy).HasColumnName("createdBy");
            entity.Property(link => link.Token).HasColumnName("token");
            entity.Property(link => link.TokenHash).HasColumnName("tokenHash");
            entity.Property(link => link.PasswordHash).HasColumnName("passwordHash");
            entity.Property(link => link.AllowDownload).HasColumnName("allowDownload");
            entity.Property(link => link.RequireSignIn).HasColumnName("requireSignIn");
            entity.Property(link => link.MaxViews).HasColumnName("maxViews");
            entity.Property(link => link.ViewCount).HasColumnName("viewCount");
            entity.Property(link => link.CreatedAt).HasColumnName("createdAt");
            entity.Property(link => link.ExpiresAt).HasColumnName("expiresAt");
            entity.Property(link => link.LastAccessedAt).HasColumnName("lastAccessedAt");
            entity.Property(link => link.RevokedAt).HasColumnName("revokedAt");
            entity.HasIndex(link => link.TokenHash).HasDatabaseName("idx_share_links_token_hash").IsUnique();
            entity.HasOne(link => link.Item)
                .WithMany()
                .HasForeignKey(link => link.ItemId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Notification>(entity =>
        {
            entity.ToTable("notifications");
            entity.Property(notification => notification.RecipientEmail).HasColumnName("recipientEmail");
            entity.Property(notification => notification.ActorEmail).HasColumnName("actorEmail");
            entity.Property(notification => notification.Type).HasColumnName("type");
            entity.Property(notification => notification.Title).HasColumnName("title");
            entity.Property(notification => notification.Message).HasColumnName("message");
            entity.Property(notification => notification.Read).HasColumnName("read");
            entity.Property(notification => notification.CreatedAt).HasColumnName("createdAt");
            entity.Property(notification => notification.ItemId).HasColumnName("itemId");
            entity.Property(notification => notification.ItemName).HasColumnName("itemName");
            entity.Property(notification => notification.DriveId).HasColumnName("driveId");
            entity.Property(notification => notification.MetadataJson).HasColumnName("metadata").HasColumnType("nvarchar(max)");
            entity.HasIndex(notification => notification.RecipientEmail).HasDatabaseName("idx_notifications_recipient");
            entity.HasIndex(notification => notification.Read).HasDatabaseName("idx_notifications_read");
            entity.HasOne(notification => notification.Item)
                .WithMany()
                .HasForeignKey(notification => notification.ItemId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        builder.Entity<QrInvite>(entity =>
        {
            entity.ToTable("qr_invites");
            entity.Property(invite => invite.Token).HasColumnName("token");
            entity.Property(invite => invite.TokenHash).HasColumnName("tokenHash");
            entity.Property(invite => invite.SignatureHash).HasColumnName("signatureHash");
            entity.Property(invite => invite.InviteType).HasColumnName("inviteType");
            entity.Property(invite => invite.CreatedBy).HasColumnName("createdBy");
            entity.Property(invite => invite.CreatedAt).HasColumnName("createdAt");
            entity.Property(invite => invite.ExpiresAt).HasColumnName("expiresAt");
            entity.Property(invite => invite.OneTime).HasColumnName("oneTime");
            entity.Property(invite => invite.RedeemCount).HasColumnName("redeemCount");
            entity.Property(invite => invite.Role).HasColumnName("role");
            entity.Property(invite => invite.DriveId).HasColumnName("driveId");
            entity.Property(invite => invite.DriveRole).HasColumnName("driveRole");
            entity.Property(invite => invite.DepartmentHeadUserId).HasColumnName("departmentHeadUserId");
            entity.Property(invite => invite.DepartmentHeadEmail).HasColumnName("departmentHeadEmail");
            entity.Property(invite => invite.DepartmentHeadName).HasColumnName("departmentHeadName");
            entity.Property(invite => invite.Department).HasColumnName("department");
            entity.Property(invite => invite.Note).HasColumnName("note");
            entity.Property(invite => invite.RevokedAt).HasColumnName("revokedAt");
            entity.Property(invite => invite.RedeemedAt).HasColumnName("redeemedAt");
            entity.Property(invite => invite.RedeemedBy).HasColumnName("redeemedBy");
            entity.Property(invite => invite.LastRedeemedAt).HasColumnName("lastRedeemedAt");
            entity.HasIndex(invite => invite.TokenHash).HasDatabaseName("idx_qr_invites_token_hash");
        });

        builder.Entity<DepartmentAssignmentRequest>(entity =>
        {
            entity.ToTable("department_assignment_requests");
            entity.Property(request => request.RequesterUserId).HasColumnName("requesterUserId");
            entity.Property(request => request.RequesterEmail).HasColumnName("requesterEmail");
            entity.Property(request => request.RequesterName).HasColumnName("requesterName");
            entity.Property(request => request.RequesterDepartment).HasColumnName("requesterDepartment");
            entity.Property(request => request.DepartmentHeadUserId).HasColumnName("departmentHeadUserId");
            entity.Property(request => request.DepartmentHeadEmail).HasColumnName("departmentHeadEmail");
            entity.Property(request => request.DepartmentHeadName).HasColumnName("departmentHeadName");
            entity.Property(request => request.Department).HasColumnName("department");
            entity.Property(request => request.SourceInviteId).HasColumnName("sourceInviteId");
            entity.Property(request => request.SourceInviteTokenHash).HasColumnName("sourceInviteTokenHash");
            entity.Property(request => request.Status).HasColumnName("status");
            entity.Property(request => request.CreatedAt).HasColumnName("createdAt");
            entity.Property(request => request.UpdatedAt).HasColumnName("updatedAt");
            entity.Property(request => request.DecidedAt).HasColumnName("decidedAt");
            entity.Property(request => request.DecidedByUserId).HasColumnName("decidedByUserId");
            entity.Property(request => request.DecidedByEmail).HasColumnName("decidedByEmail");
            entity.Property(request => request.DecisionNote).HasColumnName("decisionNote");
            entity.HasIndex(request => request.DepartmentHeadEmail).HasDatabaseName("idx_department_requests_head_email");
        });

        builder.Entity<DepartmentOption>(entity =>
        {
            entity.ToTable("department_options");
            entity.Property(option => option.Name).HasColumnName("name");
            entity.Property(option => option.CreatedAt).HasColumnName("createdAt");
            entity.Property(option => option.CreatedBy).HasColumnName("createdBy");
        });

        builder.Entity<PasswordResetToken>(entity =>
        {
            entity.ToTable("password_reset_tokens");
            entity.Property(token => token.UserId).HasColumnName("userId");
            entity.Property(token => token.Email).HasColumnName("email");
            entity.Property(token => token.TokenHash).HasColumnName("tokenHash");
            entity.Property(token => token.CreatedAt).HasColumnName("createdAt");
            entity.Property(token => token.ExpiresAt).HasColumnName("expiresAt");
            entity.Property(token => token.UsedAt).HasColumnName("usedAt");
            entity.HasIndex(token => token.Email).HasDatabaseName("idx_password_tokens_email");
            entity.HasOne(token => token.User)
                .WithMany()
                .HasForeignKey(token => token.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<ChecklistTemplate>(entity =>
        {
            entity.ToTable("checklist_templates");
            entity.Property(template => template.Name).HasColumnName("name");
            entity.Property(template => template.Description).HasColumnName("description");
            entity.Property(template => template.WorkflowType).HasColumnName("workflowType");
            entity.Property(template => template.DepartmentScope).HasColumnName("departmentScope");
            entity.Property(template => template.IsActive).HasColumnName("isActive");
            entity.Property(template => template.Version).HasColumnName("version");
            entity.Property(template => template.CreatedByEmail).HasColumnName("createdByEmail");
            entity.Property(template => template.CreatedAt).HasColumnName("createdAt");
            entity.Property(template => template.UpdatedAt).HasColumnName("updatedAt");
            entity.HasIndex(template => template.WorkflowType).HasDatabaseName("idx_checklist_templates_workflow");
            entity.HasIndex(template => template.DepartmentScope).HasDatabaseName("idx_checklist_templates_department_scope");
            entity.HasIndex(template => template.IsActive).HasDatabaseName("idx_checklist_templates_active");
            entity.ToTable(table =>
                table.HasCheckConstraint("CK_checklist_templates_workflowType", "[workflowType] IN ('normal', 'bac')"));
        });

        builder.Entity<ChecklistTemplateItem>(entity =>
        {
            entity.ToTable("checklist_template_items");
            entity.Property(item => item.ChecklistTemplateId).HasColumnName("checklistTemplateId");
            entity.Property(item => item.Label).HasColumnName("label");
            entity.Property(item => item.Instructions).HasColumnName("instructions");
            entity.Property(item => item.IsRequired).HasColumnName("isRequired");
            entity.Property(item => item.SortOrder).HasColumnName("sortOrder");
            entity.Property(item => item.AllowedFileTypesJson).HasColumnName("allowedFileTypes").HasColumnType("nvarchar(max)");
            entity.HasIndex(item => item.ChecklistTemplateId).HasDatabaseName("idx_checklist_template_items_template_id");
            entity.HasOne(item => item.ChecklistTemplate)
                .WithMany(template => template.Items)
                .HasForeignKey(item => item.ChecklistTemplateId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<ChecklistAssignment>(entity =>
        {
            entity.ToTable("checklist_assignments");
            entity.Property(assignment => assignment.ChecklistTemplateId).HasColumnName("checklistTemplateId");
            entity.Property(assignment => assignment.TemplateName).HasColumnName("templateName");
            entity.Property(assignment => assignment.TemplateVersion).HasColumnName("templateVersion");
            entity.Property(assignment => assignment.WorkflowType).HasColumnName("workflowType");
            entity.Property(assignment => assignment.Status).HasColumnName("status");
            entity.Property(assignment => assignment.EmployeeUserId).HasColumnName("employeeUserId");
            entity.Property(assignment => assignment.EmployeeEmail).HasColumnName("employeeEmail");
            entity.Property(assignment => assignment.EmployeeName).HasColumnName("employeeName");
            entity.Property(assignment => assignment.Department).HasColumnName("department");
            entity.Property(assignment => assignment.DepartmentHeadUserId).HasColumnName("departmentHeadUserId");
            entity.Property(assignment => assignment.DepartmentHeadEmail).HasColumnName("departmentHeadEmail");
            entity.Property(assignment => assignment.DepartmentHeadName).HasColumnName("departmentHeadName");
            entity.Property(assignment => assignment.AssignedByEmail).HasColumnName("assignedByEmail");
            entity.Property(assignment => assignment.AssignedAt).HasColumnName("assignedAt");
            entity.Property(assignment => assignment.SubmittedAt).HasColumnName("submittedAt");
            entity.Property(assignment => assignment.LastReturnedAt).HasColumnName("lastReturnedAt");
            entity.Property(assignment => assignment.DeptHeadApprovedAt).HasColumnName("deptHeadApprovedAt");
            entity.Property(assignment => assignment.DeptHeadApprovedByEmail).HasColumnName("deptHeadApprovedByEmail");
            entity.Property(assignment => assignment.BacApprovedAt).HasColumnName("bacApprovedAt");
            entity.Property(assignment => assignment.BacApprovedByEmail).HasColumnName("bacApprovedByEmail");
            entity.Property(assignment => assignment.ArchivedAt).HasColumnName("archivedAt");
            entity.Property(assignment => assignment.ArchivedByEmail).HasColumnName("archivedByEmail");
            entity.Property(assignment => assignment.ArchivedItemId).HasColumnName("archivedItemId");
            entity.Property(assignment => assignment.UpdatedAt).HasColumnName("updatedAt");
            entity.HasIndex(assignment => assignment.EmployeeUserId).HasDatabaseName("idx_checklist_assignments_employee_user_id");
            entity.HasIndex(assignment => assignment.EmployeeEmail).HasDatabaseName("idx_checklist_assignments_employee_email");
            entity.HasIndex(assignment => assignment.DepartmentHeadUserId).HasDatabaseName("idx_checklist_assignments_head_user_id");
            entity.HasIndex(assignment => assignment.DepartmentHeadEmail).HasDatabaseName("idx_checklist_assignments_head_email");
            entity.HasIndex(assignment => assignment.Status).HasDatabaseName("idx_checklist_assignments_status");
            entity.HasIndex(assignment => assignment.WorkflowType).HasDatabaseName("idx_checklist_assignments_workflow");
            entity.HasOne<Item>()
                .WithMany()
                .HasForeignKey(assignment => assignment.ArchivedItemId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_checklist_assignments_workflowType", "[workflowType] IN ('normal', 'bac')");
                table.HasCheckConstraint("CK_checklist_assignments_status", "[status] IN ('draft', 'submitted', 'needs_revision', 'dept_head_approved', 'bac_pending', 'bac_approved', 'archived')");
            });
        });

        builder.Entity<ChecklistAssignmentItem>(entity =>
        {
            entity.ToTable("checklist_assignment_items");
            entity.Property(item => item.ChecklistAssignmentId).HasColumnName("checklistAssignmentId");
            entity.Property(item => item.ChecklistTemplateItemId).HasColumnName("checklistTemplateItemId");
            entity.Property(item => item.Label).HasColumnName("label");
            entity.Property(item => item.Instructions).HasColumnName("instructions");
            entity.Property(item => item.IsRequired).HasColumnName("isRequired");
            entity.Property(item => item.SortOrder).HasColumnName("sortOrder");
            entity.Property(item => item.Status).HasColumnName("status");
            entity.Property(item => item.RevisionNote).HasColumnName("revisionNote");
            entity.Property(item => item.ApprovedAt).HasColumnName("approvedAt");
            entity.Property(item => item.ApprovedByEmail).HasColumnName("approvedByEmail");
            entity.Property(item => item.UpdatedAt).HasColumnName("updatedAt");
            entity.HasIndex(item => item.ChecklistAssignmentId).HasDatabaseName("idx_checklist_assignment_items_assignment_id");
            entity.HasIndex(item => item.Status).HasDatabaseName("idx_checklist_assignment_items_status");
            entity.HasOne(item => item.ChecklistAssignment)
                .WithMany(assignment => assignment.Items)
                .HasForeignKey(item => item.ChecklistAssignmentId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.ToTable(table =>
                table.HasCheckConstraint("CK_checklist_assignment_items_status", "[status] IN ('pending', 'uploaded', 'needs_revision', 'approved')"));
        });

        builder.Entity<ChecklistAssignmentItemFile>(entity =>
        {
            entity.ToTable("checklist_assignment_item_files");
            entity.Property(file => file.ChecklistAssignmentItemId).HasColumnName("checklistAssignmentItemId");
            entity.Property(file => file.FileItemId).HasColumnName("fileItemId");
            entity.Property(file => file.FileName).HasColumnName("fileName");
            entity.Property(file => file.UploadedByEmail).HasColumnName("uploadedByEmail");
            entity.Property(file => file.UploadedAt).HasColumnName("uploadedAt");
            entity.HasIndex(file => file.ChecklistAssignmentItemId).HasDatabaseName("idx_checklist_assignment_files_item_id");
            entity.HasIndex(file => file.FileItemId).HasDatabaseName("idx_checklist_assignment_files_file_item_id");
            entity.HasOne(file => file.ChecklistAssignmentItem)
                .WithMany(item => item.Files)
                .HasForeignKey(file => file.ChecklistAssignmentItemId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<Item>()
                .WithMany()
                .HasForeignKey(file => file.FileItemId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<ChecklistReviewDecision>(entity =>
        {
            entity.ToTable("checklist_review_decisions");
            entity.Property(decision => decision.ChecklistAssignmentId).HasColumnName("checklistAssignmentId");
            entity.Property(decision => decision.ChecklistAssignmentItemId).HasColumnName("checklistAssignmentItemId");
            entity.Property(decision => decision.Stage).HasColumnName("stage");
            entity.Property(decision => decision.Action).HasColumnName("action");
            entity.Property(decision => decision.ActorUserId).HasColumnName("actorUserId");
            entity.Property(decision => decision.ActorEmail).HasColumnName("actorEmail");
            entity.Property(decision => decision.Note).HasColumnName("note");
            entity.Property(decision => decision.CreatedAt).HasColumnName("createdAt");
            entity.HasIndex(decision => decision.ChecklistAssignmentId).HasDatabaseName("idx_checklist_review_decisions_assignment_id");
            entity.HasOne(decision => decision.ChecklistAssignment)
                .WithMany(assignment => assignment.ReviewDecisions)
                .HasForeignKey(decision => decision.ChecklistAssignmentId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<ChecklistAssignmentItem>()
                .WithMany()
                .HasForeignKey(decision => decision.ChecklistAssignmentItemId)
                .OnDelete(DeleteBehavior.Restrict);
        });
    }
}
