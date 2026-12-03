using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Evora.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FinanceSchedules : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "RecurringExpenses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SpaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CategoryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(19,4)", precision: 19, scale: 4, nullable: false),
                    CurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    AnchorDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Frequency = table.Column<int>(type: "int", nullable: false),
                    Interval = table.Column<int>(type: "int", nullable: false),
                    EndDate = table.Column<DateOnly>(type: "date", nullable: true),
                    TimeZone = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    State = table.Column<int>(type: "int", nullable: false),
                    ActiveFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ClientRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreateFingerprint = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecurringExpenses", x => x.Id);
                    table.UniqueConstraint("AK_RecurringExpenses_SpaceId_Id", x => new { x.SpaceId, x.Id });
                    table.CheckConstraint("CK_RecurringExpenses_Date", "[AnchorDate]>='20000101' AND [AnchorDate]<'99990101'");
                    table.CheckConstraint("CK_RecurringExpenses_Money", "[CurrencyCode] COLLATE Latin1_General_100_BIN2 IN ('TRY','EUR','USD','GBP','CHF','JPY','KWD','BHD','CLF') AND [Amount] <= 999999999999.9999 AND [Amount]=ROUND([Amount],CASE [CurrencyCode] WHEN 'JPY' THEN 0 WHEN 'KWD' THEN 3 WHEN 'BHD' THEN 3 WHEN 'CLF' THEN 4 ELSE 2 END) AND [Amount]>0");
                    table.CheckConstraint("CK_RecurringExpenses_Recurrence", "[Frequency] BETWEEN 0 AND 2 AND [Interval] BETWEEN 1 AND 1200 AND [State] BETWEEN 0 AND 2 AND [ActiveFrom]>=[AnchorDate] AND [ActiveFrom]>='20000101' AND [ActiveFrom]<'99990101' AND ([EndDate] IS NULL OR ([EndDate]>=[ActiveFrom] AND [EndDate]>='20000101' AND [EndDate]<'99990101'))");
                    table.CheckConstraint("CK_RecurringExpenses_Revision", "[Revision]>0 AND [ClientRequestId]<>'00000000-0000-0000-0000-000000000000'");
                    table.CheckConstraint("CK_RecurringExpenses_Utc", "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0");
                    table.ForeignKey(
                        name: "FK_RecurringExpenses_ExpenseCategories_SpaceId_CategoryId",
                        columns: x => new { x.SpaceId, x.CategoryId },
                        principalTable: "ExpenseCategories",
                        principalColumns: new[] { "SpaceId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_RecurringExpenses_FinanceSpaces_SpaceId_CurrencyCode",
                        columns: x => new { x.SpaceId, x.CurrencyCode },
                        principalTable: "FinanceSpaces",
                        principalColumns: new[] { "Id", "CurrencyCode" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_RecurringExpenses_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "PaymentReminders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SpaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ScheduleId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OccurrenceDate = table.Column<DateOnly>(type: "date", nullable: false),
                    DueOn = table.Column<DateOnly>(type: "date", nullable: false),
                    CategoryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(19,4)", precision: 19, scale: 4, nullable: false),
                    CurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    Status = table.Column<int>(type: "int", nullable: false),
                    SettledExpenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PaidByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PaidOn = table.Column<DateOnly>(type: "date", nullable: true),
                    PaidAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    PaymentFingerprint = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: true),
                    PaymentRequestVersion = table.Column<string>(type: "varchar(12)", unicode: false, maxLength: 12, nullable: true),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PaymentReminders", x => x.Id);
                    table.UniqueConstraint("AK_PaymentReminders_SpaceId_Id", x => new { x.SpaceId, x.Id });
                    table.CheckConstraint("CK_PaymentReminders_Date", "[OccurrenceDate]>='20000101' AND [OccurrenceDate]<'99990101' AND [DueOn]=[OccurrenceDate]");
                    table.CheckConstraint("CK_PaymentReminders_Money", "[CurrencyCode] COLLATE Latin1_General_100_BIN2 IN ('TRY','EUR','USD','GBP','CHF','JPY','KWD','BHD','CLF') AND [Amount] <= 999999999999.9999 AND [Amount]=ROUND([Amount],CASE [CurrencyCode] WHEN 'JPY' THEN 0 WHEN 'KWD' THEN 3 WHEN 'BHD' THEN 3 WHEN 'CLF' THEN 4 ELSE 2 END) AND [Amount]>0");
                    table.CheckConstraint("CK_PaymentReminders_Revision", "[Revision]>0");
                    table.CheckConstraint("CK_PaymentReminders_State", "([Status] IN (0,2) AND [SettledExpenseId] IS NULL AND [PaidByUserId] IS NULL AND [PaidOn] IS NULL AND [PaidAtUtc] IS NULL AND [PaymentFingerprint] IS NULL AND [PaymentRequestVersion] IS NULL) OR ([Status]=1 AND [SettledExpenseId] IS NOT NULL AND [PaidByUserId] IS NOT NULL AND [PaidOn] IS NOT NULL AND [PaidOn]>='20000101' AND [PaidOn]<'99990101' AND [PaidAtUtc] IS NOT NULL AND DATEPART(TZOFFSET,[PaidAtUtc])=0 AND [PaymentFingerprint] IS NOT NULL AND [PaymentRequestVersion] IS NOT NULL AND LEN([PaymentRequestVersion])=12)");
                    table.CheckConstraint("CK_PaymentReminders_Utc", "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0");
                    table.ForeignKey(
                        name: "FK_PaymentReminders_ExpenseCategories_SpaceId_CategoryId",
                        columns: x => new { x.SpaceId, x.CategoryId },
                        principalTable: "ExpenseCategories",
                        principalColumns: new[] { "SpaceId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PaymentReminders_Expenses_SpaceId_SettledExpenseId",
                        columns: x => new { x.SpaceId, x.SettledExpenseId },
                        principalTable: "Expenses",
                        principalColumns: new[] { "SpaceId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PaymentReminders_FinanceSpaces_SpaceId_CurrencyCode",
                        columns: x => new { x.SpaceId, x.CurrencyCode },
                        principalTable: "FinanceSpaces",
                        principalColumns: new[] { "Id", "CurrencyCode" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PaymentReminders_RecurringExpenses_SpaceId_ScheduleId",
                        columns: x => new { x.SpaceId, x.ScheduleId },
                        principalTable: "RecurringExpenses",
                        principalColumns: new[] { "SpaceId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PaymentReminders_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_PaymentReminders_Users_PaidByUserId",
                        column: x => x.PaidByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_CreatedByUserId",
                table: "PaymentReminders",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_PaidByUserId",
                table: "PaymentReminders",
                column: "PaidByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_ScheduleId_OccurrenceDate",
                table: "PaymentReminders",
                columns: new[] { "ScheduleId", "OccurrenceDate" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_SettledExpenseId",
                table: "PaymentReminders",
                column: "SettledExpenseId",
                unique: true,
                filter: "[SettledExpenseId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_SpaceId_CategoryId",
                table: "PaymentReminders",
                columns: new[] { "SpaceId", "CategoryId" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_SpaceId_CurrencyCode",
                table: "PaymentReminders",
                columns: new[] { "SpaceId", "CurrencyCode" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_SpaceId_ScheduleId",
                table: "PaymentReminders",
                columns: new[] { "SpaceId", "ScheduleId" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_SpaceId_SettledExpenseId",
                table: "PaymentReminders",
                columns: new[] { "SpaceId", "SettledExpenseId" });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentReminders_SpaceId_Status_DueOn_Id",
                table: "PaymentReminders",
                columns: new[] { "SpaceId", "Status", "DueOn", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_RecurringExpenses_CreatedByUserId",
                table: "RecurringExpenses",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_RecurringExpenses_SpaceId_CategoryId",
                table: "RecurringExpenses",
                columns: new[] { "SpaceId", "CategoryId" });

            migrationBuilder.CreateIndex(
                name: "IX_RecurringExpenses_SpaceId_CreatedByUserId_ClientRequestId",
                table: "RecurringExpenses",
                columns: new[] { "SpaceId", "CreatedByUserId", "ClientRequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_RecurringExpenses_SpaceId_CurrencyCode",
                table: "RecurringExpenses",
                columns: new[] { "SpaceId", "CurrencyCode" });

            migrationBuilder.CreateIndex(
                name: "IX_RecurringExpenses_SpaceId_State_Id",
                table: "RecurringExpenses",
                columns: new[] { "SpaceId", "State", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PaymentReminders");

            migrationBuilder.DropTable(
                name: "RecurringExpenses");
        }
    }
}
