using Evora.Domain.Auth;
using Evora.Domain.Finance;
using Evora.Domain.Households;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Evora.Infrastructure.Persistence;

public sealed class FinanceSpaceConfiguration : IEntityTypeConfiguration<FinanceSpace>
{
    public void Configure(EntityTypeBuilder<FinanceSpace> e)
    {
        e.ToTable("FinanceSpaces", t =>
        {
            t.HasCheckConstraint("CK_FinanceSpaces_Scope", "([HouseholdId] IS NULL AND [UserId] IS NOT NULL) OR ([HouseholdId] IS NOT NULL AND [UserId] IS NULL)");
            t.HasCheckConstraint("CK_FinanceSpaces_Currency", FinanceMapping.CurrencyCheck);
            t.HasCheckConstraint("CK_FinanceSpaces_Revision", "[Revision]>0");
            t.HasCheckConstraint("CK_FinanceSpaces_Utc", FinanceMapping.UtcCheck);
        });
        e.HasKey(x => x.Id); e.Property(x => x.Id).ValueGeneratedNever(); e.HasAlternateKey(x => new { x.Id, x.CurrencyCode });
        e.Property(x => x.CurrencyCode).HasMaxLength(3).IsUnicode(false); e.Property(x => x.ReportTimeZone).HasMaxLength(64).IsRequired(); e.Property(x => x.Version).IsRowVersion();
        e.HasIndex(x => x.HouseholdId).IsUnique().HasFilter("[HouseholdId] IS NOT NULL");
        e.HasIndex(x => x.UserId).IsUnique().HasFilter("[UserId] IS NOT NULL");
        e.HasOne<Household>().WithMany().HasForeignKey(x => x.HouseholdId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
internal static class FinanceMapping
{
    public const string CurrencyCheck = "[CurrencyCode] COLLATE Latin1_General_100_BIN2 IN ('TRY','EUR','USD','GBP','CHF','JPY','KWD','BHD','CLF')";
    public const string UtcCheck = "DATEPART(TZOFFSET,[CreatedAtUtc])=0 AND DATEPART(TZOFFSET,[UpdatedAtUtc])=0";
    internal const string AmountCheck = "[Amount] <= 999999999999.9999 AND [Amount]=ROUND([Amount],CASE [CurrencyCode] WHEN 'JPY' THEN 0 WHEN 'KWD' THEN 3 WHEN 'BHD' THEN 3 WHEN 'CLF' THEN 4 ELSE 2 END)";
    public static string DateCheck(string column) => $"[{column}]>='20000101' AND [{column}]<'99990101'";
    public static void Common<T>(EntityTypeBuilder<T> e) where T : class, IFinanceRow
    {
        e.HasKey(x => x.Id); e.Property(x => x.Id).ValueGeneratedNever(); e.HasAlternateKey(x => new { x.SpaceId, x.Id });
        e.Property(x => x.Version).IsRowVersion();
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
    public static void Money<T>(EntityTypeBuilder<T> e, string table, string date, bool zero) where T : class, IFinanceRequestRow
    {
        Common(e);
        e.ToTable(table, t =>
        {
            t.HasCheckConstraint($"CK_{table}_Money", CurrencyCheck + " AND " + AmountCheck + (zero ? " AND [Amount]>=0" : " AND [Amount]>0"));
            t.HasCheckConstraint($"CK_{table}_Date", DateCheck(date));
            t.HasCheckConstraint($"CK_{table}_Utc", UtcCheck);
            t.HasCheckConstraint($"CK_{table}_Revision", "[Revision]>0 AND [ClientRequestId]<>'00000000-0000-0000-0000-000000000000'");
        });
        e.Property<decimal>("Amount").HasPrecision(19, 4); e.Property<string>("CurrencyCode").HasMaxLength(3).IsUnicode(false);
        e.Property(x => x.CreateFingerprint).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
        e.HasIndex(x => new { x.SpaceId, x.CreatedByUserId, x.ClientRequestId }).IsUnique();
        e.HasOne<FinanceSpace>().WithMany().HasForeignKey("SpaceId", "CurrencyCode").HasPrincipalKey(x => new { x.Id, x.CurrencyCode }).OnDelete(DeleteBehavior.Restrict);
    }
}
public sealed class ExpenseCategoryConfiguration : IEntityTypeConfiguration<ExpenseCategory>
{
    public void Configure(EntityTypeBuilder<ExpenseCategory> e)
    {
        FinanceMapping.Common(e);
        e.ToTable("ExpenseCategories", t => { t.HasCheckConstraint("CK_ExpenseCategories_Revision", "[Revision]>0"); t.HasCheckConstraint("CK_ExpenseCategories_Utc", FinanceMapping.UtcCheck); });
        e.Property(x => x.Code).HasMaxLength(32).IsUnicode(false).IsRequired(); e.Property(x => x.Name).HasMaxLength(80);
        e.HasIndex(x => new { x.SpaceId, x.Code }).IsUnique(); e.HasOne<FinanceSpace>().WithMany().HasForeignKey(x => x.SpaceId).OnDelete(DeleteBehavior.Restrict);
    }
}
public sealed class ExpenseConfiguration : IEntityTypeConfiguration<Expense>
{
    public void Configure(EntityTypeBuilder<Expense> e)
    {
        FinanceMapping.Money(e, "Expenses", "OccurredOn", false);
        e.ToTable("Expenses", t => t.HasCheckConstraint("CK_Expenses_State", "[Status] BETWEEN 0 AND 2 AND (([Kind]=0 AND [RefundOfExpenseId] IS NULL) OR ([Kind]=1 AND [RefundOfExpenseId] IS NOT NULL AND [RefundOfExpenseId]<>[Id]))"));
        e.Property(x => x.Description).HasMaxLength(1000);
        e.HasOne<ExpenseCategory>().WithMany().HasForeignKey(x => new { x.SpaceId, x.CategoryId }).HasPrincipalKey(x => new { x.SpaceId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Expense>().WithMany().HasForeignKey(x => new { x.SpaceId, x.RefundOfExpenseId }).HasPrincipalKey(x => new { x.SpaceId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        e.HasIndex(x => new { x.SpaceId, x.Status, x.OccurredOn, x.Id });
        e.HasIndex(x => new { x.SpaceId, x.CategoryId, x.OccurredOn });
    }
}
public sealed class IncomeConfiguration : IEntityTypeConfiguration<Income>
{
    public void Configure(EntityTypeBuilder<Income> e)
    {
        FinanceMapping.Money(e, "Incomes", "ReceivedOn", false);
        e.ToTable("Incomes", t => t.HasCheckConstraint("CK_Incomes_State", "[Status] BETWEEN 0 AND 2"));
        e.Property(x => x.SourceLabel).HasMaxLength(160); e.HasIndex(x => new { x.SpaceId, x.Status, x.ReceivedOn, x.Id });
    }
}
public sealed class BudgetConfiguration : IEntityTypeConfiguration<Budget>
{
    public void Configure(EntityTypeBuilder<Budget> e)
    {
        FinanceMapping.Money(e, "Budgets", "PeriodStart", true);
        e.ToTable("Budgets", t => t.HasCheckConstraint("CK_Budgets_Period", "DAY([PeriodStart])=1 AND [PeriodEndExclusive]=DATEADD(month,1,[PeriodStart]) AND " + FinanceMapping.DateCheck("PeriodEndExclusive")));
        e.HasOne<ExpenseCategory>().WithMany().HasForeignKey(x => new { x.SpaceId, x.CategoryId }).HasPrincipalKey(x => new { x.SpaceId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        e.HasIndex(x => new { x.SpaceId, x.PeriodStart, x.CategoryId }).IsUnique().HasFilter("[IsActive]=1 AND [CategoryId] IS NOT NULL");
        e.HasIndex(x => new { x.SpaceId, x.PeriodStart }).IsUnique().HasFilter("[IsActive]=1 AND [CategoryId] IS NULL");
    }
}
public sealed class FinanceChangeConfiguration : IEntityTypeConfiguration<FinanceChange>
{
    public void Configure(EntityTypeBuilder<FinanceChange> e)
    {
        e.ToTable("FinanceChanges", t => { t.HasCheckConstraint("CK_FinanceChanges_Json", "([BeforeJson] IS NULL OR ISJSON([BeforeJson])=1) AND ISJSON([AfterJson])=1"); t.HasCheckConstraint("CK_FinanceChanges_Revision", "[Revision]>0 AND DATEPART(TZOFFSET,[AtUtc])=0"); });
        e.HasKey(x => x.Id); e.Property(x => x.Id).ValueGeneratedNever(); e.Property(x => x.EntityType).HasMaxLength(32).IsUnicode(false).IsRequired();
        e.Property(x => x.Action).HasMaxLength(32).IsUnicode(false).IsRequired(); e.Property(x => x.BeforeJson).HasMaxLength(8000); e.Property(x => x.AfterJson).HasMaxLength(8000).IsRequired();
        e.HasIndex(x => new { x.SpaceId, x.EntityType, x.EntityId, x.Revision }).IsUnique();
        e.HasOne<FinanceSpace>().WithMany().HasForeignKey(x => x.SpaceId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.ActorUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
