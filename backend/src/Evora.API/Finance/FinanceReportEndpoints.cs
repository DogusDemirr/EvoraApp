using Evora.Application.Finance;

namespace Evora.API.Finance;

public static partial class FinanceEndpoints
{
    private static void MapReports(RouteGroupBuilder g)
    {
        MapReport(g, "/overview", x => x);
        MapReport(g, "/summary", x => new ReportEnvelope<ReportTotals>(x.Meta, x.Summary));
        MapReport(g, "/categories", x => new ReportEnvelope<IReadOnlyList<CategoryReport>>(x.Meta, x.Categories));
        MapReport(g, "/monthly-trend", x => new ReportEnvelope<IReadOnlyList<MonthlyReport>>(x.Meta, x.MonthlyTrend));
        MapReport(g, "/budget-comparison", x => new ReportEnvelope<IReadOnlyList<BudgetReport>>(x.Meta, x.BudgetComparison));
        MapReport(g, "/upcoming-payments", x => new ReportEnvelope<UpcomingReport>(x.Meta, x.UpcomingPayments));
    }
    private static void MapReport<T>(RouteGroupBuilder g, string path, Func<FinanceOverview, T> select) =>
        g.MapGet("/reports" + path, async (DateOnly fromDate, DateOnly toDateExclusive, HttpContext c, FinanceService s, IFinanceReports reports, CancellationToken ct,
            string? currencyCode = null, int upcomingPage = 1, int upcomingPageSize = 20) =>
        {
            var result = await s.ReportAsync(Actor(c), Household(c), new(fromDate, toDateExclusive, currencyCode, upcomingPage, upcomingPageSize), reports, ct);
            return result.Error == FinanceError.None ? Reply(FinanceResult<T>.Ok(select(result.Value!)), c) : Reply(FinanceResult<T>.Fail(result.Error, result.Code), c);
        }).Produces<T>();
}
