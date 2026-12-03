using System.Globalization;

namespace Evora.Application.Finance;

public static class ReportRules
{
    public static bool Filter(ReportFilter f) => FinanceRules.Date(f.FromDate) && FinanceRules.Date(f.ToDateExclusive) &&
        f.ToDateExclusive > f.FromDate && (f.FromDate.Year >= 9996 || f.ToDateExclusive <= f.FromDate.AddMonths(36)) &&
        f.UpcomingPage is >= 1 and <= 100000 && f.UpcomingPageSize is >= 1 and <= 100;
    public static string? Percentage(decimal spent, decimal limit, bool partial) => limit == 0 || partial ? null :
        decimal.Round(spent / limit * 100m, 2, MidpointRounding.ToEven).ToString("F2", CultureInfo.InvariantCulture);
}
public sealed partial class FinanceService
{
    public Task<FinanceResult<FinanceOverview>> ReportAsync(Guid user, Guid? house, ReportFilter f, IFinanceReports reports, CancellationToken ct) =>
        Scoped(user, house, false, async (s, _) =>
        {
            if (!ReportRules.Filter(f) || f.CurrencyCode is not null && f.CurrencyCode != s.CurrencyCode) return Bad<FinanceOverview>();
            try
            {
                var data = await reports.ReadAsync(s.Id, f, ct);
                string Money(decimal x) => FinanceRules.Amount(x, s.CurrencyCode);
                ReportTotals Totals(IEnumerable<ExpenseAggregate> expenses, IEnumerable<IncomeAggregate> incomes)
                {
                    var e = expenses.ToArray(); var i = incomes.ToArray(); var gross = e.Sum(x => x.Gross); var refunds = e.Sum(x => x.Refunds); var income = i.Sum(x => x.Amount);
                    return new(Money(gross), Money(refunds), Money(gross - refunds), Money(income), Money(income - gross + refunds), e.Sum(x => x.PurchaseCount), e.Sum(x => x.RefundCount), i.Sum(x => x.Count));
                }
                var categories = data.Expenses.GroupBy(x => x.CategoryId).Select(g =>
                {
                    var cat = data.Categories.Single(x => x.Id == g.Key); var gross = g.Sum(x => x.Gross); var refunds = g.Sum(x => x.Refunds);
                    return new CategoryReport(g.Key, cat.Code, cat.Name, Money(gross), Money(refunds), Money(gross - refunds), g.Sum(x => x.PurchaseCount), g.Sum(x => x.RefundCount));
                }).OrderBy(x => x.Code, StringComparer.Ordinal).ThenBy(x => x.CategoryId).ToArray();
                List<MonthlyReport> months = [];
                for (var month = new DateOnly(f.FromDate.Year, f.FromDate.Month, 1); month < f.ToDateExclusive; month = month.AddMonths(1))
                {
                    var end = month.AddMonths(1); var from = month < f.FromDate ? f.FromDate : month; if (end > f.ToDateExclusive) end = f.ToDateExclusive;
                    months.Add(new(month, from, end, Totals(data.Expenses.Where(x => x.Year == month.Year && x.Month == month.Month), data.Incomes.Where(x => x.Year == month.Year && x.Month == month.Month))));
                }
                var budgets = data.Budgets.Select(b =>
                {
                    var from = b.PeriodStart < f.FromDate ? f.FromDate : b.PeriodStart; var end = b.PeriodEndExclusive > f.ToDateExclusive ? f.ToDateExclusive : b.PeriodEndExclusive;
                    var partial = from != b.PeriodStart || end != b.PeriodEndExclusive;
                    var spent = data.Expenses.Where(x => x.Year == b.PeriodStart.Year && x.Month == b.PeriodStart.Month && (b.CategoryId is null || x.CategoryId == b.CategoryId)).Sum(x => x.Gross - x.Refunds);
                    var category = b.CategoryId is null ? null : data.Categories.Single(x => x.Id == b.CategoryId);
                    return new BudgetReport(b.Id, b.CategoryId, category?.Code, category?.Name, b.PeriodStart, b.PeriodEndExclusive, from, end, partial, Money(b.Amount), Money(spent), Money(b.Amount - spent), Money(Math.Max(0m, spent - b.Amount)), ReportRules.Percentage(spent, b.Amount, partial));
                }).OrderBy(x => x.PeriodStart).ThenBy(x => x.CategoryId).ThenBy(x => x.Id).ToArray();
                var upcoming = data.Upcoming;
                return FinanceResult<FinanceOverview>.Ok(new(new(s.Id, s.UserId, s.HouseholdId, s.HouseholdId is null ? "Personal" : "Household", s.CurrencyCode,
                    s.ReportTimeZone, f.FromDate, f.ToDateExclusive, "OccurredOn", "ReceivedOn", "DueOn", Now, 1, "Serializable"),
                    Totals(data.Expenses, data.Incomes), categories, months, budgets,
                    new(new(upcoming.Items.Select(p => { var cat = data.Categories.Single(x => x.Id == p.CategoryId); return new ReportPayment(p.Id, p.SpaceId, p.ScheduleId, p.CategoryId, cat.Code, cat.Name, p.OccurrenceDate, p.DueOn, Money(p.Amount), p.CurrencyCode, p.Description, p.Status.ToString()); }).ToArray(), upcoming.Page, upcoming.PageSize, upcoming.TotalCount), Money(data.PendingAmount))));
            }
            catch (FinanceReportLimitException) { return Conflict<FinanceOverview>("finance.report_too_large"); }
            catch (OverflowException) { return Conflict<FinanceOverview>("finance.report_overflow"); }
        }, ct, report: true);
}
