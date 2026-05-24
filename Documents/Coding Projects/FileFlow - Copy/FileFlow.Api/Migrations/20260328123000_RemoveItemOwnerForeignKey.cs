using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FileFlow.Api.Migrations
{
    public partial class RemoveItemOwnerForeignKey : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                IF EXISTS (
                    SELECT 1
                    FROM sys.foreign_keys
                    WHERE name = 'FK_items_users_owner'
                )
                BEGIN
                    ALTER TABLE [items] DROP CONSTRAINT [FK_items_users_owner];
                END
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                IF NOT EXISTS (
                    SELECT 1
                    FROM sys.foreign_keys
                    WHERE name = 'FK_items_users_owner'
                )
                BEGIN
                    ALTER TABLE [items]
                    ADD CONSTRAINT [FK_items_users_owner]
                    FOREIGN KEY ([owner]) REFERENCES [users]([Id]);
                END
                """);
        }
    }
}
