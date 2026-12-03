using Evora.Domain.Finance;

namespace Evora.Application.Finance;

public sealed record ReportFilter(DateOnly FromDate, DateOnly ToDateExclusive, string? CurrencyCode = null, int UpcomingPage = 1, int UpcomingPageSize = 20);
public sealed record ReportMeta(Guid SpaceId, Guid? UserId, Guid? HouseholdId, string ScopeKind, string CurrencyCode, string ReportTimeZone,
    DateOnly FromDate, DateOnly ToDateExclusive, string ExpenseDateBasis, string IncomeDateBasis, string ReminderDateBasis,
    DateTimeOffset GeneratedAtUtc, int ReportVersion, string Consistency);
public sealed record ReportTotals(string GrossExpenses, string Refunds, string NetExpenses, string Income, string RecordedDifference, long PurchaseCount, long RefundCount, long IncomeCount);
public sealed record CategoryReport(Guid CategoryId, string Code, string? Name, string GrossExpenses, string Refunds, string NetExpenses, long PurchaseCount, long RefundCount);
public sealed record MonthlyReport(DateOnly Month, DateOnly FromDate, DateOnly ToDateExclusive, ReportTotals Totals);
public sealed record BudgetReport(Guid Id, Guid? CategoryId, string? CategoryCode, string? CategoryName, DateOnly PeriodStart, DateOnly PeriodEndExclusive,
    DateOnly ComparisonFromDate, DateOnly ComparisonToDateExclusive, bool IsPartialPeriod, string Amount, string Spent,
    string Remaining, string OverBudget, string? Percentage);
public sealed record ReportPayment(Guid Id, Guid SpaceId, Guid ScheduleId, Guid CategoryId, string CategoryCode, string? CategoryName,
    DateOnly OccurrenceDate, DateOnly DueOn, string Amount, string CurrencyCode, string? Description, string Status);
public sealed record UpcomingReport(FinancePage<ReportPayment> Payments, string PendingAmount);
public sealed record FinanceOverview(ReportMeta Meta, ReportTotals Summary, IReadOnlyList<CategoryReport> Categories,
    IReadOnlyList<MonthlyReport> MonthlyTrend, IReadOnlyList<BudgetReport> BudgetComparison, UpcomingReport UpcomingPayments);
public sealed record ReportEnvelope<T>(ReportMeta Meta, T Data);
public sealed record ExpenseAggregate(int Year, int Month, Guid CategoryId, decimal Gross, decimal Refunds, long PurchaseCount, long RefundCount);
public sealed record IncomeAggregate(int Year, int Month, decimal Amount, long Count);
public sealed record ReportData(IReadOnlyList<ExpenseAggregate> Expenses, IReadOnlyList<IncomeAggregate> Incomes,
    IReadOnlyList<ExpenseCategory> Categories, IReadOnlyList<Budget> Budgets, FinancePage<PaymentReminder> Upcoming, decimal PendingAmount);
public interface IFinanceReports { Task<ReportData> ReadAsync(Guid space, ReportFilter filter, CancellationToken ct); }
public sealed class FinanceReportLimitException : Exception;
