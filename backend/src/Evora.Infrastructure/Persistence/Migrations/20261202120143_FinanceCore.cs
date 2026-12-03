using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Evora.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FinanceCore : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FinanceSpaces",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HouseholdId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                    ReportTimeZone = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinanceSpaces", x => x.Id);
                    table.UniqueConstraint("AK_FinanceSpaces_Id_CurrencyCode", x => new { x.Id, x.CurrencyCode });
                    table.CheckConstraint("CK_FinanceSpaces_Currency", "[CurrencyCode] COLLATE Latin1_General_100_BIN2 IN ('TRY','EUR','USD','GBP','CHF','JPY','KWD','BHD','CLF')");
                    table.CheckConstraint("CK_FinanceSpaces_Revision", "[Revision]>0");
                    table.CheckConstraint("CK_FinanceSpaces_Scope", "([HouseholdId] IS NULL AND [UserId] IS NOT NULL) OR ([HouseholdId] IS NOT NULL AND [UserId] IS NULL)");
                    table.CheckConstraint("CK_FinanceSpaces_Utc", "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0");
                    table.ForeignKey(
                        name: "FK_FinanceSpaces_Households_HouseholdId",
                        column: x => x.HouseholdId,
                        principalTable: "Households",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FinanceSpaces_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FinanceSpaces_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ExpenseCategories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SpaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    IsArchived = table.Column<bool>(type: "bit", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExpenseCategories", x => x.Id);
                    table.UniqueConstraint("AK_ExpenseCategories_SpaceId_Id", x => new { x.SpaceId, x.Id });
                    table.CheckConstraint("CK_ExpenseCategories_Revision", "[Revision]>0");
                    table.CheckConstraint("CK_ExpenseCategories_Utc", "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0");
                    table.ForeignKey(
                        name: "FK_ExpenseCategories_FinanceSpaces_SpaceId",
                        column: x => x.SpaceId,
                        principalTable: "FinanceSpaces",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ExpenseCategories_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "FinanceChanges",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SpaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EntityType = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    EntityId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    ActorUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Action = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    AtUtc = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    CorrelationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BeforeJson = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: true),
                    AfterJson = table.Column<string>(type: "nvarchar(max)", maxLength: 8000, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinanceChanges", x => x.Id);
                    table.CheckConstraint("CK_FinanceChanges_Json", "([BeforeJson] IS NULL OR ISJSON([BeforeJson])=1) AND ISJSON([AfterJson])=1");
                    table.CheckConstraint("CK_FinanceChanges_Revision", "[Revision]>0 AND DATEPART(TZOFFSET,[AtUtc])=0");
                    table.ForeignKey(
                        name: "FK_FinanceChanges_FinanceSpaces_SpaceId",
                        column: x => x.SpaceId,
                        principalTable: "FinanceSpaces",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_FinanceChanges_Users_ActorUserId",
                        column: x => x.ActorUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Incomes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SpaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(19,4)", precision: 19, scale: 4, nullable: false),
                    CurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                    ReceivedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    SourceLabel = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: true),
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
                    table.PrimaryKey("PK_Incomes", x => x.Id);
                    table.UniqueConstraint("AK_Incomes_SpaceId_Id", x => new { x.SpaceId, x.Id });
                    table.CheckConstraint("CK_Incomes_Date", "[ReceivedOn]>='20000101' AND [ReceivedOn]<'99990101'");
                    table.CheckConstraint("CK_Incomes_Money", "[CurrencyCode] COLLATE Latin1_General_100_BIN2 IN ('TRY','EUR','USD','GBP','CHF','JPY','KWD','BHD','CLF') AND [Amount] <= 999999999999.9999 AND [Amount]=ROUND([Amount],CASE [CurrencyCode] WHEN 'JPY' THEN 0 WHEN 'KWD' THEN 3 WHEN 'BHD' THEN 3 WHEN 'CLF' THEN 4 ELSE 2 END) AND [Amount]>0");
                    table.CheckConstraint("CK_Incomes_Revision", "[Revision]>0 AND [ClientRequestId]<>'00000000-0000-0000-0000-000000000000'");
                    table.CheckConstraint("CK_Incomes_State", "[Status] BETWEEN 0 AND 2");
                    table.CheckConstraint("CK_Incomes_Utc", "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0");
                    table.ForeignKey(
                        name: "FK_Incomes_FinanceSpaces_SpaceId_CurrencyCode",
                        columns: x => new { x.SpaceId, x.CurrencyCode },
                        principalTable: "FinanceSpaces",
                        principalColumns: new[] { "Id", "CurrencyCode" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Incomes_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Budgets",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SpaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CategoryId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Amount = table.Column<decimal>(type: "decimal(19,4)", precision: 19, scale: 4, nullable: false),
                    CurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                    PeriodStart = table.Column<DateOnly>(type: "date", nullable: false),
                    PeriodEndExclusive = table.Column<DateOnly>(type: "date", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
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
                    table.PrimaryKey("PK_Budgets", x => x.Id);
                    table.UniqueConstraint("AK_Budgets_SpaceId_Id", x => new { x.SpaceId, x.Id });
                    table.CheckConstraint("CK_Budgets_Date", "[PeriodStart]>='20000101' AND [PeriodStart]<'99990101'");
                    table.CheckConstraint("CK_Budgets_Money", "[CurrencyCode] COLLATE Latin1_General_100_BIN2 IN ('TRY','EUR','USD','GBP','CHF','JPY','KWD','BHD','CLF') AND [Amount] <= 999999999999.9999 AND [Amount]=ROUND([Amount],CASE [CurrencyCode] WHEN 'JPY' THEN 0 WHEN 'KWD' THEN 3 WHEN 'BHD' THEN 3 WHEN 'CLF' THEN 4 ELSE 2 END) AND [Amount]>=0");
                    table.CheckConstraint("CK_Budgets_Period", "DAY([PeriodStart])=1 AND [PeriodEndExclusive]=DATEADD(month,1,[PeriodStart]) AND [PeriodEndExclusive]>='20000101' AND [PeriodEndExclusive]<'99990101'");
                    table.CheckConstraint("CK_Budgets_Revision", "[Revision]>0 AND [ClientRequestId]<>'00000000-0000-0000-0000-000000000000'");
                    table.CheckConstraint("CK_Budgets_Utc", "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0");
                    table.ForeignKey(
                        name: "FK_Budgets_ExpenseCategories_SpaceId_CategoryId",
                        columns: x => new { x.SpaceId, x.CategoryId },
                        principalTable: "ExpenseCategories",
                        principalColumns: new[] { "SpaceId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Budgets_FinanceSpaces_SpaceId_CurrencyCode",
                        columns: x => new { x.SpaceId, x.CurrencyCode },
                        principalTable: "FinanceSpaces",
                        principalColumns: new[] { "Id", "CurrencyCode" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Budgets_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Expenses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SpaceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CategoryId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(19,4)", precision: 19, scale: 4, nullable: false),
                    CurrencyCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                    OccurredOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Kind = table.Column<int>(type: "int", nullable: false),
                    RefundOfExpenseId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Status = table.Column<int>(type: "int", nullable: false),
                    Description = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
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
                    table.PrimaryKey("PK_Expenses", x => x.Id);
                    table.UniqueConstraint("AK_Expenses_SpaceId_Id", x => new { x.SpaceId, x.Id });
                    table.CheckConstraint("CK_Expenses_Date", "[OccurredOn]>='20000101' AND [OccurredOn]<'99990101'");
                    table.CheckConstraint("CK_Expenses_Money", "[CurrencyCode] COLLATE Latin1_General_100_BIN2 IN ('TRY','EUR','USD','GBP','CHF','JPY','KWD','BHD','CLF') AND [Amount] <= 999999999999.9999 AND [Amount]=ROUND([Amount],CASE [CurrencyCode] WHEN 'JPY' THEN 0 WHEN 'KWD' THEN 3 WHEN 'BHD' THEN 3 WHEN 'CLF' THEN 4 ELSE 2 END) AND [Amount]>0");
                    table.CheckConstraint("CK_Expenses_Revision", "[Revision]>0 AND [ClientRequestId]<>'00000000-0000-0000-0000-000000000000'");
                    table.CheckConstraint("CK_Expenses_State", "[Status] BETWEEN 0 AND 2 AND (([Kind]=0 AND [RefundOfExpenseId] IS NULL) OR ([Kind]=1 AND [RefundOfExpenseId] IS NOT NULL AND [RefundOfExpenseId]<>[Id]))");
                    table.CheckConstraint("CK_Expenses_Utc", "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0");
                    table.ForeignKey(
                        name: "FK_Expenses_ExpenseCategories_SpaceId_CategoryId",
                        columns: x => new { x.SpaceId, x.CategoryId },
                        principalTable: "ExpenseCategories",
                        principalColumns: new[] { "SpaceId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Expenses_Expenses_SpaceId_RefundOfExpenseId",
                        columns: x => new { x.SpaceId, x.RefundOfExpenseId },
                        principalTable: "Expenses",
                        principalColumns: new[] { "SpaceId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Expenses_FinanceSpaces_SpaceId_CurrencyCode",
                        columns: x => new { x.SpaceId, x.CurrencyCode },
                        principalTable: "FinanceSpaces",
                        principalColumns: new[] { "Id", "CurrencyCode" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Expenses_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Budgets_CreatedByUserId",
                table: "Budgets",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Budgets_SpaceId_CategoryId",
                table: "Budgets",
                columns: new[] { "SpaceId", "CategoryId" });

            migrationBuilder.CreateIndex(
                name: "IX_Budgets_SpaceId_CreatedByUserId_ClientRequestId",
                table: "Budgets",
                columns: new[] { "SpaceId", "CreatedByUserId", "ClientRequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Budgets_SpaceId_CurrencyCode",
                table: "Budgets",
                columns: new[] { "SpaceId", "CurrencyCode" });

            migrationBuilder.CreateIndex(
                name: "IX_Budgets_SpaceId_PeriodStart",
                table: "Budgets",
                columns: new[] { "SpaceId", "PeriodStart" },
                unique: true,
                filter: "[IsActive]=1 AND [CategoryId] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Budgets_SpaceId_PeriodStart_CategoryId",
                table: "Budgets",
                columns: new[] { "SpaceId", "PeriodStart", "CategoryId" },
                unique: true,
                filter: "[IsActive]=1 AND [CategoryId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ExpenseCategories_CreatedByUserId",
                table: "ExpenseCategories",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_ExpenseCategories_SpaceId_Code",
                table: "ExpenseCategories",
                columns: new[] { "SpaceId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Expenses_CreatedByUserId",
                table: "Expenses",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Expenses_SpaceId_CategoryId_OccurredOn",
                table: "Expenses",
                columns: new[] { "SpaceId", "CategoryId", "OccurredOn" });

            migrationBuilder.CreateIndex(
                name: "IX_Expenses_SpaceId_CreatedByUserId_ClientRequestId",
                table: "Expenses",
                columns: new[] { "SpaceId", "CreatedByUserId", "ClientRequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Expenses_SpaceId_CurrencyCode",
                table: "Expenses",
                columns: new[] { "SpaceId", "CurrencyCode" });

            migrationBuilder.CreateIndex(
                name: "IX_Expenses_SpaceId_RefundOfExpenseId",
                table: "Expenses",
                columns: new[] { "SpaceId", "RefundOfExpenseId" });

            migrationBuilder.CreateIndex(
                name: "IX_Expenses_SpaceId_Status_OccurredOn_Id",
                table: "Expenses",
                columns: new[] { "SpaceId", "Status", "OccurredOn", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_FinanceChanges_ActorUserId",
                table: "FinanceChanges",
                column: "ActorUserId");

            migrationBuilder.CreateIndex(
                name: "IX_FinanceChanges_SpaceId_EntityType_EntityId_Revision",
                table: "FinanceChanges",
                columns: new[] { "SpaceId", "EntityType", "EntityId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FinanceSpaces_CreatedByUserId",
                table: "FinanceSpaces",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_FinanceSpaces_HouseholdId",
                table: "FinanceSpaces",
                column: "HouseholdId",
                unique: true,
                filter: "[HouseholdId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_FinanceSpaces_UserId",
                table: "FinanceSpaces",
                column: "UserId",
                unique: true,
                filter: "[UserId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_CreatedByUserId",
                table: "Incomes",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_SpaceId_CreatedByUserId_ClientRequestId",
                table: "Incomes",
                columns: new[] { "SpaceId", "CreatedByUserId", "ClientRequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_SpaceId_CurrencyCode",
                table: "Incomes",
                columns: new[] { "SpaceId", "CurrencyCode" });

            migrationBuilder.CreateIndex(
                name: "IX_Incomes_SpaceId_Status_ReceivedOn_Id",
                table: "Incomes",
                columns: new[] { "SpaceId", "Status", "ReceivedOn", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Budgets");

            migrationBuilder.DropTable(
                name: "Expenses");

            migrationBuilder.DropTable(
                name: "FinanceChanges");

            migrationBuilder.DropTable(
                name: "Incomes");

            migrationBuilder.DropTable(
                name: "ExpenseCategories");

            migrationBuilder.DropTable(
                name: "FinanceSpaces");
        }
    }
}
