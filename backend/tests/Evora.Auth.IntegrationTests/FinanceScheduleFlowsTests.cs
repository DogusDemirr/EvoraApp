using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Evora.Application.Auth;
using Evora.Application.Finance;
using Evora.Application.Households;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using static Evora.Auth.IntegrationTests.SqlAuthApp;

namespace Evora.Auth.IntegrationTests;

[Collection("RealSqlAuth")]
public sealed class FinanceScheduleFlowsTests
{
    private const string Personal = "/api/me/finance";
    private static readonly DateOnly Start = new(2024, 1, 31);
    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode expected = HttpStatusCode.OK)
    { using (response) { Assert.Equal(expected, response.StatusCode); return (await response.Content.ReadFromJsonAsync<T>(CT))!; } }
    private static void Status(HttpResponseMessage response, HttpStatusCode expected) { using (response) Assert.Equal(expected, response.StatusCode); }
    private static async Task<HttpClient> User(SqlAuthApp app)
    {
        var c = app.Client(); var u = await app.RegisterAsync(c); var token = await LoginAsync(c, u.Email, u.Password);
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.AccessToken); return c;
    }
    private static async Task<(SpaceView Space, CategoryView Category)> Setup(HttpClient c, string root = Personal, string currency = "TRY")
    {
        var space = await Read<SpaceView>(await c.PostAsJsonAsync(root + "/space", new SpaceInput(currency, "Europe/Istanbul"), CT), HttpStatusCode.Created);
        var category = (await Read<FinancePage<CategoryView>>(await c.GetAsync(root + "/categories", CT))).Items.First(); return (space, category);
    }
    private static ScheduleInput Body(Guid category, string amount = "12.30", string currency = "TRY") =>
        new(category, amount, currency, "Scheduled payment", Start, "Monthly", 1, null, "Europe/Berlin", Guid.NewGuid());
    private static async Task<ScheduleView> Create(HttpClient c, Guid category, string root = Personal) =>
        await Read<ScheduleView>(await c.PostAsJsonAsync(root + "/recurring-expenses", Body(category), CT), HttpStatusCode.Created);
    private static async Task<HttpResponseMessage> Write(HttpClient c, string path, string? version, object body, HttpMethod? method = null)
    {
        using var request = new HttpRequestMessage(method ?? HttpMethod.Post, path) { Content = JsonContent.Create(body) };
        if (version is not null) request.Headers.TryAddWithoutValidation("If-Match", '"' + version + '"'); return await c.SendAsync(request, CT);
    }
    private static string Path(ScheduleView s, string root = Personal) => root + "/recurring-expenses/" + s.Id;
    private static async Task<SchedulePreview> Preview(HttpClient c, ScheduleView s, string root = Personal) =>
        await Read<SchedulePreview>(await c.GetAsync(Path(s, root) + "/preview?fromDate=2024-01-01&toDateExclusive=2024-04-01", CT));
    private static async Task<ReminderView[]> Generate(HttpClient c, ScheduleView s, string root = Personal)
    {
        var p = await Preview(c, s, root);
        return await Read<ReminderView[]>(await Write(c, Path(s, root) + "/generate", p.ConcurrencyToken, new GenerateReminders(p.FromDate, p.ToDateExclusive, p.PreviewToken)));
    }
    private static async Task<PaymentView> Pay(HttpClient c, ReminderView r, string root = Personal) =>
        await Read<PaymentView>(await Write(c, root + "/payment-reminders/" + r.Id + "/pay", r.ConcurrencyToken, new PayReminder(new(2024, 2, 1))));

    [Fact]
    public async Task RealSqlGenerationIsExplicitAnchoredAndIdempotentWithoutActualExpenses()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync(); using var c = await User(app); var (space, cat) = await Setup(c);
        var input = Body(cat.Id); var s = await Read<ScheduleView>(await c.PostAsJsonAsync(Personal + "/recurring-expenses", input, CT), HttpStatusCode.Created);
        Assert.Equal(s.Id, (await Read<ScheduleView>(await c.PostAsJsonAsync(Personal + "/recurring-expenses", input, CT), HttpStatusCode.Created)).Id);
        Status(await c.PostAsJsonAsync(Personal + "/recurring-expenses", input with { Amount = "99" }, CT), HttpStatusCode.Conflict);
        var p = await Preview(c, s); Assert.Equal([Start, new(2024, 2, 29), new(2024, 3, 31)], p.Occurrences);
        var rows = await Generate(c, s); var again = await Generate(c, s); Assert.Equal(rows.Select(x => x.Id), again.Select(x => x.Id));
        await using var db = app.Db(); Assert.Equal(3, await db.PaymentReminders.CountAsync(x => x.SpaceId == space.Id, CT));
        Assert.False(await db.Expenses.AnyAsync(x => x.SpaceId == space.Id, CT));
        Assert.Equal(12.30m, (await db.PaymentReminders.FirstAsync(x => x.SpaceId == space.Id, CT)).Amount);
    }
    [Fact]
    public async Task ConcurrentPaymentAndLostResponseRetryCreateOneExpenseAndHistory()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (space, cat) = await Setup(c); var s = await Create(c, cat.Id); var reminder = (await Generate(c, s))[0];
        var results = await Task.WhenAll(Pay(c, reminder), Pay(c, reminder)); Assert.Equal(results[0].Expense.Id, results[1].Expense.Id);
        Assert.Equal(results[0].Expense.Id, (await Pay(c, reminder)).Expense.Id);
        Status(await Write(c, Personal + "/payment-reminders/" + reminder.Id + "/pay", reminder.ConcurrencyToken, new PayReminder(new(2024, 2, 2))), HttpStatusCode.Conflict);
        Status(await Write(c, Personal + "/payment-reminders/" + reminder.Id + "/pay", "AAAAAAAAAAA=", new PayReminder(new(2024, 2, 1))), HttpStatusCode.Conflict);
        var history = await Read<FinancePage<FinanceChangeView>>(await c.GetAsync(Personal + "/payment-reminders/" + reminder.Id + "/history", CT)); Assert.Equal(2, history.TotalCount);
        var paid = await Read<FinancePage<ReminderView>>(await c.GetAsync(Personal + "/payment-reminders?status=Paid", CT)); Assert.Equal(1, paid.TotalCount);
        var upcoming = await Read<FinancePage<ReminderView>>(await c.GetAsync(Personal + "/payment-reminders?status=Pending&fromDate=2024-02-01&toDateExclusive=2024-04-01", CT)); Assert.Equal(2, upcoming.TotalCount);
        await using var db = app.Db(); Assert.Equal(1, await db.Expenses.CountAsync(x => x.SpaceId == space.Id, CT));
        Assert.Equal(12.30m, await db.Expenses.Where(x => x.SpaceId == space.Id).SumAsync(x => x.Amount, CT));
    }
    [Fact]
    public async Task ConcurrentGenerateReturnsSameOccurrenceIds()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c); var s = await Create(c, cat.Id);
        var result = await Task.WhenAll(Generate(c, s), Generate(c, s)); Assert.Equal(result[0].Select(x => x.Id), result[1].Select(x => x.Id));
    }
    [Fact]
    public async Task ConcurrentDifferentPaymentDatesAndStateChangesHaveOneWinner()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (space, cat) = await Setup(c); var s = await Create(c, cat.Id); var r = (await Generate(c, s))[0];
        var payments = await Task.WhenAll(Write(c, Personal + "/payment-reminders/" + r.Id + "/pay", r.ConcurrencyToken, new PayReminder(Start)),
            Write(c, Personal + "/payment-reminders/" + r.Id + "/pay", r.ConcurrencyToken, new PayReminder(Start.AddDays(1))));
        Assert.Equal(1, payments.Count(p => p.StatusCode == HttpStatusCode.OK)); Assert.Equal(1, payments.Count(p => p.StatusCode == HttpStatusCode.Conflict));
        foreach (var response in payments) response.Dispose();
        var states = await Task.WhenAll(Write(c, Path(s) + "/state", s.ConcurrencyToken, new ScheduleTransition("Paused", null)),
            Write(c, Path(s) + "/state", s.ConcurrencyToken, new ScheduleTransition("Cancelled", null)));
        Assert.Equal(1, states.Count(p => p.StatusCode == HttpStatusCode.OK)); Assert.Equal(1, states.Count(p => p.StatusCode == HttpStatusCode.Conflict));
        foreach (var response in states) response.Dispose();
        await using var db = app.Db(); Assert.Equal(1, await db.Expenses.CountAsync(x => x.SpaceId == space.Id, CT));
    }
    [Fact]
    public async Task PauseResumeSkipsGapAndCancelPreservesPaidExpense()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c); var s = await Create(c, cat.Id);
        var reminders = await Generate(c, s); var paid = await Pay(c, reminders[0]);
        var paused = await Read<ScheduleView>(await Write(c, Path(s) + "/state", s.ConcurrencyToken, new ScheduleTransition("Paused", null)));
        Status(await c.GetAsync(Path(s) + "/preview?fromDate=2024-01-01&toDateExclusive=2024-04-01", CT), HttpStatusCode.Conflict);
        var resumed = await Read<ScheduleView>(await Write(c, Path(s) + "/state", paused.ConcurrencyToken, new ScheduleTransition("Active", new(2024, 3, 1))));
        var preview = await Preview(c, resumed); Assert.Equal([new DateOnly(2024, 3, 31)], preview.Occurrences);
        var cancelled = await Read<ScheduleView>(await Write(c, Path(s) + "/state", resumed.ConcurrencyToken, new ScheduleTransition("Cancelled", null)));
        Assert.Equal("Cancelled", cancelled.State);
        Status(await Write(c, Path(s) + "/state", cancelled.ConcurrencyToken, new ScheduleTransition("Active", new(2024, 4, 1))), HttpStatusCode.Conflict);
        Assert.Equal("Posted", (await Read<ExpenseView>(await c.GetAsync(Personal + "/expenses/" + paid.Expense.Id, CT))).Status);
        var all = await Read<FinancePage<ReminderView>>(await c.GetAsync(Personal + "/payment-reminders", CT));
        Assert.Equal(1, all.Items.Count(x => x.Status == "Paid")); Assert.Equal(2, all.Items.Count(x => x.Status == "Cancelled"));
        Status(await Write(c, Personal + "/payment-reminders/" + reminders[1].Id + "/pay", reminders[1].ConcurrencyToken, new PayReminder(Start)), HttpStatusCode.Conflict);
    }
    [Fact]
    public async Task EditOnlyAffectsNewSnapshotsAndRejectsStalePreviewAndVersion()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c); var s = await Create(c, cat.Id); var reminders = await Generate(c, s); var preview = await Preview(c, s);
        var edited = await Read<ScheduleView>(await Write(c, Path(s), s.ConcurrencyToken, new ScheduleEdit(cat.Id, "30", "TRY", "Updated"), HttpMethod.Put));
        Status(await Write(c, Path(s), s.ConcurrencyToken, new ScheduleEdit(cat.Id, "40", "TRY", null), HttpMethod.Put), HttpStatusCode.Conflict);
        Status(await Write(c, Path(s) + "/generate", edited.ConcurrencyToken, new GenerateReminders(preview.FromDate, preview.ToDateExclusive, preview.PreviewToken)), HttpStatusCode.Conflict);
        Assert.All(await Generate(c, edited), x => Assert.Equal("12.30", x.Amount));
        var pay = await Pay(c, reminders[0]); Assert.Equal("12.30", pay.Expense.Amount);
        var current = await Read<SpaceView>(await c.GetAsync(Personal + "/space", CT));
        Status(await Write(c, Personal + "/space", current.ConcurrencyToken, new SpaceInput("EUR", "UTC"), HttpMethod.Put), HttpStatusCode.Conflict);
    }
    [Theory]
    [InlineData("0", "TRY")][InlineData("-1", "TRY")][InlineData("1.001", "TRY")][InlineData("1e3", "TRY")][InlineData("1", "EUR")]
    public async Task InvalidMoneyAndDifferentCurrencyRejected(string amount, string currency)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c);
        Status(await c.PostAsJsonAsync(Personal + "/recurring-expenses", Body(cat.Id, amount, currency), CT), HttpStatusCode.BadRequest);
    }
    [Theory]
    [InlineData("JPY", "123")][InlineData("KWD", "1.234")][InlineData("CLF", "1.2345")]
    public async Task MinorUnitSnapshotsAndPaymentAreExact(string currency, string amount)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c, currency: currency);
        var s = await Read<ScheduleView>(await c.PostAsJsonAsync(Personal + "/recurring-expenses", Body(cat.Id, amount, currency), CT), HttpStatusCode.Created);
        var paid = await Pay(c, (await Generate(c, s))[0]); Assert.Equal(amount, paid.Expense.Amount);
    }
    [Fact]
    public async Task PersonalHouseholdAndLiveMembershipIsolationAndOwnerOnlyManagement()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); using var stranger = await User(app);
        var h = await Read<HouseholdView>(await a.PostAsJsonAsync("/api/households", new { name = "Schedule test" }, CT), HttpStatusCode.Created);
        var invite = await Read<InvitationView>(await a.PostAsJsonAsync($"/api/households/{h.Id}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.Created);
        Status(await b.PostAsJsonAsync("/api/households/invitations/accept", new { token = invite.Token }, CT), HttpStatusCode.OK);
        var root = $"/api/households/{h.Id}/finance"; var (_, cat) = await Setup(a, root); var shared = await Create(a, cat.Id, root); var reminders = await Generate(a, shared, root);
        var (_, personalCat) = await Setup(b); var personal = await Create(b, personalCat.Id); await Setup(a);
        Status(await a.GetAsync(Path(personal), CT), HttpStatusCode.NotFound); Status(await a.GetAsync(Path(personal, root), CT), HttpStatusCode.NotFound);
        Status(await b.PostAsJsonAsync(root + "/recurring-expenses", Body(cat.Id), CT), HttpStatusCode.Forbidden);
        Status(await Write(b, Path(shared, root) + "/state", shared.ConcurrencyToken, new ScheduleTransition("Paused", null)), HttpStatusCode.Forbidden);
        var paid = await Pay(b, reminders[0], root); Assert.NotEqual(Guid.Empty, paid.Expense.CreatedByUserId);
        foreach (var suffix in new[] { "/recurring-expenses", "/payment-reminders", "/recurring-expenses/" + shared.Id, "/payment-reminders/" + reminders[0].Id + "/history" })
            Status(await stranger.GetAsync(root + suffix, CT), HttpStatusCode.NotFound);
        var other = await Read<HouseholdView>(await stranger.PostAsJsonAsync("/api/households", new { name = "Other schedule test" }, CT), HttpStatusCode.Created);
        var otherRoot = $"/api/households/{other.Id}/finance"; await Setup(stranger, otherRoot);
        Status(await stranger.GetAsync(Path(shared, otherRoot), CT), HttpStatusCode.NotFound);
        var memberId = (await Read<UserProfile>(await b.GetAsync("/api/auth/me", CT))).Id;
        var members = await Read<MemberView[]>(await a.GetAsync($"/api/households/{h.Id}/members", CT));
        Status(await a.DeleteAsync($"/api/households/{h.Id}/members/{members.Single(x => x.UserId == memberId).Id}", CT), HttpStatusCode.NoContent);
        Status(await b.GetAsync(root + "/payment-reminders", CT), HttpStatusCode.NotFound);
        Status(await Write(b, root + "/payment-reminders/" + reminders[1].Id + "/pay", reminders[1].ConcurrencyToken, new PayReminder(Start)), HttpStatusCode.NotFound);
        Status(await b.GetAsync(Path(personal), CT), HttpStatusCode.OK); Status(await b.GetAsync("/api/auth/me", CT), HttpStatusCode.OK);
    }
    [Fact]
    public async Task BoundedPreviewInvalidDatesUnknownFieldsAndMissingVersionsAreRejected()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c); var input = Body(cat.Id);
        foreach (var invalid in new[] { input with { Interval = 0 }, input with { AnchorDate = default }, input with { TimeZone = "Not/AZone" }, input with { EndDate = new(2023, 1, 1) } })
            Status(await c.PostAsJsonAsync(Personal + "/recurring-expenses", invalid, CT), HttpStatusCode.BadRequest);
        var daily = await Read<ScheduleView>(await c.PostAsJsonAsync(Personal + "/recurring-expenses", input with { Frequency = "Daily" }, CT), HttpStatusCode.Created);
        Status(await c.GetAsync(Path(daily) + "/preview?fromDate=2024-01-31&toDateExclusive=2024-12-01", CT), HttpStatusCode.BadRequest);
        Status(await c.GetAsync(Path(daily) + "/preview?fromDate=2024-02-30&toDateExclusive=2024-04-01", CT), HttpStatusCode.BadRequest);
        Status(await Write(c, Path(daily) + "/state", null, new ScheduleTransition("Paused", null)), HttpStatusCode.BadRequest);
        Status(await c.PostAsJsonAsync(Personal + "/recurring-expenses", new { userId = Guid.NewGuid() }, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task AnonymousAllNewSurfacesAreProtected()
    {
        await using var app = new SqlAuthApp(); using var c = app.Client();
        foreach (var root in new[] { Personal, $"/api/households/{Guid.NewGuid()}/finance" })
        {
            Status(await c.GetAsync(root + "/recurring-expenses", CT), HttpStatusCode.Unauthorized);
            Status(await c.GetAsync(root + "/payment-reminders", CT), HttpStatusCode.Unauthorized);
            Status(await c.PostAsJsonAsync(root + $"/payment-reminders/{Guid.NewGuid()}/pay", new PayReminder(Start), CT), HttpStatusCode.Unauthorized);
        }
    }
    [Fact]
    public async Task VoidedActualExpenseStaysLinkedAndRetryDoesNotRecreateIt()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c); var s = await Create(c, cat.Id); var r = (await Generate(c, s))[0]; var paid = await Pay(c, r);
        using var delete = new HttpRequestMessage(HttpMethod.Delete, Personal + "/expenses/" + paid.Expense.Id); delete.Headers.TryAddWithoutValidation("If-Match", '"' + paid.Expense.ConcurrencyToken + '"');
        Status(await c.SendAsync(delete, CT), HttpStatusCode.NoContent); var retry = await Pay(c, r); Assert.Equal("Voided", retry.Expense.Status); Assert.Equal("Paid", retry.Reminder.Status);
        Assert.Equal(paid.Expense.Id, retry.Expense.Id);
    }
    [Fact]
    public async Task SqlConstraintsRejectDuplicateOccurrenceCrossScopeAndInvalidMoney()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var (_, cat) = await Setup(c); var s = await Create(c, cat.Id); var rows = await Generate(c, s);
        await using var db = app.Db(); var r = await db.PaymentReminders.SingleAsync(x => x.Id == rows[0].Id, CT);
        // Raw SQL interpolation defaults to decimal(18,2), which would round the fixture before the CHECK.
        await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE PaymentReminders SET Amount=CAST(1.001 AS decimal(19,4)) WHERE Id={r.Id}", CT));
        await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE RecurringExpenses SET Amount=CAST(1.001 AS decimal(19,4)) WHERE Id={s.Id}", CT));
        await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE RecurringExpenses SET CurrencyCode='EUR' WHERE Id={s.Id}", CT));
        await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE PaymentReminders SET OccurrenceDate={rows[1].OccurrenceDate}, DueOn={rows[1].DueOn} WHERE Id={r.Id}", CT));
        using var other = await User(app); var (_, otherCat) = await Setup(other);
        await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE PaymentReminders SET CategoryId={otherCat.Id} WHERE Id={r.Id}", CT));
    }
    [Fact]
    public async Task AuditFailureRollsBackActualExpenseAndPaymentLinkTogether()
    {
        var interceptor = new FailPaymentAudit(); await using var app = new SqlAuthApp(configure: services =>
            services.AddDbContext<Evora.Infrastructure.Persistence.EvoraDbContext>(o => o.AddInterceptors(interceptor)));
        using var c = await User(app); var (space, cat) = await Setup(c); var s = await Create(c, cat.Id); var r = (await Generate(c, s))[0]; interceptor.Fail = true;
        Status(await Write(c, Personal + "/payment-reminders/" + r.Id + "/pay", r.ConcurrencyToken, new PayReminder(Start)), HttpStatusCode.InternalServerError);
        await using var db = app.Db(); Assert.False(await db.Expenses.AnyAsync(x => x.SpaceId == space.Id, CT));
        var stored = await db.PaymentReminders.SingleAsync(x => x.Id == r.Id, CT); Assert.Null(stored.SettledExpenseId); Assert.Equal(Evora.Domain.Finance.ReminderState.Pending, stored.Status);
    }
    private sealed class FailPaymentAudit : SaveChangesInterceptor
    {
        public bool Fail { get; set; }
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Fail && eventData.Context!.ChangeTracker.Entries<Evora.Domain.Finance.FinanceChange>().Any(e => e.State == EntityState.Added && e.Entity.Action == "Paid"))
                throw new InvalidOperationException("Synthetic audit failure");
            return ValueTask.FromResult(result);
        }
    }
}
