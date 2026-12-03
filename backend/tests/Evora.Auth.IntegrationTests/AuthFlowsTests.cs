using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Evora.Application.Auth;
using Evora.Infrastructure.Auth;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Xunit;
using static Evora.Auth.IntegrationTests.SqlAuthApp;

namespace Evora.Auth.IntegrationTests;

[CollectionDefinition("RealSqlAuth", DisableParallelization = true)]
public sealed class RealSqlAuthCollection;

[Collection("RealSqlAuth")]
public sealed class AuthFlowsTests
{
    private static async Task<HttpStatusCode> Me(HttpClient client, string? token = null, string query = "")
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me" + query);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await client.SendAsync(request, CT); return response.StatusCode;
    }
    private static Task<HttpResponseMessage> Refresh(HttpClient client, string raw) => client.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = raw }, CT);

    [Fact]
    public async Task RegisterLoginAndMeUseRealSqlAndOnlyReturnOwnProfile()
    {
        await using var app = new SqlAuthApp(); await app.ProveSqlAsync(); using var client = app.Client();
        var account = await app.RegisterAsync(client); var other = await app.RegisterAsync(client);
        var pair = await LoginAsync(client, account.Email, account.Password);
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me?userId=" + other.User.Id);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", pair.AccessToken);
        using var response = await client.SendAsync(request, CT); Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var profile = await response.Content.ReadFromJsonAsync<UserProfile>(CT); Assert.NotNull(profile); Assert.Equal(account.User.Id, profile.Id);
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString() ?? "");
        await using var db = app.Db(); var row = await db.Users.SingleAsync(user => user.Id == account.User.Id, CT);
        Assert.False(string.Equals(row.PasswordHash, account.Password, StringComparison.Ordinal));
        Assert.True(new IdentityPasswordService(app.Options).Verify(row, account.Password, out _));
        Assert.True(await db.AuthAuditEvents.AnyAsync(audit => audit.UserId == row.Id && audit.Kind == "login_success", CT));
    }

    [Theory]
    [InlineData("email")]
    [InlineData("password")]
    [InlineData("name")]
    public async Task InvalidRegistrationIsRejected(string field)
    {
        await using var app = new SqlAuthApp(); using var client = app.Client();
        using var response = await client.PostAsJsonAsync("/api/auth/register", new { email = field == "email" ? "invalid" : app.Email(), password = field == "password" ? "short" : Password(), displayName = field == "name" ? "" : "Test user" }, CT);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task DuplicateEmailIsNormalizedAndRejected()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client);
        using var duplicate = await client.PostAsJsonAsync("/api/auth/register", new { email = " " + account.Email.ToUpperInvariant() + " ", password = Password(), displayName = "Other user" }, CT);
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        await using var db = app.Db(); Assert.Equal(1, await db.Users.CountAsync(user => user.NormalizedEmail == account.Email.ToUpperInvariant(), CT));
    }

    [Fact]
    public async Task ConcurrentDuplicateRegistrationCannotCreateTwoAccounts()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var email = app.Email(); var password = Password();
        var responses = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => client.PostAsJsonAsync("/api/auth/register", new { email, password, displayName = "Concurrent user" }, CT)));
        try { Assert.Equal(1, responses.Count(response => response.StatusCode == HttpStatusCode.Created)); Assert.Equal(1, responses.Count(response => response.StatusCode == HttpStatusCode.Conflict)); }
        finally { foreach (var response in responses) response.Dispose(); }
    }

    [Fact]
    public async Task UnknownAccountAndWrongPasswordHaveSameLoginFailure()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client); var wrong = Password();
        using var known = await client.PostAsJsonAsync("/api/auth/login", new { email = account.Email, password = wrong }, CT);
        using var unknown = await client.PostAsJsonAsync("/api/auth/login", new { email = app.Email(), password = wrong }, CT);
        Assert.Equal(HttpStatusCode.Unauthorized, known.StatusCode); Assert.Equal(known.StatusCode, unknown.StatusCode);
        var a = await known.Content.ReadFromJsonAsync<JsonElement>(CT); var b = await unknown.Content.ReadFromJsonAsync<JsonElement>(CT);
        Assert.Equal(a.GetProperty("title").GetString(), b.GetProperty("title").GetString());
    }

    [Fact]
    public async Task RepeatedPasswordFailuresTemporarilyLockAccount()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client);
        for (var i = 0; i < 5; i++) { using var failure = await client.PostAsJsonAsync("/api/auth/login", new { email = account.Email, password = Password() }, CT); Assert.Equal(HttpStatusCode.Unauthorized, failure.StatusCode); }
        using var locked = await client.PostAsJsonAsync("/api/auth/login", new { email = account.Email, password = account.Password }, CT); Assert.Equal(HttpStatusCode.Unauthorized, locked.StatusCode);
        app.Clock.Advance(TimeSpan.FromMinutes(6));
        using var unlocked = await client.PostAsJsonAsync("/api/auth/login", new { email = account.Email, password = account.Password }, CT); Assert.Equal(HttpStatusCode.OK, unlocked.StatusCode);
    }

    [Fact]
    public async Task MeRejectsMissingAndMalformedTokens()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client();
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(client)); Assert.Equal(HttpStatusCode.Unauthorized, await Me(client, "invalid"));
    }

    [Theory]
    [InlineData("expiry")]
    [InlineData("issuer")]
    [InlineData("audience")]
    [InlineData("signature")]
    [InlineData("algorithm")]
    public async Task JwtRejectsInvalidLifetimeIssuerAudienceSignatureAndAlgorithm(string invalid)
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client); await LoginAsync(client, account.Email, account.Password);
        await using var db = app.Db(); var user = await db.Users.SingleAsync(user => user.Id == account.User.Id, CT); var session = await db.RefreshTokenSessions.SingleAsync(token => token.UserId == user.Id, CT);
        var now = DateTimeOffset.UtcNow; var issued = invalid == "expiry" ? now.AddMinutes(-20) : now;
        var raw = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = invalid == "issuer" ? "https://wrong.test" : app.Options.Issuer, Audience = invalid == "audience" ? "wrong" : app.Options.Audience,
            Subject = new ClaimsIdentity([new Claim("sub", user.Id.ToString()), new Claim("sid", session.FamilyId.ToString()), new Claim("ver", user.SecurityStamp.ToString()), new Claim("jti", Guid.NewGuid().ToString()), new Claim("client_id", app.Options.Audience)]),
            IssuedAt = issued.UtcDateTime, NotBefore = issued.UtcDateTime, Expires = issued.AddMinutes(5).UtcDateTime, TokenType = "at+jwt",
            SigningCredentials = new(new SymmetricSecurityKey(invalid == "signature" ? RandomNumberGenerator.GetBytes(64) : app.Options.GetSigningKey()), invalid == "algorithm" ? SecurityAlgorithms.HmacSha384 : SecurityAlgorithms.HmacSha256),
        });
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(client, raw));
    }

    [Fact]
    public async Task RefreshRotatesAndStoresOnlyHash()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client); var first = await LoginAsync(client, account.Email, account.Password);
        using var response = await Refresh(client, first.RefreshToken); Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var second = await response.Content.ReadFromJsonAsync<TokenPair>(CT); Assert.NotNull(second);
        Assert.False(string.Equals(first.RefreshToken, second.RefreshToken, StringComparison.Ordinal));
        await using var db = app.Db(); var rows = await db.RefreshTokenSessions.Where(session => session.UserId == account.User.Id).ToArrayAsync(CT);
        Assert.Equal(2, rows.Length); Assert.Single(rows, row => row.ConsumedAt != null);
        Assert.Single(rows.Select(row => row.ExpiresAt).Distinct());
        Assert.True(rows.All(row => row.TokenHash.Length == 64 && row.TokenHash != first.RefreshToken && row.TokenHash != second.RefreshToken));
        Assert.Equal(HttpStatusCode.OK, await Me(client, second.AccessToken));
    }

    [Fact]
    public async Task ReplayingConsumedTokenRevokesOnlyItsFamilyAndAccessTokens()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client);
        var first = await LoginAsync(client, account.Email, account.Password); var otherDevice = await LoginAsync(client, account.Email, account.Password);
        using var rotated = await Refresh(client, first.RefreshToken); var next = await rotated.Content.ReadFromJsonAsync<TokenPair>(CT); Assert.NotNull(next);
        using var replay = await Refresh(client, first.RefreshToken); Assert.Equal(HttpStatusCode.Unauthorized, replay.StatusCode);
        using var rejected = await Refresh(client, next.RefreshToken); Assert.Equal(HttpStatusCode.Unauthorized, rejected.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(client, next.AccessToken)); Assert.Equal(HttpStatusCode.Unauthorized, await Me(client, first.AccessToken));
        Assert.Equal(HttpStatusCode.OK, await Me(client, otherDevice.AccessToken));
        await using var db = app.Db(); Assert.True(await db.AuthAuditEvents.AnyAsync(audit => audit.UserId == account.User.Id && audit.Kind == "refresh_replay_family_revoked", CT));
    }

    [Fact]
    public async Task ConcurrentRefreshCannotBothSucceedAndReuseRevokesWinner()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client); var first = await LoginAsync(client, account.Email, account.Password);
        var results = await Task.WhenAll(Refresh(client, first.RefreshToken), Refresh(client, first.RefreshToken));
        try
        {
            Assert.Equal(1, results.Count(result => result.StatusCode == HttpStatusCode.OK)); Assert.Equal(1, results.Count(result => result.StatusCode == HttpStatusCode.Unauthorized));
            var winner = await results.Single(result => result.StatusCode == HttpStatusCode.OK).Content.ReadFromJsonAsync<TokenPair>(CT); Assert.NotNull(winner);
            Assert.Equal(HttpStatusCode.Unauthorized, await Me(client, winner.AccessToken));
        }
        finally { foreach (var result in results) result.Dispose(); }
    }

    [Fact]
    public async Task LogoutIsIdempotentAndRevokesRefreshAndAccessImmediately()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client); var tokens = await LoginAsync(client, account.Email, account.Password);
        for (var i = 0; i < 2; i++) { using var logout = await client.PostAsJsonAsync("/api/auth/logout", new { refreshToken = tokens.RefreshToken }, CT); Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode); }
        using var refresh = await Refresh(client, tokens.RefreshToken); Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(client, tokens.AccessToken));
    }

    [Fact]
    public async Task RefreshExpiresAtAbsoluteFamilyDeadline()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client); var tokens = await LoginAsync(client, account.Email, account.Password);
        app.Clock.Advance(TimeSpan.FromDays(8)); using var response = await Refresh(client, tokens.RefreshToken); Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task ForgotResponseDoesNotExposeExistenceAndDevelopmentInboxIsProtectedOneRead()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client);
        using var known = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email = account.Email }, CT);
        using var unknown = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email = app.Email() }, CT);
        Assert.Equal(HttpStatusCode.Accepted, known.StatusCode); Assert.Equal(known.StatusCode, unknown.StatusCode);
        Assert.Equal(await known.Content.ReadAsStringAsync(CT), await unknown.Content.ReadAsStringAsync(CT));
        using var unprotected = await client.PostAsJsonAsync("/api/dev/auth/reset-token", new { email = account.Email }, CT); Assert.Equal(HttpStatusCode.NotFound, unprotected.StatusCode);
        var reset = await app.ResetDeliveryAsync(client, account.Email);
        using var second = new HttpRequestMessage(HttpMethod.Post, "/api/dev/auth/reset-token") { Content = JsonContent.Create(new { email = account.Email }) };
        second.Headers.Add("X-Evora-Dev-Key", app.Options.DevelopmentResetKey); using var again = await client.SendAsync(second, CT); Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
        await using var db = app.Db(); var stored = await db.PasswordResetTokens.SingleAsync(row => row.UserId == account.User.Id, CT);
        Assert.True(stored.TokenHash.Length == 64 && stored.TokenHash != reset.Token);
    }

    [Fact]
    public async Task ResetTokenIsSingleUseAndRevokesAllPriorSessionsAndDoesNotLeakSecretsToLogs()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client); var old = await LoginAsync(client, account.Email, account.Password);
        using var forgot = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email = account.Email }, CT); Assert.Equal(HttpStatusCode.Accepted, forgot.StatusCode);
        var reset = await app.ResetDeliveryAsync(client, account.Email); var password = Password();
        using var changed = await client.PostAsJsonAsync("/api/auth/reset-password", new { token = reset.Token, newPassword = password }, CT); Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
        using var reuse = await client.PostAsJsonAsync("/api/auth/reset-password", new { token = reset.Token, newPassword = Password() }, CT); Assert.Equal(HttpStatusCode.Unauthorized, reuse.StatusCode);
        using var oldLogin = await client.PostAsJsonAsync("/api/auth/login", new { email = account.Email, password = account.Password }, CT); Assert.Equal(HttpStatusCode.Unauthorized, oldLogin.StatusCode);
        await LoginAsync(client, account.Email, password);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(client, old.AccessToken));
        using var oldRefresh = await Refresh(client, old.RefreshToken); Assert.Equal(HttpStatusCode.Unauthorized, oldRefresh.StatusCode);
        var logs = string.Join('\n', app.Logs);
        foreach (var secret in new[] { account.Password, password, old.AccessToken, old.RefreshToken, reset.Token })
        {
            var leaked = logs.Contains(secret, StringComparison.Ordinal);
            Assert.False(leaked, "Sensitive input was logged; value withheld.");
        }
        await using var db = app.Db(); Assert.True(await db.PasswordResetTokens.Where(row => row.UserId == account.User.Id).AllAsync(row => row.ConsumedAt != null, CT));
    }

    [Fact]
    public async Task ResetTokenExpiresAndCannotChangePassword()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client);
        using var forgot = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email = account.Email }, CT); var reset = await app.ResetDeliveryAsync(client, account.Email);
        app.Clock.Advance(TimeSpan.FromMinutes(16));
        using var response = await client.PostAsJsonAsync("/api/auth/reset-password", new { token = reset.Token, newPassword = Password() }, CT); Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        await LoginAsync(client, account.Email, account.Password);
    }

    [Fact]
    public async Task ConcurrentResetConsumesTokenOnlyOnce()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client);
        using var forgot = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email = account.Email }, CT); var reset = await app.ResetDeliveryAsync(client, account.Email);
        var responses = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => client.PostAsJsonAsync("/api/auth/reset-password", new { token = reset.Token, newPassword = Password() }, CT)));
        try { Assert.Equal(1, responses.Count(response => response.StatusCode == HttpStatusCode.NoContent)); Assert.Equal(1, responses.Count(response => response.StatusCode == HttpStatusCode.Unauthorized)); }
        finally { foreach (var response in responses) response.Dispose(); }
    }

    [Fact]
    public async Task NewResetRequestInvalidatesPreviousReset()
    {
        await using var app = new SqlAuthApp(); using var client = app.Client(); var account = await app.RegisterAsync(client);
        using var first = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email = account.Email }, CT); var old = await app.ResetDeliveryAsync(client, account.Email);
        using var second = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email = account.Email }, CT); var next = await app.ResetDeliveryAsync(client, account.Email);
        using var rejected = await client.PostAsJsonAsync("/api/auth/reset-password", new { token = old.Token, newPassword = Password() }, CT); Assert.Equal(HttpStatusCode.Unauthorized, rejected.StatusCode);
        using var accepted = await client.PostAsJsonAsync("/api/auth/reset-password", new { token = next.Token, newPassword = Password() }, CT); Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task DevelopmentInboxIsNotAvailableRemotelyOrInProduction(bool production, bool remote)
    {
        await using var app = new SqlAuthApp(production: production, remote: remote); using var client = app.Client();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/dev/auth/reset-token") { Content = JsonContent.Create(new { email = app.Email() }) };
        request.Headers.Add("X-Evora-Dev-Key", app.Options.DevelopmentResetKey); using var response = await client.SendAsync(request, CT); Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task MissingProductionDeliveryReturnsSameUnavailableResultForEveryEmail()
    {
        await using var app = new SqlAuthApp(production: true); using var client = app.Client(); var account = await app.RegisterAsync(client);
        foreach (var email in new[] { account.Email, app.Email() })
        {
            using var response = await client.PostAsJsonAsync("/api/auth/forgot-password", new { email }, CT); Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        }
    }

    [Fact]
    public async Task ProductionAuthRejectsPlainHttpBeforeProcessingCredentials()
    {
        await using var app = new SqlAuthApp(production: true); using var client = app.Client(https: false);
        using var response = await client.PostAsJsonAsync("/api/auth/register", new { email = app.Email(), password = Password(), displayName = "HTTP user" }, CT);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("register", HttpStatusCode.BadRequest)]
    [InlineData("login", HttpStatusCode.Unauthorized)]
    [InlineData("forgot-password", HttpStatusCode.BadRequest)]
    public async Task RateLimiterRejectsExcessRequestsAndIgnoresSpoofedForwardedHeaders(string endpoint, HttpStatusCode initial)
    {
        await using var app = new SqlAuthApp(limit: 2); using var client = app.Client();
        for (var i = 0; i < 3; i++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/" + endpoint) { Content = JsonContent.Create(new { email = "invalid", password = "short", displayName = "Test" }) };
            request.Headers.Add("X-Forwarded-For", $"198.51.100.{i + 1}");
            using var response = await client.SendAsync(request, CT); Assert.Equal(i < 2 ? initial : HttpStatusCode.TooManyRequests, response.StatusCode);
            if (i == 2) Assert.NotNull(response.Headers.RetryAfter);
        }
    }
}
