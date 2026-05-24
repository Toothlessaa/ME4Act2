using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FileFlow.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddChecklistWorkflow : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "checklist_assignments",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    checklistTemplateId = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    templateName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    templateVersion = table.Column<int>(type: "int", nullable: false),
                    workflowType = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    employeeUserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    employeeEmail = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    employeeName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    department = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadUserId = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    departmentHeadEmail = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    departmentHeadName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    assignedByEmail = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    assignedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    submittedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    lastReturnedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    deptHeadApprovedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    deptHeadApprovedByEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    bacApprovedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    bacApprovedByEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    archivedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    archivedByEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    archivedItemId = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    updatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_assignments", x => x.Id);
                    table.CheckConstraint("CK_checklist_assignments_status", "[status] IN ('draft', 'submitted', 'needs_revision', 'dept_head_approved', 'bac_pending', 'bac_approved', 'archived')");
                    table.CheckConstraint("CK_checklist_assignments_workflowType", "[workflowType] IN ('normal', 'bac')");
                    table.ForeignKey(
                        name: "FK_checklist_assignments_items_archivedItemId",
                        column: x => x.archivedItemId,
                        principalTable: "items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "checklist_templates",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    name = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    description = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    workflowType = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    departmentScope = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    isActive = table.Column<bool>(type: "bit", nullable: false),
                    version = table.Column<int>(type: "int", nullable: false),
                    createdByEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    updatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_templates", x => x.Id);
                    table.CheckConstraint("CK_checklist_templates_workflowType", "[workflowType] IN ('normal', 'bac')");
                });

            migrationBuilder.CreateTable(
                name: "checklist_assignment_items",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    checklistAssignmentId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    checklistTemplateItemId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    label = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    instructions = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    isRequired = table.Column<bool>(type: "bit", nullable: false),
                    sortOrder = table.Column<int>(type: "int", nullable: false),
                    status = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    revisionNote = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    approvedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    approvedByEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    updatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_assignment_items", x => x.Id);
                    table.CheckConstraint("CK_checklist_assignment_items_status", "[status] IN ('pending', 'uploaded', 'needs_revision', 'approved')");
                    table.ForeignKey(
                        name: "FK_checklist_assignment_items_checklist_assignments_checklistAssignmentId",
                        column: x => x.checklistAssignmentId,
                        principalTable: "checklist_assignments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "checklist_template_items",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    checklistTemplateId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    label = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    instructions = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    isRequired = table.Column<bool>(type: "bit", nullable: false),
                    sortOrder = table.Column<int>(type: "int", nullable: false),
                    allowedFileTypes = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_template_items", x => x.Id);
                    table.ForeignKey(
                        name: "FK_checklist_template_items_checklist_templates_checklistTemplateId",
                        column: x => x.checklistTemplateId,
                        principalTable: "checklist_templates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "checklist_assignment_item_files",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    checklistAssignmentItemId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    fileItemId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    fileName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    uploadedByEmail = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    uploadedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_assignment_item_files", x => x.Id);
                    table.ForeignKey(
                        name: "FK_checklist_assignment_item_files_checklist_assignment_items_checklistAssignmentItemId",
                        column: x => x.checklistAssignmentItemId,
                        principalTable: "checklist_assignment_items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_checklist_assignment_item_files_items_fileItemId",
                        column: x => x.fileItemId,
                        principalTable: "items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "checklist_review_decisions",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    checklistAssignmentId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    checklistAssignmentItemId = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    stage = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    action = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    actorUserId = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    actorEmail = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    note = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_review_decisions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_checklist_review_decisions_checklist_assignment_items_checklistAssignmentItemId",
                        column: x => x.checklistAssignmentItemId,
                        principalTable: "checklist_assignment_items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_checklist_review_decisions_checklist_assignments_checklistAssignmentId",
                        column: x => x.checklistAssignmentId,
                        principalTable: "checklist_assignments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignment_files_file_item_id",
                table: "checklist_assignment_item_files",
                column: "fileItemId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignment_files_item_id",
                table: "checklist_assignment_item_files",
                column: "checklistAssignmentItemId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignment_items_assignment_id",
                table: "checklist_assignment_items",
                column: "checklistAssignmentId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignment_items_status",
                table: "checklist_assignment_items",
                column: "status");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignments_employee_email",
                table: "checklist_assignments",
                column: "employeeEmail");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignments_employee_user_id",
                table: "checklist_assignments",
                column: "employeeUserId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignments_head_email",
                table: "checklist_assignments",
                column: "departmentHeadEmail");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignments_head_user_id",
                table: "checklist_assignments",
                column: "departmentHeadUserId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignments_status",
                table: "checklist_assignments",
                column: "status");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_assignments_workflow",
                table: "checklist_assignments",
                column: "workflowType");

            migrationBuilder.CreateIndex(
                name: "IX_checklist_assignments_archivedItemId",
                table: "checklist_assignments",
                column: "archivedItemId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_review_decisions_assignment_id",
                table: "checklist_review_decisions",
                column: "checklistAssignmentId");

            migrationBuilder.CreateIndex(
                name: "IX_checklist_review_decisions_checklistAssignmentItemId",
                table: "checklist_review_decisions",
                column: "checklistAssignmentItemId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_template_items_template_id",
                table: "checklist_template_items",
                column: "checklistTemplateId");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_templates_active",
                table: "checklist_templates",
                column: "isActive");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_templates_department_scope",
                table: "checklist_templates",
                column: "departmentScope");

            migrationBuilder.CreateIndex(
                name: "idx_checklist_templates_workflow",
                table: "checklist_templates",
                column: "workflowType");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "checklist_assignment_item_files");

            migrationBuilder.DropTable(
                name: "checklist_review_decisions");

            migrationBuilder.DropTable(
                name: "checklist_template_items");

            migrationBuilder.DropTable(
                name: "checklist_assignment_items");

            migrationBuilder.DropTable(
                name: "checklist_templates");

            migrationBuilder.DropTable(
                name: "checklist_assignments");
        }
    }
}
