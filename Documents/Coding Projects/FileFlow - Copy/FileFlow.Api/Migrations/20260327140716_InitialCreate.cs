using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace FileFlow.Api.Migrations
{
    /// <inheritdoc />
    public partial class InitialCreate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "auth_roles",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    NormalizedName = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    ConcurrencyStamp = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_auth_roles", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "department_assignment_requests",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    requesterUserId = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    requesterEmail = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    requesterName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    requesterDepartment = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadUserId = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    departmentHeadEmail = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    departmentHeadName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    department = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    sourceInviteId = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    sourceInviteTokenHash = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    updatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    decidedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    decidedByUserId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    decidedByEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    decisionNote = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_department_assignment_requests", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "department_options",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    name = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    createdBy = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_department_options", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "qr_invites",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    token = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    tokenHash = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    signatureHash = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    inviteType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    createdBy = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    expiresAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    oneTime = table.Column<bool>(type: "bit", nullable: false),
                    redeemCount = table.Column<int>(type: "int", nullable: false),
                    role = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    driveId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    driveRole = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadUserId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    department = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    note = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    revokedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    redeemedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    redeemedBy = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    lastRedeemedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_qr_invites", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "users",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    name = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    department = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    photoUrl = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    password = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    role = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    orgRole = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadUserId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    departmentHeadAssignedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    deptHeadAccessMode = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    suspendedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UserName = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    NormalizedUserName = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    email = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    NormalizedEmail = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: true),
                    EmailConfirmed = table.Column<bool>(type: "bit", nullable: false),
                    passwordHash = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SecurityStamp = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ConcurrencyStamp = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    PhoneNumber = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    PhoneNumberConfirmed = table.Column<bool>(type: "bit", nullable: false),
                    TwoFactorEnabled = table.Column<bool>(type: "bit", nullable: false),
                    LockoutEnd = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    LockoutEnabled = table.Column<bool>(type: "bit", nullable: false),
                    AccessFailedCount = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_users", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "auth_role_claims",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    RoleId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    ClaimType = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ClaimValue = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_auth_role_claims", x => x.Id);
                    table.ForeignKey(
                        name: "FK_auth_role_claims_auth_roles_RoleId",
                        column: x => x.RoleId,
                        principalTable: "auth_roles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "auth_user_claims",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    UserId = table.Column<string>(type: "nvarchar(50)", nullable: false),
                    ClaimType = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ClaimValue = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_auth_user_claims", x => x.Id);
                    table.ForeignKey(
                        name: "FK_auth_user_claims_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "auth_user_logins",
                columns: table => new
                {
                    LoginProvider = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    ProviderKey = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    ProviderDisplayName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    UserId = table.Column<string>(type: "nvarchar(50)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_auth_user_logins", x => new { x.LoginProvider, x.ProviderKey });
                    table.ForeignKey(
                        name: "FK_auth_user_logins_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "auth_user_roles",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "nvarchar(50)", nullable: false),
                    RoleId = table.Column<string>(type: "nvarchar(450)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_auth_user_roles", x => new { x.UserId, x.RoleId });
                    table.ForeignKey(
                        name: "FK_auth_user_roles_auth_roles_RoleId",
                        column: x => x.RoleId,
                        principalTable: "auth_roles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_auth_user_roles_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "auth_user_tokens",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "nvarchar(50)", nullable: false),
                    LoginProvider = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Value = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_auth_user_tokens", x => new { x.UserId, x.LoginProvider, x.Name });
                    table.ForeignKey(
                        name: "FK_auth_user_tokens_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "items",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    parentId = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    name = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    description = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    type = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    owner = table.Column<string>(type: "nvarchar(50)", nullable: false),
                    department = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    modifiedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    sharedWith = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    starred = table.Column<bool>(type: "bit", nullable: true),
                    deletedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    mimeType = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    size = table.Column<double>(type: "float", nullable: true),
                    extension = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    previewUri = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    uploadCategory = table.Column<string>(type: "nvarchar(450)", nullable: false, defaultValue: "normal"),
                    storagePath = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    archiveRoot = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    documentYear = table.Column<int>(type: "int", nullable: true),
                    procurementType = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    projectName = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    documentType = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    bacResolutionNumber = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    supplierContractor = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    documentDate = table.Column<DateOnly>(type: "date", nullable: true),
                    uploadedBy = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    uploadedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_items", x => x.Id);
                    table.CheckConstraint("CK_items_uploadCategory", "[uploadCategory] IN ('normal', 'bac')");
                    table.ForeignKey(
                        name: "FK_items_items_parentId",
                        column: x => x.parentId,
                        principalTable: "items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_items_users_owner",
                        column: x => x.owner,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "password_reset_tokens",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    userId = table.Column<string>(type: "nvarchar(50)", nullable: false),
                    email = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    tokenHash = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    expiresAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    usedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_password_reset_tokens", x => x.Id);
                    table.ForeignKey(
                        name: "FK_password_reset_tokens_users_userId",
                        column: x => x.userId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "activity_logs",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    itemId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    itemName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    action = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    actor = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    timestamp = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    details = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_activity_logs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_activity_logs_items_itemId",
                        column: x => x.itemId,
                        principalTable: "items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "notifications",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    recipientEmail = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    actorEmail = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    type = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    title = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    message = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    read = table.Column<bool>(type: "bit", nullable: false),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    itemId = table.Column<string>(type: "nvarchar(450)", nullable: true),
                    itemName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    driveId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    metadata = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_notifications", x => x.Id);
                    table.ForeignKey(
                        name: "FK_notifications_items_itemId",
                        column: x => x.itemId,
                        principalTable: "items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "share_links",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    itemId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    itemName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    itemType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    targetType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    driveId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    createdBy = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    token = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    tokenHash = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    passwordHash = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    allowDownload = table.Column<bool>(type: "bit", nullable: false),
                    requireSignIn = table.Column<bool>(type: "bit", nullable: false),
                    maxViews = table.Column<int>(type: "int", nullable: true),
                    viewCount = table.Column<int>(type: "int", nullable: false),
                    createdAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    expiresAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    lastAccessedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    revokedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_share_links", x => x.Id);
                    table.ForeignKey(
                        name: "FK_share_links_items_itemId",
                        column: x => x.itemId,
                        principalTable: "items",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.InsertData(
                table: "auth_roles",
                columns: new[] { "Id", "ConcurrencyStamp", "Name", "NormalizedName" },
                values: new object[,]
                {
                    { "role-admin", null, "admin", "ADMIN" },
                    { "role-bac_secretariat", null, "bac_secretariat", "BAC_SECRETARIAT" },
                    { "role-dept_head", null, "dept_head", "DEPT_HEAD" },
                    { "role-employee", null, "employee", "EMPLOYEE" },
                    { "role-super_admin", null, "super_admin", "SUPER_ADMIN" }
                });

            migrationBuilder.CreateIndex(
                name: "idx_activity_logs_actor",
                table: "activity_logs",
                column: "actor");

            migrationBuilder.CreateIndex(
                name: "idx_activity_logs_timestamp",
                table: "activity_logs",
                column: "timestamp");

            migrationBuilder.CreateIndex(
                name: "IX_activity_logs_itemId",
                table: "activity_logs",
                column: "itemId");

            migrationBuilder.CreateIndex(
                name: "IX_auth_role_claims_RoleId",
                table: "auth_role_claims",
                column: "RoleId");

            migrationBuilder.CreateIndex(
                name: "RoleNameIndex",
                table: "auth_roles",
                column: "NormalizedName",
                unique: true,
                filter: "[NormalizedName] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_auth_user_claims_UserId",
                table: "auth_user_claims",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_auth_user_logins_UserId",
                table: "auth_user_logins",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_auth_user_roles_RoleId",
                table: "auth_user_roles",
                column: "RoleId");

            migrationBuilder.CreateIndex(
                name: "idx_department_requests_head_email",
                table: "department_assignment_requests",
                column: "departmentHeadEmail");

            migrationBuilder.CreateIndex(
                name: "idx_items_bac_resolution_number",
                table: "items",
                column: "bacResolutionNumber");

            migrationBuilder.CreateIndex(
                name: "idx_items_document_date",
                table: "items",
                column: "documentDate");

            migrationBuilder.CreateIndex(
                name: "idx_items_document_type",
                table: "items",
                column: "documentType");

            migrationBuilder.CreateIndex(
                name: "idx_items_document_year",
                table: "items",
                column: "documentYear");

            migrationBuilder.CreateIndex(
                name: "idx_items_owner",
                table: "items",
                column: "owner");

            migrationBuilder.CreateIndex(
                name: "idx_items_procurement_type",
                table: "items",
                column: "procurementType");

            migrationBuilder.CreateIndex(
                name: "idx_items_project_name",
                table: "items",
                column: "projectName");

            migrationBuilder.CreateIndex(
                name: "idx_items_supplier_contractor",
                table: "items",
                column: "supplierContractor");

            migrationBuilder.CreateIndex(
                name: "idx_items_upload_category",
                table: "items",
                column: "uploadCategory");

            migrationBuilder.CreateIndex(
                name: "IX_items_parentId",
                table: "items",
                column: "parentId");

            migrationBuilder.CreateIndex(
                name: "idx_notifications_read",
                table: "notifications",
                column: "read");

            migrationBuilder.CreateIndex(
                name: "idx_notifications_recipient",
                table: "notifications",
                column: "recipientEmail");

            migrationBuilder.CreateIndex(
                name: "IX_notifications_itemId",
                table: "notifications",
                column: "itemId");

            migrationBuilder.CreateIndex(
                name: "idx_password_tokens_email",
                table: "password_reset_tokens",
                column: "email");

            migrationBuilder.CreateIndex(
                name: "IX_password_reset_tokens_userId",
                table: "password_reset_tokens",
                column: "userId");

            migrationBuilder.CreateIndex(
                name: "idx_qr_invites_token_hash",
                table: "qr_invites",
                column: "tokenHash");

            migrationBuilder.CreateIndex(
                name: "idx_share_links_token_hash",
                table: "share_links",
                column: "tokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_share_links_itemId",
                table: "share_links",
                column: "itemId");

            migrationBuilder.CreateIndex(
                name: "EmailIndex",
                table: "users",
                column: "NormalizedEmail");

            migrationBuilder.CreateIndex(
                name: "idx_users_email",
                table: "users",
                column: "email",
                unique: true,
                filter: "[email] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "UserNameIndex",
                table: "users",
                column: "NormalizedUserName",
                unique: true,
                filter: "[NormalizedUserName] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "activity_logs");

            migrationBuilder.DropTable(
                name: "auth_role_claims");

            migrationBuilder.DropTable(
                name: "auth_user_claims");

            migrationBuilder.DropTable(
                name: "auth_user_logins");

            migrationBuilder.DropTable(
                name: "auth_user_roles");

            migrationBuilder.DropTable(
                name: "auth_user_tokens");

            migrationBuilder.DropTable(
                name: "department_assignment_requests");

            migrationBuilder.DropTable(
                name: "department_options");

            migrationBuilder.DropTable(
                name: "notifications");

            migrationBuilder.DropTable(
                name: "password_reset_tokens");

            migrationBuilder.DropTable(
                name: "qr_invites");

            migrationBuilder.DropTable(
                name: "share_links");

            migrationBuilder.DropTable(
                name: "auth_roles");

            migrationBuilder.DropTable(
                name: "items");

            migrationBuilder.DropTable(
                name: "users");
        }
    }
}
