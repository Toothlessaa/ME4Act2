using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FileFlow.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDeptHeadRenameDeletePermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "deptHeadCanDelete",
                table: "users",
                type: "bit",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "deptHeadCanRename",
                table: "users",
                type: "bit",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "deptHeadCanDelete",
                table: "users");

            migrationBuilder.DropColumn(
                name: "deptHeadCanRename",
                table: "users");
        }
    }
}
