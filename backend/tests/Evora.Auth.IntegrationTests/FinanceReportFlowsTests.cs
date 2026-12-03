using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Evora.API.Finance;
using Evora.Application.Auth;
using Evora.Application.Finance;
using Evora.Application.Households;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Xunit;
using static Evora.Auth.IntegrationTests.SqlAuthApp;

namespace Evora.Auth.IntegrationTests;

[Collection("RealSqlAuth")]
public sealed class FinanceReportFlowsTests
{
    private const string Personal = "/api/me/finance";
    private const string Range = "?fromDate=2026-01-01&toDateExclusive=2026-03-01";
    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode expected = HttpStatusCode.OK)
    { using (response) { Assert.Equal(expected, response.StatusCode); return (await response.Content.ReadFromJsonAsync<T>(CT))!; } }
    private static void Status(HttpResponseMessage response, HttpStatusCode expected) { using (response) Assert.Equal(expected, response.StatusCode); }
    private static async Task<HttpClient> User(SqlAuthApp app)
    { var c = app.Client(); var u = await app.RegisterAsync(c); var t = await LoginAsync(c, u.Email, u.Password); c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", t.AccessToken); return c; }
    private static async Task<(SpaceView Space, CategoryView[] Categories)> Setup(HttpClient c, string root = Personal, string currency = "TRY")
    {
        var space = await Read<SpaceView>(await c.PostAsJsonAsync(root + "/space", new SpaceInput(currency, "Europe/Berlin"), CT), HttpStatusCode.Created);
        return (space, (await Read<FinancePage<CategoryView>>(await c.GetAsync(root + "/categories", CT))).Items.ToArray());
    }
    private static async Task<ExpenseView> Expense(HttpClient c, Guid category, string amount, DateOnly date, string root = Personal, string status = "Posted", Guid? refund = null, string currency = "TRY") =>
        await Read<ExpenseView>(await c.PostAsJsonAsync(root + "/expenses", new CreateExpense(category, amount, currency, date, refund is null ? "Purchase" : "Refund", refund, status, null, Guid.NewGuid()), CT), HttpStatusCode.Created);
    private static async Task<HttpResponseMessage> Write(HttpClient c, HttpMethod method, string url, string version, object? body = null)
    { using var req = new HttpRequestMessage(method, url); req.Headers.TryAddWithoutValidation("If-Match", '"' + version + '"'); if (body is not null) req.Content = JsonContent.Create(body); return await c.SendAsync(req, CT); }
    private static async Task<FinanceOverview> Report(HttpClient c, string root = Personal, string range = Range) => await Read<FinanceOverview>(await c.GetAsync(root + "/reports/overview" + range, CT));

    [Fact]
    public async Task GoldenDatasetHasExactCanonicalTotalsNegativeCategoryAndZeroBudget()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync(); using var c = await User(app); var (space, cats) = await Setup(c); var a = cats[0]; var b = cats[1];
        var original = await Expense(c, a.Id, "100", new(2025, 12, 31));
        await Expense(c, a.Id, "10", new(2026, 1, 31)); await Expense(c, a.Id, "10", new(2026, 1, 31));
        await Expense(c, a.Id, "30", new(2026, 1, 31), refund: original.Id);
        await Expense(c, b.Id, "0.10", new(2026, 2, 1)); await Expense(c, b.Id, "0.20", new(2026, 2, 28));
        await Expense(c, a.Id, "9", new(2026, 1, 1), status: "Draft"); var voided = await Expense(c, a.Id, "18", new(2026, 1, 1));
        Status(await Write(c, HttpMethod.Delete, Personal + "/expenses/" + voided.Id, voided.ConcurrencyToken), HttpStatusCode.NoContent);
        await Expense(c, b.Id, "99", new(2026, 3, 1));
        foreach (var i in new[] { ("50", new DateOnly(2026, 1, 31), "Posted"), ("70", new DateOnly(2026, 2, 28), "Posted"), ("9", new DateOnly(2026, 1, 1), "Draft") })
            await Read<IncomeView>(await c.PostAsJsonAsync(Personal + "/incomes", new CreateIncome(i.Item1, "TRY", i.Item2, i.Item3, null, Guid.NewGuid()), CT), HttpStatusCode.Created);
        foreach (var budget in new[] { new CreateBudget(null, "0", "TRY", new(2026, 1, 1), new(2026, 2, 1), Guid.NewGuid()), new CreateBudget(a.Id, "100", "TRY", new(2026, 1, 1), new(2026, 2, 1), Guid.NewGuid()), new CreateBudget(b.Id, "0.20", "TRY", new(2026, 2, 1), new(2026, 3, 1), Guid.NewGuid()) })
            await Read<BudgetView>(await c.PostAsJsonAsync(Personal + "/budgets", budget, CT), HttpStatusCode.Created);
        Status(await Write(c, HttpMethod.Delete, Personal + "/categories/" + a.Id, a.ConcurrencyToken), HttpStatusCode.NoContent);
        var r = await Report(c); Assert.Equal("20.30", r.Summary.GrossExpenses); Assert.Equal("30.00", r.Summary.Refunds); Assert.Equal("-9.70", r.Summary.NetExpenses);
        Assert.Equal("120.00", r.Summary.Income); Assert.Equal("129.70", r.Summary.RecordedDifference); Assert.Equal(4, r.Summary.PurchaseCount);
        Assert.Equal("-10.00", r.Categories.Single(x => x.CategoryId == a.Id).NetExpenses); Assert.Equal(2, r.Categories.Single(x => x.CategoryId == a.Id).PurchaseCount);
        Assert.Equal(-9.70m, r.MonthlyTrend.Sum(x => decimal.Parse(x.Totals.NetExpenses, System.Globalization.CultureInfo.InvariantCulture)));
        Assert.Null(r.BudgetComparison.Single(x => x.CategoryId is null).Percentage);
        Assert.Equal("150.00", r.BudgetComparison.Single(x => x.CategoryId == b.Id).Percentage); Assert.Equal("0.10", r.BudgetComparison.Single(x => x.CategoryId == b.Id).OverBudget);
        Assert.Equal("Serializable", r.Meta.Consistency); Assert.Equal(space.Id, r.Meta.SpaceId); Assert.Equal("OccurredOn", r.Meta.ExpenseDateBasis);
        var partial = await Report(c, range: "?fromDate=2026-01-31&toDateExclusive=2026-02-01"); Assert.All(partial.BudgetComparison, x => { Assert.True(x.IsPartialPeriod); Assert.Null(x.Percentage); });
        await using var db = app.Db(); var before = await db.FinanceChanges.CountAsync(x => x.SpaceId == space.Id, CT); await Report(c);
        Assert.Equal(before, await db.FinanceChanges.CountAsync(x => x.SpaceId == space.Id, CT));
        using var response = await c.GetAsync(Personal + "/reports/summary" + Range, CT); Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }
    [Fact]
    public async Task UnpaidAndCancelledRemindersNeverBecomeActualExpensesOrDoubleCountPaid()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cats) = await Setup(c);
        var s = await Read<ScheduleView>(await c.PostAsJsonAsync(Personal + "/recurring-expenses", new ScheduleInput(cats[0].Id, "2.50", "TRY", null, new(2026, 1, 31), "Monthly", 1, null, "UTC", Guid.NewGuid()), CT), HttpStatusCode.Created);
        var preview = await Read<SchedulePreview>(await c.GetAsync(Personal + $"/recurring-expenses/{s.Id}/preview?fromDate=2026-01-01&toDateExclusive=2026-03-01", CT));
        var reminders = await Read<ReminderView[]>(await Write(c, HttpMethod.Post, Personal + $"/recurring-expenses/{s.Id}/generate", s.ConcurrencyToken, new GenerateReminders(preview.FromDate, preview.ToDateExclusive, preview.PreviewToken)));
        var r = await Report(c); Assert.Equal("0.00", r.Summary.NetExpenses); Assert.Equal("5.00", r.UpcomingPayments.PendingAmount);
        var payment = await Read<PaymentView>(await Write(c, HttpMethod.Post, Personal + $"/payment-reminders/{reminders[0].Id}/pay", reminders[0].ConcurrencyToken, new PayReminder(new(2026, 1, 31))));
        await Read<PaymentView>(await Write(c, HttpMethod.Post, Personal + $"/payment-reminders/{reminders[0].Id}/pay", reminders[0].ConcurrencyToken, new PayReminder(new(2026, 1, 31))));
        r = await Report(c); Assert.Equal("2.50", r.Summary.NetExpenses); Assert.Equal(1, r.Summary.PurchaseCount); Assert.Equal("2.50", r.UpcomingPayments.PendingAmount);
        await Read<ScheduleView>(await Write(c, HttpMethod.Post, Personal + $"/recurring-expenses/{s.Id}/state", s.ConcurrencyToken, new ScheduleTransition("Cancelled", null)));
        r = await Report(c); Assert.Equal("2.50", r.Summary.NetExpenses); Assert.Equal(0, r.UpcomingPayments.Payments.TotalCount);
        Assert.Equal(payment.Expense.Id, (await Read<ExpenseView>(await c.GetAsync(Personal + "/expenses/" + payment.Expense.Id, CT))).Id);
    }
    [Theory]
    [InlineData("JPY", "123")][InlineData("KWD", "1.234")][InlineData("CLF", "1.2345")]
    public async Task CurrencyPrecisionNeverConvertsToAnotherCurrency(string currency, string amount)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cats) = await Setup(c, currency: currency);
        await Expense(c, cats[0].Id, amount, new(2026, 1, 1), currency: currency); var report = await Report(c); Assert.Equal(amount, report.Summary.NetExpenses); Assert.Equal(currency, report.Meta.CurrencyCode);
        Status(await c.GetAsync(Personal + "/reports/overview" + Range + "&currencyCode=EUR", CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task PersonalAndHouseholdReportsRemainIsolatedAfterRevocation()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); using var outsider = await User(app);
        var h = await Read<HouseholdView>(await a.PostAsJsonAsync("/api/households", new { name = "Reports test" }, CT), HttpStatusCode.Created);
        var invite = await Read<InvitationView>(await a.PostAsJsonAsync($"/api/households/{h.Id}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.Created);
        Status(await b.PostAsJsonAsync("/api/households/invitations/accept", new { token = invite.Token }, CT), HttpStatusCode.OK);
        var root = $"/api/households/{h.Id}/finance"; var (_, shared) = await Setup(a, root); var (privateSpace, personal) = await Setup(b); await Setup(a);
        await Expense(b, personal[0].Id, "77", new(2026, 1, 1)); await Expense(a, shared[0].Id, "33", new(2026, 1, 1), root);
        Assert.Equal("0.00", (await Report(a)).Summary.NetExpenses); Assert.Equal("77.00", (await Report(b)).Summary.NetExpenses); Assert.Equal("33.00", (await Report(b, root)).Summary.NetExpenses);
        Assert.NotEqual(privateSpace.Id, (await Report(a, root)).Meta.SpaceId);
        foreach (var name in new[] { "overview", "summary", "categories", "monthly-trend", "budget-comparison", "upcoming-payments" })
            Status(await outsider.GetAsync(root + "/reports/" + name + Range, CT), HttpStatusCode.NotFound);
        var otherHouse = await Read<HouseholdView>(await outsider.PostAsJsonAsync("/api/households", new { name = "Other reports" }, CT), HttpStatusCode.Created);
        await Setup(outsider, $"/api/households/{otherHouse.Id}/finance");
        Assert.Equal("0.00", (await Report(outsider, $"/api/households/{otherHouse.Id}/finance")).Summary.NetExpenses);
        var bId = (await Read<UserProfile>(await b.GetAsync("/api/auth/me", CT))).Id; var members = await Read<MemberView[]>(await a.GetAsync($"/api/households/{h.Id}/members", CT));
        Status(await a.DeleteAsync($"/api/households/{h.Id}/members/{members.Single(x => x.UserId == bId).Id}", CT), HttpStatusCode.NoContent);
        Status(await b.GetAsync(root + "/reports/overview" + Range, CT), HttpStatusCode.NotFound); Assert.Equal("77.00", (await Report(b)).Summary.NetExpenses); Status(await b.GetAsync("/api/auth/me", CT), HttpStatusCode.OK);
    }
    [Theory]
    [InlineData("?fromDate=2026-02-30&toDateExclusive=2026-03-01")][InlineData("?fromDate=2026-01-01&toDateExclusive=2030-01-01")]
    [InlineData("?fromDate=2026-02-01&toDateExclusive=2026-01-01")][InlineData("?fromDate=2026-01-01&toDateExclusive=2026-03-01&upcomingPageSize=101")]
    public async Task InvalidRangesNeverReturnPlausibleZeroTotals(string query)
    { await using var app = new SqlAuthApp(); using var c = await User(app); await Setup(c); Status(await c.GetAsync(Personal + "/reports/overview" + query, CT), HttpStatusCode.BadRequest); }
    [Fact]
    public async Task EmptyScopeAndAnonymousRequestsHaveExplicitDifferentResults()
    {
        await using var app = new SqlAuthApp(); using var anon = app.Client(); Status(await anon.GetAsync(Personal + "/reports/overview" + Range, CT), HttpStatusCode.Unauthorized);
        using var c = await User(app); Status(await c.GetAsync(Personal + "/reports/overview" + Range, CT), HttpStatusCode.NotFound);
        await Setup(c); var r = await Report(c); Assert.Equal(0, r.Summary.PurchaseCount); Assert.Empty(r.Categories); Assert.Equal(2, r.MonthlyTrend.Count); Assert.All(r.MonthlyTrend, x => Assert.Equal("0.00", x.Totals.NetExpenses));
    }
    [Fact]
    public async Task OneHundredThousandCanonicalRowsUseSqlAggregatesAndPreserveExactTotals()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (space, cats) = await Setup(c);
        await using var db = app.Db(); db.Database.SetCommandTimeout(60);
        await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO Expenses (Id,SpaceId,CategoryId,Amount,CurrencyCode,OccurredOn,Kind,Status,CreatedByUserId,CreatedAtUtc,UpdatedAtUtc,Revision,ClientRequestId,CreateFingerprint) SELECT TOP (100000) NEWID(),{space.Id},{cats[0].Id},CAST(0.10 AS decimal(19,4)),'TRY','20260101',0,1,{space.UserId},TODATETIMEOFFSET(SYSUTCDATETIME(),0),TODATETIMEOFFSET(SYSUTCDATETIME(),0),1,NEWID(),REPLICATE('A',64) FROM sys.all_objects a CROSS JOIN sys.all_objects b;", CT);
        List<double> times = [];
        for (var i = 0; i < 17; i++) { var sw = Stopwatch.StartNew(); var r = await Report(c); sw.Stop(); Assert.Equal("10000.00", r.Summary.NetExpenses); Assert.Equal(100000, r.Summary.PurchaseCount); times.Add(sw.Elapsed.TotalMilliseconds); }
        var warm = times.Skip(1).Order().ToArray(); var p95 = warm[(int)Math.Ceiling(warm.Length * .95) - 1];
        var path = Environment.GetEnvironmentVariable("EVORA_FINANCE_BENCHMARK_OUTPUT");
        if (!string.IsNullOrEmpty(path))
        {
            await File.WriteAllTextAsync(path, JsonSerializer.Serialize(new { Rows = 100000, Samples = warm.Length, ColdMilliseconds = times[0], WarmP95Milliseconds = p95, TargetMilliseconds = 1000, MeetsTarget = times[0] < 1000 && p95 < 1000 }), CT);
            // Diagnostic plan/IO uses only this benchmark's owned scope; no user data or credentials are emitted.
            await db.Database.OpenConnectionAsync(CT); var connection = (SqlConnection)db.Database.GetDbConnection(); List<string> io = [];
            connection.InfoMessage += (_, e) => io.Add(e.Message);
            await using var command = connection.CreateCommand();
            command.CommandText = "SET STATISTICS IO ON; SET STATISTICS XML ON; SELECT YEAR(OccurredOn),MONTH(OccurredOn),CategoryId,SUM(CASE WHEN Kind=0 THEN Amount ELSE 0 END) AS Gross,SUM(CASE WHEN Kind=1 THEN Amount ELSE 0 END) AS Refunds FROM Expenses WHERE SpaceId=@space AND Status=1 AND OccurredOn>='20260101' AND OccurredOn<'20260301' GROUP BY YEAR(OccurredOn),MONTH(OccurredOn),CategoryId; SET STATISTICS XML OFF; SET STATISTICS IO OFF;";
            command.Parameters.Add(new SqlParameter("@space", System.Data.SqlDbType.UniqueIdentifier) { Value = space.Id });
            await using var reader = await command.ExecuteReaderAsync(CT);
            do { while (await reader.ReadAsync(CT)) if (reader.FieldCount == 1 && reader.GetValue(0) is string xml && xml.Contains("ShowPlanXML", StringComparison.Ordinal)) await File.WriteAllTextAsync(Path.ChangeExtension(path, ".plan.xml"), xml, CT); } while (await reader.NextResultAsync(CT));
            await File.WriteAllLinesAsync(Path.ChangeExtension(path, ".io.log"), io, CT);
        }
        Assert.Contains(app.Logs, x => x.Contains("GROUP BY", StringComparison.Ordinal));
        Assert.DoesNotContain(app.Logs, x => x.Contains("SUM(DISTINCT", StringComparison.OrdinalIgnoreCase));
    }
}
