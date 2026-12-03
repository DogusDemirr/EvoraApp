using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Evora.Application.Auth;
using Evora.Application.Households;
using Evora.Application.Tasks;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static Evora.Auth.IntegrationTests.SqlAuthApp;

namespace Evora.Auth.IntegrationTests;

[Collection("RealSqlAuth")]
public sealed class TaskFlowsTests
{
    private static string Root(Guid h) => $"/api/households/{h}/tasks";
    private static string Url(Guid h, Guid t) => $"{Root(h)}/{t}";
    private static async Task<HttpClient> User(SqlAuthApp app)
    {
        var c = app.Client(); var u = await app.RegisterAsync(c); var pair = await LoginAsync(c, u.Email, u.Password);
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", pair.AccessToken); return c;
    }
    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using (response) { Assert.Equal(expected, response.StatusCode); var value = await response.Content.ReadFromJsonAsync<T>(CT); Assert.NotNull(value); return value; }
    }
    private static void Status(HttpResponseMessage response, HttpStatusCode expected) { using (response) Assert.Equal(expected, response.StatusCode); }
    private static async Task<HouseholdView> House(HttpClient c) => await Read<HouseholdView>(await c.PostAsJsonAsync("/api/households", new { name = "Task test house" }, CT), HttpStatusCode.Created);
    private static async Task Join(HttpClient a, HttpClient b, Guid h)
    {
        var invite = await Read<InvitationView>(await a.PostAsJsonAsync($"/api/households/{h}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.Created);
        Status(await b.PostAsJsonAsync("/api/households/invitations/accept", new { token = invite.Token }, CT), HttpStatusCode.OK);
    }
    private static async Task<UserProfile> Profile(HttpClient c) => await Read<UserProfile>(await c.GetAsync("/api/auth/me", CT));
    private static object Input(string title = "Çöpü çıkar", Guid? assigned = null, string recurrence = "None", DateTimeOffset? due = null, int interval = 1, Guid? request = null) =>
        new { title, description = " Not ", assignedToUserId = assigned, dueAtUtc = due, priority = "High", recurrenceType = recurrence, recurrenceInterval = interval, clientRequestId = request ?? Guid.NewGuid(), createdByUserId = Guid.NewGuid() };
    private static async Task<TaskView> Create(HttpClient c, Guid h, Guid? assigned = null, string recurrence = "None", DateTimeOffset? due = null, int interval = 1) =>
        await Read<TaskView>(await c.PostAsJsonAsync(Root(h), Input(assigned: assigned, recurrence: recurrence, due: due, interval: interval), CT), HttpStatusCode.Created);
    private static async Task<TaskView> Current(HttpClient c, Guid h, Guid t) => await Read<TaskView>(await c.GetAsync(Url(h, t), CT));
    private static Task<HttpResponseMessage> Complete(HttpClient c, Guid h, TaskView t, bool value = true) =>
        c.PatchAsJsonAsync(Url(h, t.Id) + "/completion", new { isCompleted = value, concurrencyToken = t.ConcurrencyToken, completedByUserId = Guid.NewGuid() }, CT);
    private static Task<HttpResponseMessage> Update(HttpClient c, Guid h, TaskView t, Guid? assigned = null, string title = "Yeni görev") =>
        c.PutAsJsonAsync(Url(h, t.Id), new { title, description = "Yeni not", assignedToUserId = assigned, dueAtUtc = t.DueAtUtc,
            priority = t.Priority, recurrenceType = t.RecurrenceType, recurrenceInterval = t.RecurrenceInterval, concurrencyToken = t.ConcurrencyToken, status = "Completed" }, CT);
    private static async Task<HttpResponseMessage> Delete(HttpClient c, Guid h, TaskView t)
    {
        using var r = new HttpRequestMessage(HttpMethod.Delete, Url(h, t.Id)); r.Headers.TryAddWithoutValidation("If-Match", '"' + t.ConcurrencyToken + '"'); return await c.SendAsync(r, CT);
    }
    private static async Task<TaskPage<TaskHistoryView>> History(HttpClient c, Guid h, TaskView t) => await Read<TaskPage<TaskHistoryView>>(await c.GetAsync(Url(h, t.Id) + "/history", CT));

    [Fact]
    public async Task MemberCreatesAndAssignsWithJwtIdentityAndRealSqlRowversion()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync(); using var a = await User(app); using var b = await User(app);
        var h = await House(a); await Join(a, b, h.Id); var aId = (await Profile(a)).Id; var bId = (await Profile(b)).Id;
        var t = await Create(b, h.Id, aId); Assert.Equal(bId, t.CreatedByUserId); Assert.Equal(aId, t.AssignedToUserId);
        Assert.Equal("Pending", t.Status); Assert.Equal("High", t.Priority); Assert.Equal("Not", t.Description); Assert.Null(t.DueAtUtc);
        Assert.Equal(TimeSpan.Zero, t.CreatedAtUtc.Offset); Assert.Equal(8, Convert.FromBase64String(t.ConcurrencyToken).Length);
        await using var db = app.Db(); var stored = await db.HouseholdTasks.SingleAsync(x => x.Id == t.Id, CT);
        Assert.True(stored.Version.SequenceEqual(Convert.FromBase64String(t.ConcurrencyToken)));
        using var response = await a.GetAsync(Url(h.Id, t.Id), CT); Assert.Equal('"' + t.ConcurrencyToken + '"', response.Headers.ETag?.ToString());
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        var self = await Create(b, h.Id, bId); Assert.Equal(bId, self.AssignedToUserId);
    }
    [Theory]
    [InlineData("", "None", 1, null)] [InlineData("   ", "None", 1, null)] [InlineData("a\nb", "None", 1, null)]
    [InlineData("Task", "Daily", 0, "2026-01-01T00:00:00Z")]
    [InlineData("Task", "Weekly", -1, "2026-01-01T00:00:00Z")]
    [InlineData("Task", "Monthly", 367, "2026-01-01T00:00:00Z")]
    [InlineData("Task", "Daily", 1, null)] [InlineData("Task", "None", 2, null)]
    [InlineData("Task", "0", 1, null)] [InlineData("Task", "Unknown", 1, null)]
    [InlineData("Task", "None", 1, "2026-01-01T10:00:00+03:00")]
    public async Task InvalidTitleScheduleAndDateAreRejected(string title, string recurrence, int interval, string? due)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c);
        Status(await c.PostAsJsonAsync(Root(h.Id), Input(title, recurrence: recurrence, interval: interval, due: due is null ? null : DateTimeOffset.Parse(due)), CT), HttpStatusCode.BadRequest);
        await using var db = app.Db(); Assert.False(await db.HouseholdTasks.AnyAsync(t => t.HouseholdId == h.Id, CT));
    }
    [Fact]
    public async Task CreateRetriesAreConcurrentSafeAndDeletedKeysCannotResurrectTasks()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var key = Guid.NewGuid(); var input = Input(request: key);
        var responses = await Task.WhenAll(c.PostAsJsonAsync(Root(h.Id), input, CT), c.PostAsJsonAsync(Root(h.Id), input, CT));
        var first = await Read<TaskView>(responses[0], HttpStatusCode.Created); var second = await Read<TaskView>(responses[1], HttpStatusCode.Created);
        Assert.Equal(first.Id, second.Id); Assert.Equal(first.ConcurrencyToken, second.ConcurrencyToken);
        Status(await c.PostAsJsonAsync(Root(h.Id), Input("Different", request: key), CT), HttpStatusCode.Conflict);
        Status(await Delete(c, h.Id, first), HttpStatusCode.NoContent);
        Status(await c.PostAsJsonAsync(Root(h.Id), input, CT), HttpStatusCode.Conflict);
        Status(await c.GetAsync(Url(h.Id, first.Id), CT), HttpStatusCode.NotFound);
        await using var db = app.Db(); Assert.Equal(1, await db.HouseholdTasks.CountAsync(t => t.HouseholdId == h.Id, CT));
    }
    [Fact]
    public async Task MissingRequestIdAndInvalidPriorityAndOversizeFieldsAreRejected()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c);
        foreach (var input in new object[] { new { title = "Task" }, new { title = "Task", priority = "Critical", clientRequestId = Guid.NewGuid() },
            Input(new string('x', 151)), new { title = "Task", description = new string('x', 2001), clientRequestId = Guid.NewGuid() } })
            Status(await c.PostAsJsonAsync(Root(h.Id), input, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task ListPagingFiltersAndHistoryPagingAreBounded()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var id = (await Profile(c)).Id;
        var t = await Create(c, h.Id, id, due: DateTimeOffset.Parse("2026-01-01T00:00:00Z")); await Create(c, h.Id);
        await Read<TaskView>(await Complete(c, h.Id, t));
        var page = await Read<TaskPage<TaskView>>(await c.GetAsync(Root(h.Id) + $"?status=Completed&assignedToUserId={id}&dueBeforeUtc=2026-02-01T00:00:00Z&pageSize=1", CT));
        Assert.Equal(t.Id, Assert.Single(page.Items).Id); Assert.Equal(1, page.TotalCount);
        Assert.Empty((await Read<TaskPage<TaskView>>(await c.GetAsync(Root(h.Id) + "?page=2&pageSize=2", CT))).Items);
        foreach (var suffix in new[] { "?page=0", "?pageSize=101", "?status=0", "?status=unknown", "?dueBeforeUtc=not-a-date" })
            Status(await c.GetAsync(Root(h.Id) + suffix, CT), HttpStatusCode.BadRequest);
        Status(await c.GetAsync(Url(h.Id, t.Id) + "/history?pageSize=101", CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task CreatorAndOwnerCanEditDeleteButUnrelatedMemberCannot()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); using var c = await User(app);
        var h = await House(a); await Join(a, b, h.Id); await Join(a, c, h.Id); var t = await Create(b, h.Id, (await Profile(c)).Id);
        Status(await Update(c, h.Id, t), HttpStatusCode.Forbidden); Status(await Delete(c, h.Id, t), HttpStatusCode.Forbidden);
        t = await Read<TaskView>(await Update(b, h.Id, t)); Assert.Equal("Yeni görev", t.Title); Assert.Equal("Pending", t.Status);
        t = await Read<TaskView>(await Update(a, h.Id, t, title: "Owner edit"));
        Status(await Delete(b, h.Id, t), HttpStatusCode.NoContent);
        var another = await Create(b, h.Id); Status(await Delete(a, h.Id, another), HttpStatusCode.NoContent);
    }
    [Fact]
    public async Task ForeignAssignmentIsRejectedAndMembershipRemovalUnassignsAtomically()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); using var outsider = await User(app);
        var h = await House(a); await Join(a, b, h.Id); var bId = (await Profile(b)).Id; var foreignId = (await Profile(outsider)).Id;
        Status(await a.PostAsJsonAsync(Root(h.Id), Input(assigned: foreignId), CT), HttpStatusCode.BadRequest);
        var t = await Create(a, h.Id, bId); Status(await Update(a, h.Id, t, foreignId), HttpStatusCode.BadRequest);
        var members = await Read<MemberView[]>(await a.GetAsync($"/api/households/{h.Id}/members", CT)); var membership = members.Single(m => m.UserId == bId);
        Status(await a.DeleteAsync($"/api/households/{h.Id}/members/{membership.Id}", CT), HttpStatusCode.NoContent);
        var after = await Current(a, h.Id, t.Id); Assert.Null(after.AssignedToUserId); Assert.NotEqual(t.ConcurrencyToken, after.ConcurrencyToken);
        Status(await Complete(a, h.Id, t), HttpStatusCode.Conflict);
        foreach (var path in new[] { Root(h.Id), Url(h.Id, t.Id), Url(h.Id, t.Id) + "/history" }) Status(await b.GetAsync(path, CT), HttpStatusCode.NotFound);
        Status(await Complete(b, h.Id, after), HttpStatusCode.NotFound); Status(await Update(b, h.Id, after), HttpStatusCode.NotFound);
        Status(await Delete(b, h.Id, after), HttpStatusCode.NotFound);
        Status(await b.PostAsJsonAsync(Root(h.Id), Input(), CT), HttpStatusCode.NotFound);
        Status(await Update(a, h.Id, after, bId), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task LeavingClearsAssignmentButKeepsJwtAttributedHistory()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        var id = (await Profile(b)).Id; var t = await Create(a, h.Id, id); t = await Read<TaskView>(await Complete(b, h.Id, t));
        Status(await b.PostAsync($"/api/households/{h.Id}/leave", null, CT), HttpStatusCode.NoContent);
        t = await Current(a, h.Id, t.Id); Assert.Null(t.AssignedToUserId); Assert.Equal(id, t.CompletedByUserId);
        Assert.Equal(id, Assert.Single((await History(a, h.Id, t)).Items).CompletedByUserId);
        await Join(a, b, h.Id); Assert.Null((await Current(a, h.Id, t.Id)).AssignedToUserId);
    }
    [Fact]
    public async Task OneOffCompletionCannotRepeatAndUndoRetainsAuditableHistory()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        var t = await Create(a, h.Id); var done = await Read<TaskView>(await Complete(b, h.Id, t)); Assert.Equal("Completed", done.Status);
        Assert.Equal((await Profile(b)).Id, done.CompletedByUserId); Assert.NotNull(done.CompletedAtUtc);
        Status(await Complete(a, h.Id, done), HttpStatusCode.Conflict); Status(await Complete(a, h.Id, t), HttpStatusCode.Conflict);
        Status(await Update(a, h.Id, done), HttpStatusCode.Conflict);
        var pending = await Read<TaskView>(await Complete(a, h.Id, done, false)); Assert.Equal("Pending", pending.Status); Assert.Null(pending.CompletedAtUtc); Assert.Null(pending.CompletedByUserId);
        Status(await Complete(a, h.Id, pending, false), HttpStatusCode.Conflict);
        var old = Assert.Single((await History(a, h.Id, pending)).Items); Assert.NotNull(old.RevertedAtUtc); Assert.Equal((await Profile(a)).Id, old.RevertedByUserId);
        await Read<TaskView>(await Complete(a, h.Id, pending)); var history = await History(a, h.Id, pending); Assert.Equal(2, history.TotalCount);
        Assert.Equal(2, history.Items.Select(x => x.OccurrenceNumber).Distinct().Count());
    }
    [Theory]
    [InlineData("Daily", 2, "2026-02-02T10:00:00Z")]
    [InlineData("Weekly", 2, "2026-02-14T10:00:00Z")]
    [InlineData("Monthly", 1, "2026-02-28T10:00:00Z")]
    public async Task RecurringCompletionAdvancesUtcAndStoresOccurrence(string recurrence, int interval, string expected)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var due = DateTimeOffset.Parse("2026-01-31T10:00:00Z");
        var t = await Create(c, h.Id, recurrence: recurrence, due: due, interval: interval); var next = await Read<TaskView>(await Complete(c, h.Id, t));
        Assert.Equal(DateTimeOffset.Parse(expected), next.DueAtUtc); Assert.Equal("Pending", next.Status); Assert.Null(next.CompletedByUserId); Assert.Equal(1, next.OccurrenceNumber);
        var history = Assert.Single((await History(c, h.Id, t)).Items); Assert.Equal(due, history.OccurrenceDueAtUtc); Assert.Equal(0, history.OccurrenceNumber);
        Status(await Complete(c, h.Id, t), HttpStatusCode.Conflict); Status(await Complete(c, h.Id, next, false), HttpStatusCode.Conflict);
        if (recurrence == "Monthly")
        {
            var march = await Read<TaskView>(await Complete(c, h.Id, next)); Assert.Equal(DateTimeOffset.Parse("2026-03-31T10:00:00Z"), march.DueAtUtc);
        }
    }
    [Fact]
    public async Task ScheduleEditResetsAnchorWithoutReusingHistoryOccurrenceIdentity()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var t = await Create(c, h.Id, recurrence: "Monthly", due: DateTimeOffset.Parse("2026-01-31T10:00:00Z"));
        t = await Read<TaskView>(await Complete(c, h.Id, t));
        t = await Read<TaskView>(await c.PutAsJsonAsync(Url(h.Id, t.Id), new { title = t.Title, dueAtUtc = "2026-04-30T10:00:00Z", priority = "Normal", recurrenceType = "Monthly", recurrenceInterval = 1, concurrencyToken = t.ConcurrencyToken }, CT));
        t = await Read<TaskView>(await Complete(c, h.Id, t)); Assert.Equal(DateTimeOffset.Parse("2026-05-30T10:00:00Z"), t.DueAtUtc);
        Assert.Equal(2, (await History(c, h.Id, t)).TotalCount);
    }
    [Theory]
    [InlineData("None")] [InlineData("Daily")]
    public async Task ConcurrentCompletionHasOneWinnerAndOneSqlHistoryRow(string recurrence)
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        var t = await Create(a, h.Id, recurrence: recurrence, due: DateTimeOffset.Parse("2026-01-01T10:00:00Z"));
        var responses = await Task.WhenAll(Complete(a, h.Id, t), Complete(b, h.Id, t));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict); foreach (var r in responses) r.Dispose();
        Assert.Equal(1, (await History(a, h.Id, t)).TotalCount); await using var db = app.Db(); Assert.Equal(1, await db.TaskCompletionHistory.CountAsync(x => x.TaskId == t.Id, CT));
    }
    [Fact]
    public async Task StaleEditsDeletesAndMalformedTokensNeverOverwrite()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var t = await Create(c, h.Id);
        var edited = await Read<TaskView>(await Update(c, h.Id, t)); Assert.NotEqual(t.ConcurrencyToken, edited.ConcurrencyToken);
        Status(await Update(c, h.Id, t), HttpStatusCode.Conflict); Status(await Delete(c, h.Id, t), HttpStatusCode.Conflict);
        Status(await c.DeleteAsync(Url(h.Id, t.Id), CT), HttpStatusCode.BadRequest);
        Status(await c.PatchAsJsonAsync(Url(h.Id, t.Id) + "/completion", new { isCompleted = true, concurrencyToken = "bad" }, CT), HttpStatusCode.BadRequest);
        Assert.Equal(edited.Title, (await Current(c, h.Id, t.Id)).Title);
        Status(await Delete(c, h.Id, edited), HttpStatusCode.NoContent); Status(await c.GetAsync(Url(h.Id, t.Id) + "/history", CT), HttpStatusCode.NotFound);
    }
    [Fact]
    public async Task ForeignHouseholdIdorAndAllAnonymousRoutesAreHidden()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); using var anon = app.Client();
        var h = await House(a); var foreign = await House(b); var t = await Create(a, h.Id);
        foreach (var path in new[] { Root(h.Id), Url(h.Id, t.Id), Url(h.Id, t.Id) + "/history", Url(foreign.Id, t.Id) })
        { Status(await b.GetAsync(path, CT), HttpStatusCode.NotFound); Status(await anon.GetAsync(path, CT), HttpStatusCode.Unauthorized); }
        Status(await Update(b, h.Id, t), HttpStatusCode.NotFound); Status(await Delete(b, h.Id, t), HttpStatusCode.NotFound);
        Status(await Complete(b, h.Id, t), HttpStatusCode.NotFound); Status(await b.PostAsJsonAsync(Root(h.Id), Input(), CT), HttpStatusCode.NotFound);
        Status(await anon.PostAsJsonAsync(Root(h.Id), Input(), CT), HttpStatusCode.Unauthorized);
        Status(await Update(anon, h.Id, t), HttpStatusCode.Unauthorized); Status(await Delete(anon, h.Id, t), HttpStatusCode.Unauthorized);
        Status(await Complete(anon, h.Id, t), HttpStatusCode.Unauthorized);
    }
    [Fact]
    public async Task DateHorizonConflictRollsBackCompletionAndHistory()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var t = await Create(c, h.Id, recurrence: "Monthly", due: DateTimeOffset.Parse("9998-12-31T10:00:00Z"), interval: 366);
        Status(await Complete(c, h.Id, t), HttpStatusCode.Conflict); Assert.Equal(t, await Current(c, h.Id, t.Id)); Assert.Empty((await History(c, h.Id, t)).Items);
    }
    [Fact]
    public async Task InvalidJsonHasSanitizedProblemDetailsAndRequestId()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c);
        using var response = await c.PostAsync(Root(h.Id), new StringContent("{\"dueAtUtc\":\"broken\"}", Encoding.UTF8, "application/json"), CT);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode); Assert.True(response.Headers.Contains("X-Request-ID"));
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString()); Assert.DoesNotContain("broken", await response.Content.ReadAsStringAsync(CT));
    }
}
