using Evora.Application.Finance;
using Evora.Domain.Finance;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Evora.Infrastructure.Persistence;

public sealed class SqlFinanceReports(EvoraDbContext db) : IFinanceReports
{
    public async Task<ReportData> ReadAsync(Guid space, ReportFilter f, CancellationToken ct)
    {
        // The application holds a Serializable scope transaction and current-membership app-lock.
        if (db.Database.CurrentTransaction?.GetDbTransaction().IsolationLevel != System.Data.IsolationLevel.Serializable)
            throw new InvalidOperationException("A consistent finance report transaction is required.");
        var expenses = await db.Expenses.AsNoTracking().Where(x => x.SpaceId == space && x.Status == FinanceState.Posted && x.OccurredOn >= f.FromDate && x.OccurredOn < f.ToDateExclusive)
            .GroupBy(x => new { x.OccurredOn.Year, x.OccurredOn.Month, x.CategoryId })
            .Select(g => new ExpenseAggregate(g.Key.Year, g.Key.Month, g.Key.CategoryId,
                g.Sum(x => x.Kind == ExpenseKind.Purchase ? x.Amount : 0m), g.Sum(x => x.Kind == ExpenseKind.Refund ? x.Amount : 0m),
                g.LongCount(x => x.Kind == ExpenseKind.Purchase), g.LongCount(x => x.Kind == ExpenseKind.Refund)))
            .Take(18501).ToArrayAsync(ct);
        var categoryIds = expenses.Select(x => x.CategoryId).Distinct().ToArray();
        if (expenses.Length > 18500 || categoryIds.Length > 500) throw new FinanceReportLimitException();
        var incomes = await db.Incomes.AsNoTracking().Where(x => x.SpaceId == space && x.Status == FinanceState.Posted && x.ReceivedOn >= f.FromDate && x.ReceivedOn < f.ToDateExclusive)
            .GroupBy(x => new { x.ReceivedOn.Year, x.ReceivedOn.Month }).Select(g => new IncomeAggregate(g.Key.Year, g.Key.Month, g.Sum(x => x.Amount), g.LongCount())).ToArrayAsync(ct);
        var budgets = await db.Budgets.AsNoTracking().Where(x => x.SpaceId == space && x.IsActive && x.PeriodStart < f.ToDateExclusive && x.PeriodEndExclusive > f.FromDate).Take(501).ToArrayAsync(ct);
        if (budgets.Length > 500) throw new FinanceReportLimitException();
        var pending = db.PaymentReminders.AsNoTracking().Where(x => x.SpaceId == space && x.Status == ReminderState.Pending && x.DueOn >= f.FromDate && x.DueOn < f.ToDateExclusive);
        var count = await pending.CountAsync(ct); var amount = await pending.SumAsync(x => (decimal?)x.Amount, ct) ?? 0m;
        var rows = await pending.OrderBy(x => x.DueOn).ThenBy(x => x.Id).Skip((f.UpcomingPage - 1) * f.UpcomingPageSize).Take(f.UpcomingPageSize).ToArrayAsync(ct);
        var allCategoryIds = categoryIds.Concat(budgets.Where(b => b.CategoryId != null).Select(b => b.CategoryId!.Value)).Concat(rows.Select(p => p.CategoryId)).Distinct().ToArray();
        var categories = await db.ExpenseCategories.AsNoTracking().Where(x => x.SpaceId == space && allCategoryIds.Contains(x.Id)).ToArrayAsync(ct);
        return new(expenses, incomes, categories, budgets, new(rows, f.UpcomingPage, f.UpcomingPageSize, count), amount);
    }
}
