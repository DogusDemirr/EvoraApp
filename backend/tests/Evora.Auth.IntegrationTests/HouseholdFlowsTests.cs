using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Evora.Application.Households;
using Evora.Domain.Households;
using Evora.Infrastructure.Households;
using Evora.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using static Evora.Auth.IntegrationTests.SqlAuthApp;

namespace Evora.Auth.IntegrationTests;

[Collection("RealSqlAuth")]
public sealed class HouseholdFlowsTests
{
    [Fact]
    public async Task TwoAccountsShareOnlyTheirJoinedHouseholdsAndThirdAccountCannotAccess()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync();
        using var a = await User(app); using var b = await User(app); using var outsider = await User(app);
        var shared = await Create(a); var privateHouse = await Create(a, "Sadece sahibin hanesi");
        var invite = await Invite(a, shared.Id);
        var accepted = await Read<HouseholdView>(await Accept(b, invite.Token)); Assert.Equal(shared.Id, accepted.Id); Assert.Equal("Member", accepted.Role);
        var aHouses = await Read<HouseholdView[]>(await a.GetAsync(Root, CT)); var bHouses = await Read<HouseholdView[]>(await b.GetAsync(Root, CT));
        Assert.Equal(2, aHouses.Length); Assert.Equal(shared.Id, Assert.Single(bHouses).Id);
        var aMembers = await Members(a, shared.Id); var bMembers = await Members(b, shared.Id);
        Assert.Equal(aMembers.Select(m => m.Id), bMembers.Select(m => m.Id)); Assert.Equal(2, aMembers.Length);
        Assert.Single(aMembers, m => m.Role == "Owner"); Assert.Single(aMembers, m => m.Role == "Member");
        await Status(await b.GetAsync($"{Root}/{privateHouse.Id}", CT), HttpStatusCode.NotFound);
        Assert.Empty(await Read<HouseholdView[]>(await outsider.GetAsync(Root, CT)));
        await Status(await outsider.GetAsync($"{Root}/{shared.Id}/members", CT), HttpStatusCode.NotFound);
        await using var db = app.Db(); var row = await db.HouseholdInvitations.SingleAsync(i => i.Id == invite.Id, CT);
        Assert.True(row.TokenHash == new InvitationTokens().Hash(invite.Token)); Assert.Equal(64, row.TokenHash.Length); Assert.Equal(1, row.UsedCount);
    }
    [Fact]
    public async Task InvitationUseLimitIsSharedAcrossIndependentApiHosts()
    {
        await using var first = new SqlAuthApp(); await using var second = new SqlAuthApp();
        second.Options.SigningKey = first.Options.SigningKey;
        using var a = await User(first); using var b = await User(first); using var c = await User(first);
        using var cOnSecondHost = second.Client(); cOnSecondHost.DefaultRequestHeaders.Authorization = c.DefaultRequestHeaders.Authorization;
        var h = await Create(a); var invite = await Invite(a, h.Id);
        var results = await Task.WhenAll(Accept(b, invite.Token), Accept(cOnSecondHost, invite.Token));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(results, r => r.StatusCode == HttpStatusCode.NotFound);
        foreach (var result in results) result.Dispose();
        await using var db = first.Db(); Assert.Equal(1, (await db.HouseholdInvitations.SingleAsync(i => i.Id == invite.Id, CT)).UsedCount);
        Assert.Equal(2, (await Members(a, h.Id)).Length);
    }
    [Fact]
    public async Task RemovedMemberNeedsFreshInvitationAndTransferredOwnerCanRemovePreviousOwner()
    {
        await using var app = new SqlAuthApp(); using var a = await User(app); using var b = await User(app);
        var h = await Create(a); var originalInvite = await Invite(a, h.Id);
        await Status(await Accept(b, originalInvite.Token), HttpStatusCode.OK);
        var member = Assert.Single(await Members(a, h.Id), m => m.Role == "Member");
        await Status(await a.DeleteAsync($"{Root}/{h.Id}/members/{member.Id}", CT), HttpStatusCode.NoContent);
        Assert.Empty(await Read<HouseholdView[]>(await b.GetAsync(Root, CT)));
        await Status(await Accept(b, originalInvite.Token), HttpStatusCode.NotFound);
        var fresh = await Invite(a, h.Id); await Status(await Accept(b, fresh.Token), HttpStatusCode.OK);
        var members = await Members(a, h.Id); var newMember = Assert.Single(members, m => m.Role == "Member"); var previousOwner = Assert.Single(members, m => m.Role == "Owner");
        var current = await Current(a, h.Id);
        await Status(await a.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = newMember.Id, concurrencyToken = current.ConcurrencyToken }, CT), HttpStatusCode.OK);
        await Status(await b.DeleteAsync($"{Root}/{h.Id}/members/{previousOwner.Id}", CT), HttpStatusCode.NoContent);
        await Status(await a.GetAsync($"{Root}/{h.Id}", CT), HttpStatusCode.NotFound);
        await Status(await b.PostAsync($"{Root}/{h.Id}/leave", null, CT), HttpStatusCode.Conflict);
        Assert.Equal(newMember.Id, Assert.Single(await Members(b, h.Id)).Id);
    }
    private const string Root = "/api/households";
    private static async Task<HttpClient> User(SqlAuthApp app)
    {
        var client = app.Client(); var account = await app.RegisterAsync(client);
        var pair = await LoginAsync(client, account.Email, account.Password);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", pair.AccessToken);
        return client;
    }
    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using (response)
        {
            Assert.Equal(expected, response.StatusCode);
            var value = await response.Content.ReadFromJsonAsync<T>(CT); Assert.NotNull(value); return value;
        }
    }
    private static async Task Status(HttpResponseMessage response, HttpStatusCode expected)
    { using (response) { Assert.Equal(expected, response.StatusCode); await response.Content.LoadIntoBufferAsync(CT); } }
    private static async Task<HouseholdView> Create(HttpClient client, string name = "Evora test evi") =>
        await Read<HouseholdView>(await client.PostAsJsonAsync(Root, new { name, description = " Test açıklaması " }, CT), HttpStatusCode.Created);
    private static async Task<InvitationView> Invite(HttpClient client, Guid id, int maxUses = 1) =>
        await Read<InvitationView>(await client.PostAsJsonAsync($"{Root}/{id}/invitations", new { maxUses }, CT), HttpStatusCode.Created);
    private static Task<HttpResponseMessage> Accept(HttpClient client, string token) => client.PostAsJsonAsync(Root + "/invitations/accept", new { token }, CT);
    private static async Task<MemberView[]> Members(HttpClient client, Guid id) => await Read<MemberView[]>(await client.GetAsync($"{Root}/{id}/members", CT));
    private static async Task<HouseholdView> Current(HttpClient client, Guid id) => await Read<HouseholdView>(await client.GetAsync($"{Root}/{id}", CT));
    private static async Task<(HouseholdView House, MemberView Member)> Join(HttpClient owner, HttpClient member)
    {
        var h = await Create(owner); var invitation = await Invite(owner, h.Id);
        await Status(await Accept(member, invitation.Token), HttpStatusCode.OK);
        var list = await Members(owner, h.Id); return (h, Assert.Single(list, x => x.Role == "Member"));
    }

    [Fact]
    public async Task SoloOwnerAndMultipleHouseholdsUseRealSqlWithoutClientUserIdTrust()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync(); using var owner = await User(app); using var outsider = await User(app);
        var h = await Read<HouseholdView>(await owner.PostAsJsonAsync(Root, new { name = "  Tek kişilik ev  ", userId = Guid.NewGuid() }, CT), HttpStatusCode.Created);
        Assert.Equal("Tek kişilik ev", h.Name); Assert.Equal("Owner", h.Role); Assert.Equal(TimeSpan.Zero, h.CreatedAtUtc.Offset);
        Assert.Equal(8, Convert.FromBase64String(h.ConcurrencyToken).Length);
        var members = await Members(owner, h.Id); var first = Assert.Single(members); Assert.Equal(h.CreatedByUserId, first.UserId);
        await Create(owner, "İkinci ev"); var houses = await Read<HouseholdView[]>(await owner.GetAsync(Root, CT)); Assert.Equal(2, houses.Length);
        Assert.Empty(await Read<HouseholdView[]>(await outsider.GetAsync(Root + "?userId=" + first.UserId, CT)));
    }

    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    [InlineData("A")]
    [InlineData("Bad\nname")]
    public async Task InvalidNamesAreRejected(string name)
    {
        await using var app = new SqlAuthApp(); using var client = await User(app);
        await Status(await client.PostAsJsonAsync(Root, new { name }, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task OversizedAndMissingFieldsAreRejected()
    {
        await using var app = new SqlAuthApp(); using var client = await User(app);
        foreach (var body in new[] { new { name = (string?)null, description = (string?)null }, new { name = (string?)new string('a', 101), description = (string?)null }, new { name = (string?)"Ev", description = (string?)new string('a', 501) } })
            await Status(await client.PostAsJsonAsync(Root, body, CT), HttpStatusCode.BadRequest);
    }
    [Theory]
    [InlineData("GET", "")]
    [InlineData("POST", "")]
    [InlineData("GET", "/00000000-0000-0000-0000-000000000001")]
    [InlineData("PUT", "/00000000-0000-0000-0000-000000000001")]
    [InlineData("GET", "/00000000-0000-0000-0000-000000000001/members")]
    [InlineData("DELETE", "/00000000-0000-0000-0000-000000000001/members/00000000-0000-0000-0000-000000000002")]
    [InlineData("POST", "/00000000-0000-0000-0000-000000000001/invitations")]
    [InlineData("DELETE", "/00000000-0000-0000-0000-000000000001/invitations/00000000-0000-0000-0000-000000000002")]
    [InlineData("POST", "/invitations/accept")]
    [InlineData("POST", "/00000000-0000-0000-0000-000000000001/leave")]
    [InlineData("POST", "/00000000-0000-0000-0000-000000000001/transfer-ownership")]
    public async Task EveryEndpointRequiresAuthentication(string method, string path)
    {
        await using var app = new SqlAuthApp(); using var client = app.Client();
        using var request = new HttpRequestMessage(new HttpMethod(method), Root + path) { Content = JsonContent.Create(new { }) };
        await Status(await client.SendAsync(request, CT), HttpStatusCode.Unauthorized);
    }
    [Fact]
    public async Task OutsidersCannotDiscoverOrMutateHouseholdOrMembers()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var outsider = await User(app);
        var h = await Create(owner); var invite = await Invite(owner, h.Id); var member = Assert.Single(await Members(owner, h.Id));
        await Status(await outsider.GetAsync($"{Root}/{h.Id}", CT), HttpStatusCode.NotFound);
        await Status(await outsider.GetAsync($"{Root}/{h.Id}/members", CT), HttpStatusCode.NotFound);
        await Status(await outsider.PutAsJsonAsync($"{Root}/{h.Id}", new { name = "Saldırgan", concurrencyToken = h.ConcurrencyToken }, CT), HttpStatusCode.NotFound);
        await Status(await outsider.DeleteAsync($"{Root}/{h.Id}/members/{member.Id}", CT), HttpStatusCode.NotFound);
        await Status(await outsider.PostAsJsonAsync($"{Root}/{h.Id}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.NotFound);
        await Status(await outsider.DeleteAsync($"{Root}/{h.Id}/invitations/{invite.Id}", CT), HttpStatusCode.NotFound);
        await Status(await outsider.PostAsync($"{Root}/{h.Id}/leave", null, CT), HttpStatusCode.NotFound);
        await Status(await outsider.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = member.Id, concurrencyToken = h.ConcurrencyToken }, CT), HttpStatusCode.NotFound);
    }
    [Fact]
    public async Task MembersCanReadButCannotPerformOwnerActions()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var (h, m) = await Join(owner, member); var current = await Current(member, h.Id); Assert.Equal("Member", current.Role); Assert.Equal(2, (await Members(member, h.Id)).Length);
        await Status(await member.PutAsJsonAsync($"{Root}/{h.Id}", new { name = "Değişiklik", concurrencyToken = current.ConcurrencyToken }, CT), HttpStatusCode.Forbidden);
        await Status(await member.PostAsJsonAsync($"{Root}/{h.Id}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.Forbidden);
        await Status(await member.DeleteAsync($"{Root}/{h.Id}/invitations/{Guid.NewGuid()}", CT), HttpStatusCode.Forbidden);
        await Status(await member.DeleteAsync($"{Root}/{h.Id}/members/{m.Id}", CT), HttpStatusCode.Forbidden);
        await Status(await member.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = m.Id, concurrencyToken = current.ConcurrencyToken }, CT), HttpStatusCode.Forbidden);
    }
    [Fact]
    public async Task OwnerUpdatesAndStaleOrInvalidConcurrencyAreRejected()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); var h = await Create(owner);
        var updated = await Read<HouseholdView>(await owner.PutAsJsonAsync($"{Root}/{h.Id}", new { name = "  Yeni ev  ", description = " ", concurrencyToken = h.ConcurrencyToken }, CT));
        Assert.Equal("Yeni ev", updated.Name); Assert.Null(updated.Description); Assert.NotEqual(h.ConcurrencyToken, updated.ConcurrencyToken);
        await Status(await owner.PutAsJsonAsync($"{Root}/{h.Id}", new { name = "Eski kayıt", concurrencyToken = h.ConcurrencyToken }, CT), HttpStatusCode.Conflict);
        foreach (var invalid in new string?[] { null, "invalid", "AAAA" })
            await Status(await owner.PutAsJsonAsync($"{Root}/{h.Id}", new { name = "Geçersiz", concurrencyToken = invalid }, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task ConcurrentUpdatesHaveExactlyOneWinner()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); var h = await Create(owner);
        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(i => owner.PutAsJsonAsync($"{Root}/{h.Id}", new { name = "Ev " + i, concurrencyToken = h.ConcurrencyToken }, CT)));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK); Assert.Equal(3, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));
        foreach (var r in responses) r.Dispose();
    }
    [Fact]
    public async Task InvitationStoresOnlyHashAndNeverAppearsInReadsOrLogs()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); var h = await Create(owner); var invite = await Invite(owner, h.Id, 2);
        Assert.True(HouseholdService.ValidToken(invite.Token)); Assert.Equal(2, invite.MaxUses);
        Assert.InRange((invite.ExpiresAtUtc - DateTimeOffset.UtcNow).TotalHours, 47.9, 48.1);
        await using var db = app.Db(); var saved = await db.HouseholdInvitations.SingleAsync(x => x.Id == invite.Id, CT);
        Assert.True(saved.TokenHash == new InvitationTokens().Hash(invite.Token)); Assert.Equal(64, saved.TokenHash.Length);
        using var response = await owner.GetAsync($"{Root}/{h.Id}", CT);
        Assert.False((await response.Content.ReadAsStringAsync(CT)).Contains(invite.Token, StringComparison.Ordinal));
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        Assert.DoesNotContain(app.Logs, line => line.Contains(invite.Token, StringComparison.Ordinal));
        Assert.False(invite.ToString().Contains(invite.Token, StringComparison.Ordinal));
    }
    [Theory]
    [InlineData(0)]
    [InlineData(21)]
    public async Task InvalidInvitationUseLimitsAreRejected(int maxUses)
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); var h = await Create(owner);
        await Status(await owner.PostAsJsonAsync($"{Root}/{h.Id}/invitations", new { maxUses }, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task RevocationIsIdempotentAndExpiredAndRevokedInvitesCannotBeAccepted()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app); var h = await Create(owner);
        var revoked = await Invite(owner, h.Id); var expired = await Invite(owner, h.Id);
        for (var i = 0; i < 2; i++) await Status(await owner.DeleteAsync($"{Root}/{h.Id}/invitations/{revoked.Id}", CT), HttpStatusCode.NoContent);
        await Status(await Accept(member, revoked.Token), HttpStatusCode.NotFound);
        app.Clock.Advance(TimeSpan.FromHours(48)); await Status(await Accept(member, expired.Token), HttpStatusCode.NotFound);
        Assert.Single(await Members(owner, h.Id));
    }
    [Fact]
    public async Task UsedUpInvitationRejectsOtherUsersButSameUserRetryDoesNotConsumeAgain()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app); using var other = await User(app);
        var h = await Create(owner); var invite = await Invite(owner, h.Id);
        await Status(await Accept(member, invite.Token), HttpStatusCode.OK); await Status(await Accept(member, invite.Token), HttpStatusCode.OK);
        await Status(await Accept(other, invite.Token), HttpStatusCode.NotFound);
        await using var db = app.Db(); Assert.Equal(1, (await db.HouseholdInvitations.SingleAsync(x => x.Id == invite.Id, CT)).UsedCount);
        Assert.Equal(2, (await Members(owner, h.Id)).Length);
    }
    [Fact]
    public async Task ConcurrentDifferentUsersCannotExceedMaxUses()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app);
        using var a = await User(app); using var b = await User(app); using var c = await User(app);
        var h = await Create(owner); var invite = await Invite(owner, h.Id);
        var results = await Task.WhenAll(new[] { a, b, c }.Select(client => Accept(client, invite.Token)));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK); Assert.Equal(2, results.Count(r => r.StatusCode == HttpStatusCode.NotFound));
        foreach (var r in results) r.Dispose();
        await using var db = app.Db(); Assert.Equal(1, (await db.HouseholdInvitations.SingleAsync(x => x.Id == invite.Id, CT)).UsedCount);
        Assert.Equal(2, (await Members(owner, h.Id)).Length);
    }
    [Fact]
    public async Task ConcurrentSameUserCreatesOneMembershipAndConsumesOneSlot()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var h = await Create(owner); var invite = await Invite(owner, h.Id);
        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Accept(member, invite.Token)));
        foreach (var r in responses) await Status(r, HttpStatusCode.OK);
        await using var db = app.Db(); Assert.Equal(1, (await db.HouseholdInvitations.SingleAsync(x => x.Id == invite.Id, CT)).UsedCount);
        Assert.Equal(2, (await Members(owner, h.Id)).Length);
    }
    [Fact]
    public async Task RemovalAndLeaveRevokeAccessAndOwnerCannotLeaveOrRemoveSelf()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var (h, m) = await Join(owner, member); var ownerMember = Assert.Single(await Members(owner, h.Id), x => x.Role == "Owner");
        await Status(await owner.PostAsync($"{Root}/{h.Id}/leave", null, CT), HttpStatusCode.Conflict);
        await Status(await owner.DeleteAsync($"{Root}/{h.Id}/members/{ownerMember.Id}", CT), HttpStatusCode.Conflict);
        await Status(await owner.DeleteAsync($"{Root}/{h.Id}/members/{m.Id}", CT), HttpStatusCode.NoContent);
        await Status(await member.GetAsync($"{Root}/{h.Id}", CT), HttpStatusCode.NotFound);
        var invite = await Invite(owner, h.Id); await Status(await Accept(member, invite.Token), HttpStatusCode.OK);
        await Status(await member.PostAsync($"{Root}/{h.Id}/leave", null, CT), HttpStatusCode.NoContent);
        await Status(await member.GetAsync($"{Root}/{h.Id}/members", CT), HttpStatusCode.NotFound);
        Assert.Empty(await Read<HouseholdView[]>(await member.GetAsync(Root, CT)));
    }
    [Fact]
    public async Task TransferIsAtomicChangesPermissionsAndAllowsPreviousOwnerToLeave()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var (h, m) = await Join(owner, member); var current = await Current(owner, h.Id);
        var result = await Read<HouseholdView>(await owner.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = m.Id, concurrencyToken = current.ConcurrencyToken }, CT));
        Assert.Equal("Member", result.Role); var list = await Members(member, h.Id); Assert.Equal(m.Id, Assert.Single(list, x => x.Role == "Owner").Id);
        await Status(await owner.PostAsJsonAsync($"{Root}/{h.Id}/invitations", new { maxUses = 1 }, CT), HttpStatusCode.Forbidden);
        await Status(await owner.PostAsync($"{Root}/{h.Id}/leave", null, CT), HttpStatusCode.NoContent);
        await Status(await member.PostAsync($"{Root}/{h.Id}/leave", null, CT), HttpStatusCode.Conflict);
    }
    [Fact]
    public async Task ConcurrentTransferHasOneOwnerAndStaleTransferConflicts()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var a = await User(app); using var b = await User(app);
        var h = await Create(owner); var invite = await Invite(owner, h.Id, 2);
        await Status(await Accept(a, invite.Token), HttpStatusCode.OK); await Status(await Accept(b, invite.Token), HttpStatusCode.OK);
        var current = await Current(owner, h.Id); var targets = (await Members(owner, h.Id)).Where(x => x.Role == "Member").ToArray();
        var responses = await Task.WhenAll(targets.Select(m => owner.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = m.Id, concurrencyToken = current.ConcurrencyToken }, CT)));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Forbidden); foreach (var r in responses) r.Dispose();
        await using var db = app.Db(); Assert.Equal(1, await db.HouseholdMembers.CountAsync(x => x.HouseholdId == h.Id && x.Role == HouseholdRole.Owner, CT));
    }
    [Fact]
    public async Task CrossHouseholdMemberAndInvitationIdsCannotBeUsedForAnotherHousehold()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var a = await Create(owner); var (b, m) = await Join(owner, member); var invite = await Invite(owner, b.Id);
        await Status(await owner.DeleteAsync($"{Root}/{a.Id}/members/{m.Id}", CT), HttpStatusCode.NotFound);
        await Status(await owner.DeleteAsync($"{Root}/{a.Id}/invitations/{invite.Id}", CT), HttpStatusCode.NotFound);
        await Status(await owner.PostAsJsonAsync($"{Root}/{a.Id}/transfer-ownership", new { memberId = m.Id, concurrencyToken = a.ConcurrencyToken }, CT), HttpStatusCode.NotFound);
        await Status(await member.GetAsync($"{Root}/{a.Id}", CT), HttpStatusCode.NotFound);
        Assert.Equal(b.Id, Assert.Single(await Read<HouseholdView[]>(await member.GetAsync(Root, CT))).Id);
    }
    [Fact]
    public async Task InvalidOrUnknownTokensAreRejectedWithoutLeakingHousehold()
    {
        await using var app = new SqlAuthApp(); using var client = await User(app);
        foreach (var token in new string?[] { null, "", "bad", new string('!', 86) }) await Status(await Accept(client, token!), HttpStatusCode.BadRequest);
        await Status(await Accept(client, new InvitationTokens().Create()), HttpStatusCode.NotFound);
    }
    [Fact]
    public async Task CreateAndAcceptAreRateLimitedPerAuthenticatedUser()
    {
        await using var app = new SqlAuthApp(householdLimit: 2); using var a = await User(app); using var b = await User(app);
        await Create(a); await Create(a); await Status(await a.PostAsJsonAsync(Root, new { name = "Fazla ev" }, CT), HttpStatusCode.TooManyRequests);
        await Create(b); var unknown = new InvitationTokens().Create();
        for (var i = 0; i < 2; i++) await Status(await Accept(a, unknown), HttpStatusCode.NotFound);
        using var limited = await Accept(a, unknown); Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode); Assert.NotNull(limited.Headers.RetryAfter);
        await Status(await Accept(b, unknown), HttpStatusCode.NotFound);
    }
    [Fact]
    public async Task ProductionRejectsHttpAndRequiresHttpsForHouseholds()
    {
        await using var app = new SqlAuthApp(production: true); using var https = await User(app); using var http = app.Client(false);
        http.DefaultRequestHeaders.Authorization = https.DefaultRequestHeaders.Authorization;
        await Status(await http.GetAsync(Root, CT), HttpStatusCode.BadRequest); await Status(await https.GetAsync(Root, CT), HttpStatusCode.OK);
    }
    [Fact]
    public async Task PromotionFailureRollsBackOwnerDemotionInRealSql()
    {
        await using var app = new SqlAuthApp(configure: services => services.AddDbContext<EvoraDbContext>(options => options.AddInterceptors(new RejectPromotion())));
        using var owner = await User(app); using var member = await User(app);
        var (h, m) = await Join(owner, member); var before = await Current(owner, h.Id);
        await Status(await owner.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = m.Id, concurrencyToken = before.ConcurrencyToken }, CT), HttpStatusCode.Conflict);
        var after = await Current(owner, h.Id); Assert.Equal("Owner", after.Role); Assert.Equal(before.ConcurrencyToken, after.ConcurrencyToken);
        Assert.Equal(m.Id, Assert.Single(await Members(owner, h.Id), x => x.Role == "Member").Id);
        await using var db = app.Db(); Assert.Equal(1, await db.HouseholdMembers.CountAsync(x => x.HouseholdId == h.Id && x.Role == HouseholdRole.Owner, CT));
    }
    [Fact]
    public async Task TransferRejectsStaleVersionAndSelfTransfer()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var (h, m) = await Join(owner, member);
        await Status(await owner.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = m.Id, concurrencyToken = h.ConcurrencyToken }, CT), HttpStatusCode.Conflict);
        var current = await Current(owner, h.Id); var self = Assert.Single(await Members(owner, h.Id), x => x.Role == "Owner");
        await Status(await owner.PostAsJsonAsync($"{Root}/{h.Id}/transfer-ownership", new { memberId = self.Id, concurrencyToken = current.ConcurrencyToken }, CT), HttpStatusCode.BadRequest);
    }
    [Fact]
    public async Task ConcurrentRevokeAndAcceptAreSerializedAndNoFutureAcceptSucceeds()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app); using var next = await User(app);
        var h = await Create(owner); var invite = await Invite(owner, h.Id, 2);
        var acceptance = Accept(member, invite.Token); var revocation = owner.DeleteAsync($"{Root}/{h.Id}/invitations/{invite.Id}", CT);
        using var accepted = await acceptance; await Status(await revocation, HttpStatusCode.NoContent);
        Assert.True(accepted.StatusCode is HttpStatusCode.OK or HttpStatusCode.NotFound);
        await Status(await Accept(next, invite.Token), HttpStatusCode.NotFound);
        await using var db = app.Db(); var stored = await db.HouseholdInvitations.SingleAsync(x => x.Id == invite.Id, CT);
        Assert.NotNull(stored.RevokedAtUtc); Assert.Equal(accepted.StatusCode == HttpStatusCode.OK ? 1 : 0, stored.UsedCount);
    }
    [Fact]
    public async Task DatabaseRejectsDuplicateMembershipAndDuplicateOwner()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var (h, m) = await Join(owner, member); await using var db = app.Db();
        db.HouseholdMembers.Add(new HouseholdMember { Id = Guid.NewGuid(), HouseholdId = h.Id, UserId = m.UserId, Role = HouseholdRole.Member, JoinedAtUtc = DateTimeOffset.UtcNow });
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync(CT)); db.ChangeTracker.Clear();
        var stored = await db.HouseholdMembers.SingleAsync(x => x.Id == m.Id, CT); stored.Role = HouseholdRole.Owner;
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync(CT));
    }
    [Fact]
    public async Task RevokedInviteCannotBeReplayedEvenByExistingMember()
    {
        await using var app = new SqlAuthApp(); using var owner = await User(app); using var member = await User(app);
        var h = await Create(owner); var invite = await Invite(owner, h.Id);
        await Status(await Accept(member, invite.Token), HttpStatusCode.OK);
        await Status(await owner.DeleteAsync($"{Root}/{h.Id}/invitations/{invite.Id}", CT), HttpStatusCode.NoContent);
        await Status(await Accept(member, invite.Token), HttpStatusCode.NotFound);
    }
    private sealed class RejectPromotion : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<HouseholdMember>().Any(e => e.State == EntityState.Modified && e.Entity.Role == HouseholdRole.Owner))
                throw new HouseholdConflictException();
            return ValueTask.FromResult(result);
        }
    }
}
