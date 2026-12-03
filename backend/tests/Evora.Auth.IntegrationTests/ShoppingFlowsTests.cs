using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Evora.Application.Auth;
using Evora.Application.Households;
using Evora.Application.Shopping;
using Evora.Domain.Shopping;
using Evora.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using static Evora.Auth.IntegrationTests.SqlAuthApp;

namespace Evora.Auth.IntegrationTests;

[Collection("RealSqlAuth")]
public sealed class ShoppingFlowsTests
{
    [Theory]
    [InlineData("add")]
    [InlineData("edit")]
    [InlineData("delete")]
    [InlineData("completion")]
    [InlineData("undo")]
    public async Task EveryChildMutationChangesTheParentSqlRowversion(string operation)
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync();
        using var owner = await User(app); using var member = await User(app);
        var house = await House(owner); await Join(owner, member, house.Id); var list = await Create(owner, house.Id);
        var item = operation == "add" ? null : await Add(owner, house.Id, list.Id);
        if (operation == "undo") item = await Read<ShoppingItemView>(await Complete(member, house.Id, list.Id, item!, true));
        var before = await Current(owner, house.Id, list.Id);
        switch (operation)
        {
            case "add": await Add(member, house.Id, list.Id); break;
            case "edit":
                await Read<ShoppingItemView>(await member.PutAsJsonAsync(Item(house.Id, list.Id, item!.Id), new { name = "Changed item", quantity = 2.5m, unit = "kg", note = (string?)null, concurrencyToken = item.ConcurrencyToken }, CT)); break;
            case "delete": Status(await Delete(member, Item(house.Id, list.Id, item!.Id), item.ConcurrencyToken), HttpStatusCode.NoContent); break;
            case "completion": await Read<ShoppingItemView>(await Complete(member, house.Id, list.Id, item!, true)); break;
            case "undo": await Read<ShoppingItemView>(await Complete(member, house.Id, list.Id, item!, false)); break;
        }
        var after = await Current(owner, house.Id, list.Id);
        Assert.False(before.ConcurrencyToken == after.ConcurrencyToken);
        Assert.Equal(before.CreatedAtUtc, after.CreatedAtUtc);
        await using var db = app.Db();
        var stored = await db.ShoppingLists.AsNoTracking().SingleAsync(l => l.Id == list.Id, CT);
        Assert.True(stored.Version.SequenceEqual(Convert.FromBase64String(after.ConcurrencyToken)));
    }
    private static string Root(Guid h) => $"/api/households/{h}/shopping-lists";
    private static string List(Guid h, Guid l) => $"{Root(h)}/{l}";
    private static string Items(Guid h, Guid l) => List(h, l) + "/items";
    private static string Item(Guid h, Guid l, Guid i) => $"{Items(h, l)}/{i}";
    private static async Task<HttpClient> User(SqlAuthApp app)
    {
        var c = app.Client(); var u = await app.RegisterAsync(c); var pair = await LoginAsync(c, u.Email, u.Password);
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", pair.AccessToken); return c;
    }
    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode status = HttpStatusCode.OK)
    {
        using (response) { Assert.Equal(status, response.StatusCode); var value = await response.Content.ReadFromJsonAsync<T>(CT); Assert.NotNull(value); return value; }
    }
    private static void Status(HttpResponseMessage response, HttpStatusCode expected) { using (response) Assert.Equal(expected, response.StatusCode); }
    private static async Task<HouseholdView> House(HttpClient c) => await Read<HouseholdView>(await c.PostAsJsonAsync("/api/households", new { name = "Shopping test house" }, CT), HttpStatusCode.Created);
    private static async Task Join(HttpClient a, HttpClient b, Guid h)
    {
        var invite = await Read<InvitationView>(await a.PostAsJsonAsync($"/api/households/{h}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.Created);
        Status(await b.PostAsJsonAsync("/api/households/invitations/accept", new { token = invite.Token }, CT), HttpStatusCode.OK);
    }
    private static async Task<ShoppingListView> Create(HttpClient c, Guid h, string name = "Haftalık alışveriş") =>
        await Read<ShoppingListView>(await c.PostAsJsonAsync(Root(h), new { name, description = " Test " }, CT), HttpStatusCode.Created);
    private static async Task<ShoppingItemView> Add(HttpClient c, Guid h, Guid l, string name = "Süt") =>
        await Read<ShoppingItemView>(await c.PostAsJsonAsync(Items(h, l), new { name, quantity = 1.25m, unit = " litre ", note = " Soğuk " }, CT), HttpStatusCode.Created);
    private static async Task<ShoppingListView> Current(HttpClient c, Guid h, Guid l) => await Read<ShoppingListView>(await c.GetAsync(List(h, l), CT));
    private static async Task<HttpResponseMessage> Delete(HttpClient c, string url, string version)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, url); request.Headers.TryAddWithoutValidation("If-Match", '"' + version + '"'); return await c.SendAsync(request, CT);
    }
    private static Task<HttpResponseMessage> Complete(HttpClient c, Guid h, Guid l, ShoppingItemView i, bool value) =>
        c.PatchAsJsonAsync(Item(h, l, i.Id) + "/completion", new { isCompleted = value, concurrencyToken = i.ConcurrencyToken }, CT);

    [Fact]
    public async Task OwnerAndMemberShareListsAndItemsWithJwtCreatorAndUtcDates()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync(); using var a = await User(app); using var b = await User(app);
        var h = await House(a); await Join(a, b, h.Id);
        var l = await Create(b, h.Id); var profile = await Read<UserProfile>(await b.GetAsync("/api/auth/me", CT)); Assert.Equal(profile.Id, l.CreatedByUserId);
        var item = await Read<ShoppingItemView>(await b.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "  Türk kahvesi  ", quantity = 2.125m, unit = " kg ", note = " Taze ", createdByUserId = Guid.NewGuid(), householdId = Guid.NewGuid() }, CT), HttpStatusCode.Created);
        Assert.Equal(profile.Id, item.CreatedByUserId); Assert.Equal("Türk kahvesi", item.Name); Assert.Equal("kg", item.Unit); Assert.Equal("Taze", item.Note);
        Assert.Equal(TimeSpan.Zero, item.CreatedAtUtc.Offset); Assert.Equal(TimeSpan.Zero, l.CreatedAtUtc.Offset);
        Assert.Equal(8, Convert.FromBase64String(item.ConcurrencyToken).Length);
        var page = await Read<ShoppingPage<ShoppingListView>>(await a.GetAsync(Root(h.Id), CT)); Assert.Equal(l.Id, Assert.Single(page.Items).Id);
        Assert.Equal(l.Id, (await Current(a, h.Id, l.Id)).Id);
        Assert.Equal(item.Id, Assert.Single((await Read<ShoppingPage<ShoppingItemView>>(await a.GetAsync(Items(h.Id, l.Id), CT))).Items).Id);
    }
    [Fact]
    public async Task EditListAndItemPreservesSeparateQuantityUnitAndCompletionFields()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id);
        using (var response = await c.GetAsync(List(h.Id, l.Id), CT)) { Assert.Equal('"' + l.ConcurrencyToken + '"', response.Headers.ETag?.ToString()); Assert.Equal("no-store", response.Headers.CacheControl?.ToString()); }
        var edited = await Read<ShoppingListView>(await c.PutAsJsonAsync(List(h.Id, l.Id), new { name = " Yeni liste ", description = " ", concurrencyToken = l.ConcurrencyToken }, CT));
        Assert.Equal("Yeni liste", edited.Name); Assert.Null(edited.Description); Assert.NotEqual(l.ConcurrencyToken, edited.ConcurrencyToken);
        var item = await Add(c, h.Id, l.Id);
        var updated = await Read<ShoppingItemView>(await c.PutAsJsonAsync(Item(h.Id, l.Id, item.Id), new { name = "Yumurta", quantity = 12m, unit = "adet", note = (string?)null, concurrencyToken = item.ConcurrencyToken, isCompleted = true }, CT));
        Assert.Equal(12m, updated.Quantity); Assert.Equal("adet", updated.Unit); Assert.False(updated.IsCompleted); Assert.Null(updated.CompletedByUserId);
        Assert.NotEqual(item.ConcurrencyToken, updated.ConcurrencyToken);
    }
    [Fact]
    public async Task CompletionIsIdempotentWithCurrentVersionAndKeepsFirstCompleter()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        var l = await Create(a, h.Id); var i = await Add(a, h.Id, l.Id);
        var completed = await Read<ShoppingItemView>(await Complete(b, h.Id, l.Id, i, true)); var bProfile = await Read<UserProfile>(await b.GetAsync("/api/auth/me", CT));
        Assert.True(completed.IsCompleted); Assert.Equal(bProfile.Id, completed.CompletedByUserId); Assert.NotNull(completed.CompletedAtUtc); Assert.Equal(TimeSpan.Zero, completed.CompletedAtUtc.Value.Offset);
        var retry = await Read<ShoppingItemView>(await Complete(a, h.Id, l.Id, completed, true)); Assert.Equal(completed, retry);
        Status(await Complete(b, h.Id, l.Id, i, true), HttpStatusCode.Conflict);
        var pending = await Read<ShoppingItemView>(await Complete(a, h.Id, l.Id, retry, false)); Assert.False(pending.IsCompleted); Assert.Null(pending.CompletedAtUtc); Assert.Null(pending.CompletedByUserId);
    }
    [Fact]
    public async Task DuplicateNamesRemainDistinctAndItemsInvalidateParentVersion()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id);
        var first = await Add(c, h.Id, l.Id); var second = await Add(c, h.Id, l.Id); Assert.NotEqual(first.Id, second.Id);
        var page = await Read<ShoppingPage<ShoppingItemView>>(await c.GetAsync(Items(h.Id, l.Id), CT)); Assert.Equal(2, page.TotalCount);
        Status(await Delete(c, List(h.Id, l.Id), l.ConcurrencyToken), HttpStatusCode.Conflict);
    }
    [Fact]
    public async Task ArchiveBlocksEveryWriteUntilRestoredButAllowsReads()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id); var i = await Add(c, h.Id, l.Id);
        l = await Current(c, h.Id, l.Id);
        var archived = await Read<ShoppingListView>(await c.PatchAsJsonAsync(List(h.Id, l.Id) + "/archive", new { isArchived = true, concurrencyToken = l.ConcurrencyToken }, CT));
        Assert.True(archived.IsArchived); Assert.Empty((await Read<ShoppingPage<ShoppingListView>>(await c.GetAsync(Root(h.Id), CT))).Items);
        Assert.Single((await Read<ShoppingPage<ShoppingListView>>(await c.GetAsync(Root(h.Id) + "?includeArchived=true", CT))).Items);
        Assert.Single((await Read<ShoppingPage<ShoppingItemView>>(await c.GetAsync(Items(h.Id, l.Id), CT))).Items);
        Status(await c.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Yeni", quantity = 1 }, CT), HttpStatusCode.Conflict);
        Status(await c.PutAsJsonAsync(List(h.Id, l.Id), new { name = "Yasak", concurrencyToken = archived.ConcurrencyToken }, CT), HttpStatusCode.Conflict);
        Status(await c.PutAsJsonAsync(Item(h.Id, l.Id, i.Id), new { name = "Yasak", quantity = 1, concurrencyToken = i.ConcurrencyToken }, CT), HttpStatusCode.Conflict);
        Status(await Complete(c, h.Id, l.Id, i, true), HttpStatusCode.Conflict);
        Status(await Delete(c, Item(h.Id, l.Id, i.Id), i.ConcurrencyToken), HttpStatusCode.Conflict);
        Status(await Delete(c, List(h.Id, l.Id), archived.ConcurrencyToken), HttpStatusCode.Conflict);
        Assert.Equal(archived, await Read<ShoppingListView>(await c.PatchAsJsonAsync(List(h.Id, l.Id) + "/archive", new { isArchived = true, concurrencyToken = archived.ConcurrencyToken }, CT)));
        var restored = await Read<ShoppingListView>(await c.PatchAsJsonAsync(List(h.Id, l.Id) + "/archive", new { isArchived = false, concurrencyToken = archived.ConcurrencyToken }, CT)); Assert.False(restored.IsArchived);
        Status(await Complete(c, h.Id, l.Id, i, true), HttpStatusCode.OK);
    }
    [Fact]
    public async Task DeleteItemsAndListsRequireFreshVersionAndCascadeOnlyOwnItems()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id); var i = await Add(c, h.Id, l.Id);
        var done = await Read<ShoppingItemView>(await Complete(c, h.Id, l.Id, i, true));
        Status(await Delete(c, Item(h.Id, l.Id, i.Id), i.ConcurrencyToken), HttpStatusCode.Conflict);
        Status(await Delete(c, Item(h.Id, l.Id, i.Id), done.ConcurrencyToken), HttpStatusCode.NoContent);
        var other = await Create(c, h.Id, "Kalıcı test listesi"); var otherItem = await Add(c, h.Id, other.Id);
        var owned = await Add(c, h.Id, l.Id); l = await Current(c, h.Id, l.Id); Status(await Delete(c, List(h.Id, l.Id), l.ConcurrencyToken), HttpStatusCode.NoContent);
        await using var db = app.Db(); Assert.False(await db.ShoppingItems.AnyAsync(x => x.Id == owned.Id, CT)); Assert.True(await db.ShoppingItems.AnyAsync(x => x.Id == otherItem.Id, CT));
    }
    [Fact]
    public async Task ConcurrentItemUpdatesAndCompletionHaveOneWinner()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        var l = await Create(a, h.Id); var i = await Add(a, h.Id, l.Id);
        var results = await Task.WhenAll(a.PutAsJsonAsync(Item(h.Id, l.Id, i.Id), new { name = "Edited", quantity = 2, concurrencyToken = i.ConcurrencyToken }, CT), Complete(b, h.Id, l.Id, i, true));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict); foreach (var r in results) r.Dispose();
    }
    [Fact]
    public async Task ConcurrentListEditsAndArchiveHaveOneWinner()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id);
        var results = await Task.WhenAll(c.PutAsJsonAsync(List(h.Id, l.Id), new { name = "Edited", concurrencyToken = l.ConcurrencyToken }, CT), c.PatchAsJsonAsync(List(h.Id, l.Id) + "/archive", new { isArchived = true, concurrencyToken = l.ConcurrencyToken }, CT));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict); foreach (var r in results) r.Dispose();
    }
    [Fact]
    public async Task CrossHouseholdAndWrongListItemIdsCannotLeakOrMutateData()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var outsider = await User(app); var h = await House(a); var otherHouse = await House(a);
        var l = await Create(a, h.Id); var otherList = await Create(a, otherHouse.Id); var i = await Add(a, h.Id, l.Id);
        Status(await outsider.GetAsync(Root(h.Id), CT), HttpStatusCode.NotFound); Status(await outsider.GetAsync(Items(h.Id, l.Id), CT), HttpStatusCode.NotFound);
        Status(await outsider.PostAsJsonAsync(Root(h.Id), new { name = "Forbidden" }, CT), HttpStatusCode.NotFound);
        Status(await a.GetAsync(List(otherHouse.Id, l.Id), CT), HttpStatusCode.NotFound);
        Status(await a.GetAsync(Items(otherHouse.Id, l.Id), CT), HttpStatusCode.NotFound);
        Status(await Complete(a, otherHouse.Id, otherList.Id, i, true), HttpStatusCode.NotFound);
        Status(await Delete(a, Item(otherHouse.Id, otherList.Id, i.Id), i.ConcurrencyToken), HttpStatusCode.NotFound);
        Status(await a.PutAsJsonAsync(Item(otherHouse.Id, otherList.Id, i.Id), new { name = "Bad", quantity = 1, concurrencyToken = i.ConcurrencyToken }, CT), HttpStatusCode.NotFound);
        Status(await outsider.PatchAsJsonAsync(List(h.Id, l.Id) + "/archive", new { isArchived = true, concurrencyToken = l.ConcurrencyToken }, CT), HttpStatusCode.NotFound);
    }
    [Fact]
    public async Task RemovedMemberCannotReadOrWriteShoppingResources()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        var l = await Create(b, h.Id); var i = await Add(b, h.Id, l.Id); var members = await Read<MemberView[]>(await a.GetAsync($"/api/households/{h.Id}/members", CT)); var target = Assert.Single(members, m => m.Role == "Member");
        Status(await a.DeleteAsync($"/api/households/{h.Id}/members/{target.Id}", CT), HttpStatusCode.NoContent);
        Status(await b.GetAsync(Root(h.Id), CT), HttpStatusCode.NotFound); Status(await b.GetAsync(List(h.Id, l.Id), CT), HttpStatusCode.NotFound);
        Status(await b.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Forbidden", quantity = 1 }, CT), HttpStatusCode.NotFound); Status(await Complete(b, h.Id, l.Id, i, true), HttpStatusCode.NotFound);
        Assert.Single((await Read<ShoppingPage<ShoppingItemView>>(await a.GetAsync(Items(h.Id, l.Id), CT))).Items);
    }
    [Theory]
    [InlineData("GET", "")]
    [InlineData("POST", "")]
    [InlineData("GET", "/00000000-0000-4000-8000-000000000001")]
    [InlineData("PUT", "/00000000-0000-4000-8000-000000000001")]
    [InlineData("DELETE", "/00000000-0000-4000-8000-000000000001")]
    [InlineData("PATCH", "/00000000-0000-4000-8000-000000000001/archive")]
    [InlineData("GET", "/00000000-0000-4000-8000-000000000001/items")]
    [InlineData("POST", "/00000000-0000-4000-8000-000000000001/items")]
    [InlineData("PUT", "/00000000-0000-4000-8000-000000000001/items/00000000-0000-4000-8000-000000000002")]
    [InlineData("DELETE", "/00000000-0000-4000-8000-000000000001/items/00000000-0000-4000-8000-000000000002")]
    [InlineData("PATCH", "/00000000-0000-4000-8000-000000000001/items/00000000-0000-4000-8000-000000000002/completion")]
    public async Task EveryShoppingEndpointRequiresAuthentication(string method, string suffix)
    {
        await using var app = new SqlAuthApp(); using var c = app.Client(); using var request = new HttpRequestMessage(new HttpMethod(method), Root(Guid.NewGuid()) + suffix) { Content = JsonContent.Create(new { }) };
        Status(await c.SendAsync(request, CT), HttpStatusCode.Unauthorized);
    }
    [Theory]
    [InlineData("0")]
    [InlineData("-1")]
    [InlineData("0.0001")]
    [InlineData("1000000000")]
    [InlineData("1.2345")]
    public async Task InvalidQuantityIsRejectedWithoutSqlRounding(string quantity)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id);
        using var body = new StringContent("{\"name\":\"Test\",\"quantity\":" + quantity + "}", Encoding.UTF8, "application/json");
        Status(await c.PostAsync(Items(h.Id, l.Id), body, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task FieldLimitsMalformedJsonAndMissingPatchFieldsAreRejected()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id); var i = await Add(c, h.Id, l.Id);
        foreach (var bad in new[] { "", " ", new string('a', 101), "bad\nname" }) {
            Status(await c.PostAsJsonAsync(Root(h.Id), new { name = bad }, CT), HttpStatusCode.BadRequest);
            Status(await c.PostAsJsonAsync(Items(h.Id, l.Id), new { name = bad, quantity = 1 }, CT), HttpStatusCode.BadRequest);
        }
        Status(await c.PostAsJsonAsync(Root(h.Id), new { name = "Valid", description = new string('a', 501) }, CT), HttpStatusCode.BadRequest);
        Status(await c.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Valid", quantity = 1, unit = new string('a', 21) }, CT), HttpStatusCode.BadRequest);
        Status(await c.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Valid", quantity = 1, note = new string('a', 501) }, CT), HttpStatusCode.BadRequest);
        Status(await c.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Valid", quantity = 1, unit = "bad\nunit" }, CT), HttpStatusCode.BadRequest);
        Status(await c.PatchAsJsonAsync(Item(h.Id, l.Id, i.Id) + "/completion", new { concurrencyToken = i.ConcurrencyToken }, CT), HttpStatusCode.BadRequest);
        Status(await c.PatchAsJsonAsync(List(h.Id, l.Id) + "/archive", new { concurrencyToken = l.ConcurrencyToken }, CT), HttpStatusCode.BadRequest);
        using var malformed = new StringContent("{invalid", Encoding.UTF8, "application/json");
        using var rejected = await c.PostAsync(Root(h.Id), malformed, CT);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Equal("no-store", rejected.Headers.CacheControl?.ToString());
        Assert.True(rejected.Headers.Contains("X-Request-ID"));
        Assert.DoesNotContain("Exception", await rejected.Content.ReadAsStringAsync(CT));
        Status(await c.GetAsync(Root(h.Id) + "?page=bad", CT), HttpStatusCode.BadRequest);
    }
    [Theory]
    [InlineData(0, 50)]
    [InlineData(1, 0)]
    [InlineData(1, 101)]
    [InlineData(10001, 10)]
    public async Task InvalidPaginationRejected(int page, int size)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c);
        Status(await c.GetAsync(Root(h.Id) + $"?page={page}&pageSize={size}", CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task PaginationIsBoundedOrderedAndContainsNoOverlappingRows()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c);
        var first = await Create(c, h.Id); await Create(c, h.Id); await Create(c, h.Id);
        var a = await Read<ShoppingPage<ShoppingListView>>(await c.GetAsync(Root(h.Id) + "?pageSize=2", CT)); var b = await Read<ShoppingPage<ShoppingListView>>(await c.GetAsync(Root(h.Id) + "?page=2&pageSize=2", CT));
        Assert.Equal(3, a.TotalCount); Assert.Equal(2, a.Items.Count); Assert.Single(b.Items); Assert.Empty(a.Items.Select(l => l.Id).Intersect(b.Items.Select(l => l.Id)));
        await Add(c, h.Id, first.Id); await Add(c, h.Id, first.Id);
        var items = await Read<ShoppingPage<ShoppingItemView>>(await c.GetAsync(Items(h.Id, first.Id) + "?pageSize=1", CT)); Assert.Equal(2, items.TotalCount); Assert.Single(items.Items);
    }
    [Theory]
    [InlineData(null)]
    [InlineData("*")]
    [InlineData("AAAAAAAAAAA=")]
    [InlineData("W/\"AAAAAAAAAAA=\"")]
    [InlineData("\"invalid\"")]
    public async Task DeleteRejectsMissingWeakOrMalformedEtag(string? header)
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id);
        using var request = new HttpRequestMessage(HttpMethod.Delete, List(h.Id, l.Id)); if (header is not null) request.Headers.TryAddWithoutValidation("If-Match", header);
        Status(await c.SendAsync(request, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task DatabaseRowversionRejectsAnExternalStaleWriter()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id); var i = await Add(c, h.Id, l.Id);
        await using var one = app.Db(); await using var two = app.Db(); var old = await two.ShoppingItems.SingleAsync(x => x.Id == i.Id, CT);
        var fresh = await one.ShoppingItems.SingleAsync(x => x.Id == i.Id, CT); fresh.Name = "First"; await one.SaveChangesAsync(CT);
        old.Name = "Second"; await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => two.SaveChangesAsync(CT));
    }
    [Fact]
    public async Task CapacityLimitsAreEnforcedAndCanBeRecoveredByDeletion()
    {
        await using var app = new SqlAuthApp(); using var c = await User(app); var h = await House(c); var l = await Create(c, h.Id); var owner = l.CreatedByUserId;
        await using (var db = app.Db()) {
            for (var j = 0; j < ShoppingValidation.MaxItems; j++) db.ShoppingItems.Add(new ShoppingItem { Id = Guid.NewGuid(), ShoppingListId = l.Id, Name = "Capacity test", Quantity = 1, CreatedByUserId = owner, CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow });
            for (var j = 1; j < ShoppingValidation.MaxLists; j++) db.ShoppingLists.Add(new ShoppingList { Id = Guid.NewGuid(), HouseholdId = h.Id, Name = "Capacity test", CreatedByUserId = owner, CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync(CT);
        }
        Status(await c.PostAsJsonAsync(Root(h.Id), new { name = "Too many" }, CT), HttpStatusCode.Conflict);
        Status(await c.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Too many", quantity = 1 }, CT), HttpStatusCode.Conflict);
        var i = Assert.Single((await Read<ShoppingPage<ShoppingItemView>>(await c.GetAsync(Items(h.Id, l.Id) + "?pageSize=1", CT))).Items);
        Status(await Delete(c, Item(h.Id, l.Id, i.Id), i.ConcurrencyToken), HttpStatusCode.NoContent); Status(await c.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Allowed again", quantity = 1 }, CT), HttpStatusCode.Created);
    }
    [Fact]
    public async Task MembershipRemovalCannotPassShoppingTransactionLock()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app); var h = await House(a); await Join(a, b, h.Id);
        var l = await Create(a, h.Id); var members = await Read<MemberView[]>(await a.GetAsync($"/api/households/{h.Id}/members", CT)); var member = Assert.Single(members, m => m.Role == "Member");
        await using var scope = app.Services.CreateAsyncScope(); var store = scope.ServiceProvider.GetRequiredService<IShoppingStore>();
        await using (var tx = await store.BeginAsync(h.Id, true, CT)) {
            Assert.True(await store.IsMemberAsync(h.Id, member.UserId, CT));
            var removing = a.DeleteAsync($"/api/households/{h.Id}/members/{member.Id}", CT);
            await Task.Delay(100, CT); Assert.False(removing.IsCompleted);
            store.Add(new ShoppingItem { Id = Guid.NewGuid(), ShoppingListId = l.Id, Name = "Authorized before removal", Quantity = 1, CreatedByUserId = member.UserId, CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow });
            await store.SaveAsync(CT); await tx.CommitAsync(CT); Status(await removing, HttpStatusCode.NoContent);
        }
        Status(await b.PostAsJsonAsync(Items(h.Id, l.Id), new { name = "Forbidden after removal", quantity = 1 }, CT), HttpStatusCode.NotFound);
    }
    [Fact]
    public async Task ProductionRejectsHttpForShoppingAndAcceptsAuthorizedHttps()
    {
        await using var app = new SqlAuthApp(production: true); using var https = await User(app); var h = await House(https); using var http = app.Client(false); http.DefaultRequestHeaders.Authorization = https.DefaultRequestHeaders.Authorization;
        Status(await http.GetAsync(Root(h.Id), CT), HttpStatusCode.BadRequest); Status(await https.GetAsync(Root(h.Id), CT), HttpStatusCode.OK);
    }
}
