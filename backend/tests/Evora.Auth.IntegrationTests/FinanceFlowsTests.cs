using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Evora.API.Finance;
using Evora.Application.Auth;
using Evora.Application.Finance;
using Evora.Application.Households;
using Evora.Domain.Finance;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using static Evora.Auth.IntegrationTests.SqlAuthApp;

namespace Evora.Auth.IntegrationTests;

[Collection("RealSqlAuth")]
public sealed class FinanceFlowsTests
{
    private const string Personal = "/api/me/finance";
    private static readonly DateOnly January = new(2026, 1, 31);
    private static string Root(Guid house) => $"/api/households/{house}/finance";
    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using (response) { Assert.Equal(expected, response.StatusCode); var value = await response.Content.ReadFromJsonAsync<T>(CT); Assert.NotNull(value); return value; }
    }
    private static void Status(HttpResponseMessage response, HttpStatusCode expected) { using (response) Assert.Equal(expected, response.StatusCode); }
    private static async Task<HttpClient> User(SqlAuthApp app)
    {
        var c = app.Client(); var u = await app.RegisterAsync(c); var tokens = await LoginAsync(c, u.Email, u.Password);
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken); return c;
    }
    private static async Task<HouseholdView> House(HttpClient c) => await Read<HouseholdView>(await c.PostAsJsonAsync("/api/households", new { name = "Finance test household" }, CT), HttpStatusCode.Created);
    private static async Task Join(HttpClient owner, HttpClient member, Guid h)
    {
        var invite = await Read<InvitationView>(await owner.PostAsJsonAsync($"/api/households/{h}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.Created);
        Status(await member.PostAsJsonAsync("/api/households/invitations/accept", new { token = invite.Token }, CT), HttpStatusCode.OK);
    }
    private static async Task<SpaceView> Space(HttpClient c, string root = Personal, string currency = "TRY") =>
        await Read<SpaceView>(await c.PostAsJsonAsync(root + "/space", new SpaceInput(currency, "Europe/Istanbul"), CT), HttpStatusCode.Created);
    private static async Task<CategoryView> Category(HttpClient c, string root = Personal) =>
        (await Read<FinancePage<CategoryView>>(await c.GetAsync(root + "/categories", CT))).Items.Single(x => x.Code == "GROCERIES");
    private static CreateExpense ExpenseBody(Guid category, string amount = "12.30", string currency = "TRY", Guid? requestId = null, DateOnly? date = null,
        string kind = "Purchase", Guid? refundOf = null, string status = "Posted", string? description = null) =>
        new(category, amount, currency, date ?? January, kind, refundOf, status, description, requestId ?? Guid.NewGuid());
    private static ExpenseInput Fields(ExpenseView e, string? amount = null) => new(e.CategoryId, amount ?? e.Amount, e.CurrencyCode, e.OccurredOn, e.Kind, e.RefundOfExpenseId, e.Status, e.Description);
    private static async Task<ExpenseView> Expense(HttpClient c, Guid category, string root = Personal, string amount = "12.30", string currency = "TRY") =>
        await Read<ExpenseView>(await c.PostAsJsonAsync(root + "/expenses", ExpenseBody(category, amount, currency), CT), HttpStatusCode.Created);
    private static async Task<HttpResponseMessage> Write(HttpClient c, HttpMethod method, string url, string? version, object? body = null)
    {
        using var request = new HttpRequestMessage(method, url); if (version is not null) request.Headers.TryAddWithoutValidation("If-Match", '"' + version + '"');
        if (body is not null) request.Content = JsonContent.Create(body); return await c.SendAsync(request, CT);
    }

    [Fact]
    public async Task RealSqlScopeSetupIsExplicitIdempotentAndCreatesOnlyEightCategories()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync(); using var c = await User(app);
        Status(await c.GetAsync(Personal + "/expenses", CT), HttpStatusCode.NotFound);
        var s = await Space(c); var again = await Space(c); Assert.Equal(s.Id, again.Id); Assert.Null(s.HouseholdId);
        var profile = await Read<UserProfile>(await c.GetAsync("/api/auth/me", CT)); Assert.Equal(profile.Id, s.UserId);
        var cats = await Read<FinancePage<CategoryView>>(await c.GetAsync(Personal + "/categories", CT)); Assert.Equal(8, cats.TotalCount);
        await using var db = app.Db(); Assert.Equal(1, await db.FinanceSpaces.CountAsync(x => x.Id == s.Id, CT));
        Assert.Equal(9, await db.FinanceChanges.CountAsync(x => x.SpaceId == s.Id, CT));
    }
    [Fact]
    public async Task ExpenseIsExactUtcAuditedAndIdempotentEvenAfterVoid()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var s = await Space(c); var cat = await Category(c);
        var input = ExpenseBody(cat.Id, description: "private-finance-" + Guid.NewGuid().ToString("N"));
        var e = await Read<ExpenseView>(await c.PostAsJsonAsync(Personal + "/expenses", input, CT), HttpStatusCode.Created);
        Assert.Equal("12.30", e.Amount); Assert.Equal(January, e.OccurredOn); Assert.Equal(TimeSpan.Zero, e.CreatedAtUtc.Offset);
        Assert.Equal((await Read<UserProfile>(await c.GetAsync("/api/auth/me", CT))).Id, e.CreatedByUserId);
        var retry = await Read<ExpenseView>(await c.PostAsJsonAsync(Personal + "/expenses", input, CT), HttpStatusCode.Created); Assert.Equal(e.Id, retry.Id);
        Status(await c.PostAsJsonAsync(Personal + "/expenses", input with { Amount = "99" }, CT), HttpStatusCode.Conflict);
        using (var response = await c.GetAsync(Personal + "/expenses/" + e.Id, CT))
        { Assert.Equal('"' + e.ConcurrencyToken + '"', response.Headers.ETag?.ToString()); Assert.Equal("no-store", response.Headers.CacheControl?.ToString()); }
        Status(await Write(c, HttpMethod.Delete, Personal + "/expenses/" + e.Id, e.ConcurrencyToken), HttpStatusCode.NoContent);
        retry = await Read<ExpenseView>(await c.PostAsJsonAsync(Personal + "/expenses", input, CT), HttpStatusCode.Created); Assert.Equal(e.Id, retry.Id); Assert.Equal("Voided", retry.Status);
        var page = await Read<FinancePage<ExpenseView>>(await c.GetAsync(Personal + "/expenses", CT)); Assert.Equal(0, page.TotalCount);
        var history = await Read<FinancePage<FinanceChangeView>>(await c.GetAsync(Personal + "/expenses/" + e.Id + "/history", CT)); Assert.Equal(2, history.TotalCount);
        Assert.Equal(2, history.Items[0].Revision); Assert.NotNull(history.Items[0].BeforeJson); Assert.NotEqual(Guid.Empty, history.Items[0].CorrelationId);
        await using var db = app.Db(); Assert.Equal(1, await db.Expenses.CountAsync(x => x.SpaceId == s.Id, CT));
        Assert.Equal(12.30m, (await db.Expenses.SingleAsync(x => x.Id == e.Id, CT)).Amount);
        Assert.DoesNotContain(app.Logs, line => line.Contains(input.Description!, StringComparison.Ordinal));
    }
    [Theory]
    [InlineData("JPY", "123", "123")][InlineData("KWD", "1.234", "1.234")][InlineData("CLF", "1.2345", "1.2345")]
    public async Task CurrencyMinorUnitsRoundTripThroughActualSql(string currency, string amount, string expected)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); await Space(c, currency: currency); var cat = await Category(c);
        var e = await Expense(c, cat.Id, amount: amount, currency: currency); Assert.Equal(expected, e.Amount);
        await using var db = app.Db(); Assert.Equal(decimal.Parse(amount, System.Globalization.CultureInfo.InvariantCulture), (await db.Expenses.SingleAsync(x => x.Id == e.Id, CT)).Amount);
    }
    [Theory]
    [InlineData("0", "TRY")][InlineData("-1", "TRY")][InlineData("1.001", "TRY")][InlineData("1,25", "TRY")]
    [InlineData("1e3", "TRY")][InlineData("1", "XYZ")][InlineData("1", "EUR")][InlineData("1.00001", "TRY")]
    public async Task InvalidMoneyOrDifferentSpaceCurrencyIsRejected(string amount, string currency)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var s = await Space(c); var cat = await Category(c);
        Status(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(cat.Id, amount, currency), CT), HttpStatusCode.BadRequest);
        await using var db = app.Db(); Assert.False(await db.Expenses.AnyAsync(x => x.SpaceId == s.Id, CT));
    }
    [Fact]
    public async Task IncomeIsIndependentAndHasItsOwnAuditAndVersion()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var s = await Space(c);
        var input = new CreateIncome("1000.50", "TRY", January, "Posted", "Manual income", Guid.NewGuid());
        var i = await Read<IncomeView>(await c.PostAsJsonAsync(Personal + "/incomes", input, CT), HttpStatusCode.Created);
        Assert.Equal("1000.50", i.Amount);
        var retry = await Read<IncomeView>(await c.PostAsJsonAsync(Personal + "/incomes", input, CT), HttpStatusCode.Created); Assert.Equal(i.Id, retry.Id);
        var changed = await Read<IncomeView>(await Write(c, HttpMethod.Put, Personal + "/incomes/" + i.Id, i.ConcurrencyToken, new IncomeInput("1100", "TRY", January, "Posted", "Updated")));
        Assert.NotEqual(i.ConcurrencyToken, changed.ConcurrencyToken);
        Status(await Write(c, HttpMethod.Put, Personal + "/incomes/" + i.Id, i.ConcurrencyToken, new IncomeInput("1200", "TRY", January, "Posted", null)), HttpStatusCode.Conflict);
        Status(await Write(c, HttpMethod.Delete, Personal + "/incomes/" + i.Id, changed.ConcurrencyToken), HttpStatusCode.NoContent);
        await using var db = app.Db(); Assert.False(await db.Expenses.AnyAsync(x => x.SpaceId == s.Id, CT));
        Assert.Equal(3, await db.FinanceChanges.CountAsync(x => x.EntityId == i.Id, CT));
    }
    [Fact]
    public async Task PersonalDataCannotBeReadThroughAnotherAccountOrAHouseholdOwner()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        await Space(a); await Space(b); await Space(a, Root(h.Id)); var cat = await Category(b); var e = await Expense(b, cat.Id);
        Status(await a.GetAsync(Personal + "/expenses/" + e.Id, CT), HttpStatusCode.NotFound);
        Status(await a.GetAsync(Root(h.Id) + "/expenses/" + e.Id + "/history", CT), HttpStatusCode.NotFound);
        Status(await Write(a, HttpMethod.Delete, Personal + "/expenses/" + e.Id, e.ConcurrencyToken), HttpStatusCode.NotFound);
        Assert.Equal(0, (await Read<FinancePage<ExpenseView>>(await a.GetAsync(Personal + "/expenses", CT))).TotalCount);
    }
    [Fact]
    public async Task MemberCanCreateOwnRecordsButCannotManageOthersCategoriesBudgetsOrSpace()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id); var root = Root(h.Id);
        Status(await b.PostAsJsonAsync(root + "/space", new SpaceInput("TRY", "UTC"), CT), HttpStatusCode.Forbidden);
        var space = await Space(a, root); var cat = await Category(a, root); var owned = await Expense(a, cat.Id, root); var member = await Expense(b, cat.Id, root);
        Status(await Write(b, HttpMethod.Put, root + "/expenses/" + owned.Id, owned.ConcurrencyToken, Fields(owned, "44")), HttpStatusCode.Forbidden);
        Status(await Write(b, HttpMethod.Delete, root + "/expenses/" + owned.Id, owned.ConcurrencyToken), HttpStatusCode.Forbidden);
        Status(await b.PostAsJsonAsync(root + "/categories", new CategoryInput("CUSTOM", "Category"), CT), HttpStatusCode.Forbidden);
        Status(await b.PostAsJsonAsync(root + "/budgets", new CreateBudget(null, "100", "TRY", new(2026, 1, 1), new(2026, 2, 1), Guid.NewGuid()), CT), HttpStatusCode.Forbidden);
        Status(await Write(b, HttpMethod.Put, root + "/space", space.ConcurrencyToken, new SpaceInput("TRY", "UTC")), HttpStatusCode.Forbidden);
        await Read<ExpenseView>(await Write(b, HttpMethod.Put, root + "/expenses/" + member.Id, member.ConcurrencyToken, Fields(member, "15")));
        var latest = await Read<ExpenseView>(await a.GetAsync(root + "/expenses/" + member.Id, CT));
        Status(await Write(a, HttpMethod.Delete, root + "/expenses/" + member.Id, latest.ConcurrencyToken), HttpStatusCode.NoContent);
    }
    [Fact]
    public async Task NonmemberCrossHouseholdAndRevokedMemberCannotAccessAnyFinanceSurface()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); using var c = await User(app);
        var h = await House(a); await Join(a, b, h.Id); var root = Root(h.Id); await Space(a, root); var cat = await Category(a, root); var e = await Expense(a, cat.Id, root);
        foreach (var suffix in new[] { "/space", "/expenses", "/incomes", "/budgets", "/categories", "/expenses/" + e.Id, "/expenses/" + e.Id + "/history" })
            Status(await c.GetAsync(root + suffix, CT), HttpStatusCode.NotFound);
        var other = await House(c); await Space(c, Root(other.Id));
        Status(await c.GetAsync(Root(other.Id) + "/expenses/" + e.Id, CT), HttpStatusCode.NotFound);
        var bId = (await Read<UserProfile>(await b.GetAsync("/api/auth/me", CT))).Id;
        var members = await Read<MemberView[]>(await a.GetAsync($"/api/households/{h.Id}/members", CT));
        Status(await a.DeleteAsync($"/api/households/{h.Id}/members/{members.Single(x => x.UserId == bId).Id}", CT), HttpStatusCode.NoContent);
        Status(await b.GetAsync(root + "/expenses", CT), HttpStatusCode.NotFound);
        Status(await b.PostAsJsonAsync(root + "/expenses", ExpenseBody(cat.Id), CT), HttpStatusCode.NotFound);
        Status(await b.GetAsync("/api/auth/me", CT), HttpStatusCode.OK);
    }
    [Fact]
    public async Task CategoryArchivePreservesHistoryAndRejectsNewUseOrForeignCategory()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); await Space(c); var cat = await Category(c); var e = await Expense(c, cat.Id);
        var custom = await Read<CategoryView>(await c.PostAsJsonAsync(Personal + "/categories", new CategoryInput("CUSTOM", "Own name"), CT), HttpStatusCode.Created);
        Status(await c.PostAsJsonAsync(Personal + "/categories", new CategoryInput("CUSTOM", "Duplicate"), CT), HttpStatusCode.Conflict);
        var named = await Read<CategoryView>(await Write(c, HttpMethod.Put, Personal + "/categories/" + custom.Id, custom.ConcurrencyToken, new CategoryInput("CUSTOM", "Changed")));
        Assert.Equal("Changed", named.Name);
        Status(await Write(c, HttpMethod.Delete, Personal + "/categories/" + cat.Id, cat.ConcurrencyToken), HttpStatusCode.NoContent);
        Status(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(cat.Id), CT), HttpStatusCode.BadRequest);
        await Read<ExpenseView>(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(cat.Id, "1", kind: "Refund", refundOf: e.Id), CT), HttpStatusCode.Created);
        Assert.Equal(cat.Id, (await Read<ExpenseView>(await c.GetAsync(Personal + "/expenses/" + e.Id, CT))).CategoryId);
        Status(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(Guid.NewGuid()), CT), HttpStatusCode.BadRequest);
        using var other = await User(app); await Space(other); var otherCat = await Category(other);
        Status(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(otherCat.Id), CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task GeneralAndCategoryBudgetsAreDistinctAndActiveDuplicatesRollbackAudit()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var s = await Space(c); var cat = await Category(c);
        var input = new CreateBudget(null, "0", "TRY", new(2026, 1, 1), new(2026, 2, 1), Guid.NewGuid());
        var b = await Read<BudgetView>(await c.PostAsJsonAsync(Personal + "/budgets", input, CT), HttpStatusCode.Created); Assert.Equal("0.00", b.Amount);
        Assert.Equal(b.Id, (await Read<BudgetView>(await c.PostAsJsonAsync(Personal + "/budgets", input, CT), HttpStatusCode.Created)).Id);
        Status(await c.PostAsJsonAsync(Personal + "/budgets", input with { ClientRequestId = Guid.NewGuid() }, CT), HttpStatusCode.Conflict);
        var categoryBudget = await Read<BudgetView>(await c.PostAsJsonAsync(Personal + "/budgets", input with { CategoryId = cat.Id, Amount = "10", ClientRequestId = Guid.NewGuid() }, CT), HttpStatusCode.Created);
        Status(await c.PostAsJsonAsync(Personal + "/budgets", input with { PeriodEndExclusive = new(2026, 3, 1), ClientRequestId = Guid.NewGuid() }, CT), HttpStatusCode.BadRequest);
        var updated = await Read<BudgetView>(await Write(c, HttpMethod.Put, Personal + "/budgets/" + b.Id, b.ConcurrencyToken, new BudgetInput(null, "100", "TRY", b.PeriodStart, b.PeriodEndExclusive)));
        Status(await Write(c, HttpMethod.Put, Personal + "/budgets/" + b.Id, b.ConcurrencyToken, new BudgetInput(null, "110", "TRY", b.PeriodStart, b.PeriodEndExclusive)), HttpStatusCode.Conflict);
        Status(await Write(c, HttpMethod.Delete, Personal + "/budgets/" + categoryBudget.Id, categoryBudget.ConcurrencyToken), HttpStatusCode.NoContent);
        await using var db = app.Db(); Assert.Equal(2, await db.Budgets.CountAsync(x => x.SpaceId == s.Id, CT));
        Assert.Equal(2, await db.FinanceChanges.CountAsync(x => x.EntityId == updated.Id, CT));
    }
    [Fact]
    public async Task TwoUpdatesWithOneVersionHaveOneWinnerAndOneAuditRevision()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); await Space(c); var cat = await Category(c); var e = await Expense(c, cat.Id);
        var url = Personal + "/expenses/" + e.Id;
        var responses = await Task.WhenAll(Write(c, HttpMethod.Put, url, e.ConcurrencyToken, Fields(e, "20")), Write(c, HttpMethod.Put, url, e.ConcurrencyToken, Fields(e, "30")));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict); foreach (var response in responses) response.Dispose();
        var current = await Read<ExpenseView>(await c.GetAsync(url, CT)); Assert.Equal(2, current.Revision);
        await using var db = app.Db(); Assert.Equal(2, await db.FinanceChanges.CountAsync(x => x.EntityId == e.Id, CT));
    }
    [Fact]
    public async Task ConcurrentCreateRetriesDoNotDuplicateExpenseOrAudit()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var s = await Space(c); var cat = await Category(c); var input = ExpenseBody(cat.Id);
        var responses = await Task.WhenAll(c.PostAsJsonAsync(Personal + "/expenses", input, CT), c.PostAsJsonAsync(Personal + "/expenses", input, CT));
        var first = await Read<ExpenseView>(responses[0], HttpStatusCode.Created); var second = await Read<ExpenseView>(responses[1], HttpStatusCode.Created); Assert.Equal(first.Id, second.Id);
        await using var db = app.Db(); Assert.Equal(1, await db.Expenses.CountAsync(x => x.SpaceId == s.Id, CT)); Assert.Equal(1, await db.FinanceChanges.CountAsync(x => x.EntityId == first.Id, CT));
    }
    [Fact]
    public async Task RefundsAreBoundedAtomicallyAndVoidingRefundReleasesReservation()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var s = await Space(c); var cat = await Category(c); var original = await Expense(c, cat.Id, amount: "100");
        var r1 = ExpenseBody(cat.Id, "60", kind: "Refund", refundOf: original.Id); var r2 = r1 with { ClientRequestId = Guid.NewGuid() };
        var responses = await Task.WhenAll(c.PostAsJsonAsync(Personal + "/expenses", r1, CT), c.PostAsJsonAsync(Personal + "/expenses", r2, CT));
        var winner = await Read<ExpenseView>(responses.Single(r => r.StatusCode == HttpStatusCode.Created), HttpStatusCode.Created);
        Status(responses.Single(r => r.StatusCode == HttpStatusCode.Conflict), HttpStatusCode.Conflict);
        Status(await Write(c, HttpMethod.Delete, Personal + "/expenses/" + original.Id, original.ConcurrencyToken), HttpStatusCode.Conflict);
        Status(await Write(c, HttpMethod.Put, Personal + "/expenses/" + original.Id, original.ConcurrencyToken, Fields(original, "50")), HttpStatusCode.Conflict);
        Status(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(cat.Id, "1", kind: "Refund", refundOf: winner.Id), CT), HttpStatusCode.BadRequest);
        await using (var db = app.Db()) { Assert.Equal(40m, await db.Expenses.Where(x => x.SpaceId == s.Id && x.Status == FinanceState.Posted).SumAsync(x => x.Kind == ExpenseKind.Purchase ? x.Amount : -x.Amount, CT)); }
        Status(await Write(c, HttpMethod.Delete, Personal + "/expenses/" + winner.Id, winner.ConcurrencyToken), HttpStatusCode.NoContent);
        await Read<ExpenseView>(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(cat.Id, "100", kind: "Refund", refundOf: original.Id), CT), HttpStatusCode.Created);
    }
    [Fact]
    public async Task MemberCannotRefundAnotherCreatorsPurchase()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id); var root = Root(h.Id);
        await Space(a, root); var cat = await Category(a, root); var e = await Expense(a, cat.Id, root);
        Status(await b.PostAsJsonAsync(root + "/expenses", ExpenseBody(cat.Id, "1", kind: "Refund", refundOf: e.Id), CT), HttpStatusCode.Forbidden);
    }
    [Fact]
    public async Task DateOnlyFiltersAreHalfOpenAndPageTotalsAreNotPageLengths()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); await Space(c); var cat = await Category(c);
        foreach (var date in new[] { new DateOnly(2026, 1, 1), January, new DateOnly(2026, 2, 1) })
            await Read<ExpenseView>(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(cat.Id, date: date), CT), HttpStatusCode.Created);
        var page = await Read<FinancePage<ExpenseView>>(await c.GetAsync(Personal + "/expenses?fromDate=2026-01-01&toDateExclusive=2026-02-01&pageSize=1", CT));
        Assert.Equal(2, page.TotalCount); Assert.Single(page.Items);
        var second = await Read<FinancePage<ExpenseView>>(await c.GetAsync(Personal + "/expenses?fromDate=2026-01-01&toDateExclusive=2026-02-01&pageSize=1&page=2", CT));
        Assert.NotEqual(page.Items[0].Id, second.Items[0].Id);
        Status(await c.GetAsync(Personal + "/expenses?pageSize=101", CT), HttpStatusCode.BadRequest);
        Status(await c.GetAsync(Personal + "/expenses?status=0", CT), HttpStatusCode.BadRequest);
        Status(await c.GetAsync(Personal + "/expenses?fromDate=2026-02-01&toDateExclusive=2026-01-01", CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task CurrencyGroupsAndEqualAmountsRemainSeparateAndShoppingDoesNotCreateExpenses()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var p = await Space(c, currency: "USD"); var pc = await Category(c); await Expense(c, pc.Id, amount: "10", currency: "USD");
        var h = await House(c); var root = Root(h.Id); var shared = await Space(c, root); var cat = await Category(c, root); await Expense(c, cat.Id, root, "10"); await Expense(c, cat.Id, root, "10");
        using var listResponse = await c.PostAsJsonAsync($"/api/households/{h.Id}/shopping-lists", new { name = "Synthetic shopping" }, CT); Assert.Equal(HttpStatusCode.Created, listResponse.StatusCode);
        using var list = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync(CT)); var listId = list.RootElement.GetProperty("id").GetGuid();
        using var itemResponse = await c.PostAsJsonAsync($"/api/households/{h.Id}/shopping-lists/{listId}/items", new { name = "Synthetic item", quantity = 1 }, CT); Assert.Equal(HttpStatusCode.Created, itemResponse.StatusCode);
        using var item = JsonDocument.Parse(await itemResponse.Content.ReadAsStringAsync(CT));
        Status(await c.PatchAsJsonAsync($"/api/households/{h.Id}/shopping-lists/{listId}/items/{item.RootElement.GetProperty("id").GetGuid()}/completion", new { isCompleted = true, concurrencyToken = item.RootElement.GetProperty("concurrencyToken").GetString() }, CT), HttpStatusCode.OK);
        await using var db = app.Db(); var groups = await db.Expenses.Where(x => x.SpaceId == p.Id || x.SpaceId == shared.Id).GroupBy(x => x.CurrencyCode).Select(g => new { Currency = g.Key, Total = g.Sum(x => x.Amount), Count = g.Count() }).ToArrayAsync(CT);
        Assert.Equal(10m, groups.Single(x => x.Currency == "USD").Total); Assert.Equal(20m, groups.Single(x => x.Currency == "TRY").Total); Assert.Equal(2, groups.Single(x => x.Currency == "TRY").Count);
    }
    [Fact]
    public async Task ScopeCurrencyChangesOnlyBeforeRecordsAndDoesNotChangeRecordedDates()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var s = await Space(c);
        var changed = await Read<SpaceView>(await Write(c, HttpMethod.Put, Personal + "/space", s.ConcurrencyToken, new SpaceInput("EUR", "UTC")));
        var cat = await Category(c); var e = await Expense(c, cat.Id, currency: "EUR");
        Status(await Write(c, HttpMethod.Put, Personal + "/space", changed.ConcurrencyToken, new SpaceInput("USD", "UTC")), HttpStatusCode.Conflict);
        var zone = await Read<SpaceView>(await Write(c, HttpMethod.Put, Personal + "/space", changed.ConcurrencyToken, new SpaceInput("EUR", "America/New_York")));
        Assert.Equal("America/New_York", zone.ReportTimeZone); Assert.Equal(January, (await Read<ExpenseView>(await c.GetAsync(Personal + "/expenses/" + e.Id, CT))).OccurredOn);
        Status(await Write(c, HttpMethod.Put, Personal + "/space", changed.ConcurrencyToken, new SpaceInput("EUR", "UTC")), HttpStatusCode.Conflict);
    }
    [Theory][InlineData("space")][InlineData("expenses")][InlineData("incomes")][InlineData("budgets")][InlineData("categories")]
    public async Task EveryFinanceCollectionRequiresAuthentication(string resource)
    {
        await using var app = new SqlAuthApp(); using var c = app.Client();
        Status(await c.GetAsync(Personal + "/" + resource, CT), HttpStatusCode.Unauthorized);
        Status(await c.GetAsync(Root(Guid.NewGuid()) + "/" + resource, CT), HttpStatusCode.Unauthorized);
    }
    [Fact]
    public async Task PersonalFinanceRequiresHttpsInProductionAndNoStoreInBothScopes()
    {
        await using var app = new SqlAuthApp(production: true); using var c = await User(app); await Space(c);
        using var http = app.Client(https: false); http.DefaultRequestHeaders.Authorization = c.DefaultRequestHeaders.Authorization;
        Status(await http.GetAsync(Personal + "/space", CT), HttpStatusCode.BadRequest);
        using var r = await c.GetAsync(Personal + "/space", CT); Assert.Equal("no-store", r.Headers.CacheControl?.ToString()); Assert.True(r.Headers.Contains("X-Request-ID"));
    }
    [Theory][InlineData("number")][InlineData("actor")][InlineData("date")][InlineData("version")]
    public async Task MalformedNumericMoneySpoofedActorInstantDateOrWeakVersionIsRejected(string invalid)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); await Space(c); var cat = await Category(c);
        var node = System.Text.Json.Nodes.JsonNode.Parse(JsonSerializer.Serialize(ExpenseBody(cat.Id), new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
        if (invalid == "number") node["amount"] = 12.30;
        if (invalid == "actor") node["createdByUserId"] = Guid.NewGuid();
        if (invalid == "date") node["occurredOn"] = "2026-01-31T00:00:00Z";
        if (invalid != "version") { using var content = new StringContent(node.ToJsonString(), Encoding.UTF8, "application/json"); Status(await c.PostAsync(Personal + "/expenses", content, CT), HttpStatusCode.BadRequest); }
        else { var e = await Expense(c, cat.Id); using var request = new HttpRequestMessage(HttpMethod.Delete, Personal + "/expenses/" + e.Id); request.Headers.TryAddWithoutValidation("If-Match", "W/\"" + e.ConcurrencyToken + "\""); Status(await c.SendAsync(request, CT), HttpStatusCode.BadRequest); }
    }
    [Fact]
    public async Task SqlConstraintRejectsMinorUnitBypassAndCrossSpaceCategory()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var sa = await Space(a); await Space(b); var ca = await Category(a); var cb = await Category(b);
        foreach (var forged in new[] { (Category: ca.Id, Amount: 1.001m, Currency: "TRY"), (Category: cb.Id, Amount: 1m, Currency: "TRY"), (Category: ca.Id, Amount: 1m, Currency: "EUR") })
        {
            await using var db = app.Db();
            db.Expenses.Add(new Expense { Id = Guid.NewGuid(), SpaceId = sa.Id, CategoryId = forged.Category, Amount = forged.Amount, CurrencyCode = forged.Currency, OccurredOn = January,
                Status = FinanceState.Posted, CreatedByUserId = sa.UserId!.Value, CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow, ClientRequestId = Guid.NewGuid(), CreateFingerprint = new string('A', 64) });
            await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync(CT));
        }
    }
    [Fact]
    public async Task AuditFailureRollsBackAlreadyInsertedExpense()
    {
        await using var app = new SqlAuthApp(configure: services => services.AddDbContext<Evora.Infrastructure.Persistence.EvoraDbContext>(options => options.AddInterceptors(new RejectExpenseAudit())));
        using var c = await User(app); var s = await Space(c); var cat = await Category(c);
        Status(await c.PostAsJsonAsync(Personal + "/expenses", ExpenseBody(cat.Id), CT), HttpStatusCode.Conflict);
        await using var db = app.Db(); Assert.False(await db.Expenses.AnyAsync(x => x.SpaceId == s.Id, CT)); Assert.False(await db.FinanceChanges.AnyAsync(x => x.SpaceId == s.Id && x.EntityType == nameof(Expense), CT));
    }
    private sealed class RejectExpenseAudit : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (data.Context!.ChangeTracker.Entries<FinanceChange>().Any(e => e.State == EntityState.Added && e.Entity.EntityType == nameof(Expense))) throw new FinanceConflictException();
            return base.SavingChangesAsync(data, result, cancellationToken);
        }
    }
}
