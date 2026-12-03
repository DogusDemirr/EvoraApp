using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Evora.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class HouseholdTasks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "HouseholdTasks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HouseholdId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    AssignedToUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DueAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Status = table.Column<int>(type: "int", nullable: false),
                    Priority = table.Column<int>(type: "int", nullable: false),
                    RecurrenceType = table.Column<int>(type: "int", nullable: false),
                    RecurrenceInterval = table.Column<int>(type: "int", nullable: false),
                    RecurrenceAnchorUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    RecurrenceStep = table.Column<int>(type: "int", nullable: false),
                    OccurrenceNumber = table.Column<int>(type: "int", nullable: false),
                    CompletedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    CompletedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    ClientRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreateFingerprint = table.Column<string>(type: "nchar(64)", fixedLength: true, maxLength: 64, nullable: false),
                    IsDeleted = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_HouseholdTasks", x => x.Id);
                    table.CheckConstraint("CK_HouseholdTasks_Schedule", "[RecurrenceType] BETWEEN 0 AND 3 AND [RecurrenceInterval] BETWEEN 1 AND 366 AND ([RecurrenceType] <> 0 OR [RecurrenceInterval] = 1) AND ([RecurrenceType] = 0 OR ([DueAtUtc] IS NOT NULL AND [RecurrenceAnchorUtc] IS NOT NULL)) AND [RecurrenceStep] >= 0 AND [OccurrenceNumber] >= 0");
                    table.CheckConstraint("CK_HouseholdTasks_State", "[Priority] BETWEEN 0 AND 2 AND (([Status]=0 AND [CompletedAtUtc] IS NULL AND [CompletedByUserId] IS NULL) OR ([Status]=1 AND [RecurrenceType]=0 AND [CompletedAtUtc] IS NOT NULL AND [CompletedByUserId] IS NOT NULL))");
                    table.CheckConstraint("CK_HouseholdTasks_Title", "LEN(LTRIM(RTRIM([Title]))) BETWEEN 1 AND 150");
                    table.CheckConstraint("CK_HouseholdTasks_Utc", "([DueAtUtc] IS NULL OR DATEPART(TZOFFSET,[DueAtUtc])=0) AND ([RecurrenceAnchorUtc] IS NULL OR DATEPART(TZOFFSET,[RecurrenceAnchorUtc])=0)");
                    table.ForeignKey(
                        name: "FK_HouseholdTasks_Households_HouseholdId",
                        column: x => x.HouseholdId,
                        principalTable: "Households",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_HouseholdTasks_Users_AssignedToUserId",
                        column: x => x.AssignedToUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_HouseholdTasks_Users_CompletedByUserId",
                        column: x => x.CompletedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_HouseholdTasks_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TaskCompletionHistory",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TaskId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompletedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompletedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    OccurrenceDueAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    OccurrenceNumber = table.Column<int>(type: "int", nullable: false),
                    RevertedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    RevertedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TaskCompletionHistory", x => x.Id);
                    table.CheckConstraint("CK_TaskCompletionHistory_Occurrence", "[OccurrenceNumber]>=0");
                    table.CheckConstraint("CK_TaskCompletionHistory_Revert", "([RevertedAtUtc] IS NULL AND [RevertedByUserId] IS NULL) OR ([RevertedAtUtc] IS NOT NULL AND [RevertedByUserId] IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_TaskCompletionHistory_HouseholdTasks_TaskId",
                        column: x => x.TaskId,
                        principalTable: "HouseholdTasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TaskCompletionHistory_Users_CompletedByUserId",
                        column: x => x.CompletedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_TaskCompletionHistory_Users_RevertedByUserId",
                        column: x => x.RevertedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdTasks_AssignedToUserId",
                table: "HouseholdTasks",
                column: "AssignedToUserId");

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdTasks_CompletedByUserId",
                table: "HouseholdTasks",
                column: "CompletedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdTasks_CreatedByUserId",
                table: "HouseholdTasks",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdTasks_HouseholdId_AssignedToUserId_IsDeleted",
                table: "HouseholdTasks",
                columns: new[] { "HouseholdId", "AssignedToUserId", "IsDeleted" });

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdTasks_HouseholdId_CreatedByUserId_ClientRequestId",
                table: "HouseholdTasks",
                columns: new[] { "HouseholdId", "CreatedByUserId", "ClientRequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_HouseholdTasks_HouseholdId_IsDeleted_Status_DueAtUtc_Id",
                table: "HouseholdTasks",
                columns: new[] { "HouseholdId", "IsDeleted", "Status", "DueAtUtc", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_TaskCompletionHistory_CompletedByUserId",
                table: "TaskCompletionHistory",
                column: "CompletedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_TaskCompletionHistory_RevertedByUserId",
                table: "TaskCompletionHistory",
                column: "RevertedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_TaskCompletionHistory_TaskId_OccurrenceNumber",
                table: "TaskCompletionHistory",
                columns: new[] { "TaskId", "OccurrenceNumber" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TaskCompletionHistory");

            migrationBuilder.DropTable(
                name: "HouseholdTasks");
        }
    }
}
