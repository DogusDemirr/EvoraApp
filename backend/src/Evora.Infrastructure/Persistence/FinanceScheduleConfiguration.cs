using Evora.Domain.Auth;
using Evora.Domain.Finance;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Evora.Infrastructure.Persistence;

public sealed class RecurringExpenseConfiguration : IEntityTypeConfiguration<RecurringExpense>
{
    public void Configure(EntityTypeBuilder<RecurringExpense> e)
    {
        FinanceMapping.Money(e, "RecurringExpenses", "AnchorDate", false);
        e.ToTable("RecurringExpenses", t =>
        {
            t.HasCheckConstraint("CK_RecurringExpenses_Recurrence", "[Frequency] BETWEEN 0 AND 2 AND [Interval] BETWEEN 1 AND 1200 AND [State] BETWEEN 0 AND 2 AND [ActiveFrom]>=[AnchorDate] AND " + FinanceMapping.DateCheck("ActiveFrom") + " AND ([EndDate] IS NULL OR ([EndDate]>=[ActiveFrom] AND " + FinanceMapping.DateCheck("EndDate") + "))");
        });
        e.Property(x => x.TimeZone).HasMaxLength(64).IsRequired(); e.Property(x => x.Description).HasMaxLength(1000);
        e.HasOne<ExpenseCategory>().WithMany().HasForeignKey(x => new { x.SpaceId, x.CategoryId }).HasPrincipalKey(x => new { x.SpaceId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        e.HasIndex(x => new { x.SpaceId, x.State, x.Id });
    }
}
public sealed class PaymentReminderConfiguration : IEntityTypeConfiguration<PaymentReminder>
{
    public void Configure(EntityTypeBuilder<PaymentReminder> e)
    {
        FinanceMapping.Common(e);
        e.ToTable("PaymentReminders", t =>
        {
            t.HasCheckConstraint("CK_PaymentReminders_Money", FinanceMapping.CurrencyCheck + " AND " + FinanceMapping.AmountCheck + " AND [Amount]>0");
            t.HasCheckConstraint("CK_PaymentReminders_Date", FinanceMapping.DateCheck("OccurrenceDate") + " AND [DueOn]=[OccurrenceDate]");
            t.HasCheckConstraint("CK_PaymentReminders_Utc", FinanceMapping.UtcCheck);
            t.HasCheckConstraint("CK_PaymentReminders_Revision", "[Revision]>0");
            t.HasCheckConstraint("CK_PaymentReminders_State", "([Status] IN (0,2) AND [SettledExpenseId] IS NULL AND [PaidByUserId] IS NULL AND [PaidOn] IS NULL AND [PaidAtUtc] IS NULL AND [PaymentFingerprint] IS NULL AND [PaymentRequestVersion] IS NULL) OR ([Status]=1 AND [SettledExpenseId] IS NOT NULL AND [PaidByUserId] IS NOT NULL AND [PaidOn] IS NOT NULL AND " + FinanceMapping.DateCheck("PaidOn") + " AND [PaidAtUtc] IS NOT NULL AND DATEPART(TZOFFSET,[PaidAtUtc])=0 AND [PaymentFingerprint] IS NOT NULL AND [PaymentRequestVersion] IS NOT NULL AND LEN([PaymentRequestVersion])=12)");
        });
        e.Property(x => x.Amount).HasPrecision(19, 4); e.Property(x => x.CurrencyCode).HasMaxLength(3).IsUnicode(false);
        e.Property(x => x.Description).HasMaxLength(1000); e.Property(x => x.PaymentFingerprint).HasMaxLength(64).IsUnicode(false).IsFixedLength();
        e.Property(x => x.PaymentRequestVersion).HasMaxLength(12).IsUnicode(false);
        e.HasOne<FinanceSpace>().WithMany().HasForeignKey(x => new { x.SpaceId, x.CurrencyCode }).HasPrincipalKey(x => new { x.Id, x.CurrencyCode }).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<ExpenseCategory>().WithMany().HasForeignKey(x => new { x.SpaceId, x.CategoryId }).HasPrincipalKey(x => new { x.SpaceId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<RecurringExpense>().WithMany().HasForeignKey(x => new { x.SpaceId, x.ScheduleId }).HasPrincipalKey(x => new { x.SpaceId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Expense>().WithMany().HasForeignKey(x => new { x.SpaceId, x.SettledExpenseId }).HasPrincipalKey(x => new { x.SpaceId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.PaidByUserId).OnDelete(DeleteBehavior.Restrict);
        e.HasIndex(x => new { x.ScheduleId, x.OccurrenceDate }).IsUnique();
        e.HasIndex(x => x.SettledExpenseId).IsUnique().HasFilter("[SettledExpenseId] IS NOT NULL");
        e.HasIndex(x => new { x.SpaceId, x.Status, x.DueOn, x.Id });
    }
}
