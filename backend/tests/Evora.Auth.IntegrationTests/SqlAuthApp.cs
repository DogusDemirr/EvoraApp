using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Evora.Application.Auth;
using Evora.Infrastructure.Auth;
using Evora.Infrastructure.Persistence;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Evora.Auth.IntegrationTests;

internal sealed class TestClock : TimeProvider
{
    private long offset;
    public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow.AddTicks(Interlocked.Read(ref offset));
    public void Advance(TimeSpan amount) => Interlocked.Add(ref offset, amount.Ticks);
}

internal sealed class SqlAuthApp : WebApplicationFactory<Program>
{
    private readonly string connection;
    private readonly bool production;
    private readonly IPAddress address;
    private readonly int limit;
    private readonly int householdLimit;
    private readonly Action<IServiceCollection>? configure;
    private readonly ConcurrentBag<Guid> requests = [];
    private readonly ConcurrentBag<string> ownedEmails = [];
    public TestClock Clock { get; } = new();
    public string AvatarRoot { get; } = Path.Combine(Path.GetTempPath(), "EVORA-avatar-tests", Guid.NewGuid().ToString("N"));
    public ConcurrentQueue<string> Logs { get; } = new();
    public AuthOptions Options { get; } = new()
    {
        Issuer = "https://integration.evora.test", Audience = "evora-integration",
        SigningKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64)),
        DevelopmentResetKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)),
    };
    public static CancellationToken CT => TestContext.Current.CancellationToken;
    public SqlAuthApp(bool production = false, int limit = 100, bool remote = false, int householdLimit = 100, Action<IServiceCollection>? configure = null)
    {
        connection = AuthDatabaseTarget.Validate(Environment.GetEnvironmentVariable("EVORA_AUTH_TEST_CONNECTION")).ConnectionString;
        this.production = production; this.limit = limit; this.householdLimit = householdLimit; address = remote ? IPAddress.Parse("198.51.100.10") : IPAddress.Loopback;
        this.configure = configure;
    }
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(production ? "Production" : "Development");
        builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Evora"] = connection,
            ["Avatars:StorageRoot"] = AvatarRoot,
            ["Auth:Issuer"] = Options.Issuer, ["Auth:Audience"] = Options.Audience, ["Auth:SigningKey"] = Options.SigningKey,
            ["Auth:DevelopmentResetKey"] = Options.DevelopmentResetKey,
            ["Auth:RegisterLimit"] = limit.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["Auth:LoginLimit"] = limit.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["Auth:ForgotLimit"] = limit.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["Households:CreatePermitLimit"] = householdLimit.ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["Households:AcceptPermitLimit"] = householdLimit.ToString(System.Globalization.CultureInfo.InvariantCulture),
        }));
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<TimeProvider>(); services.AddSingleton<TimeProvider>(Clock);
            services.AddSingleton<IStartupFilter>(new ClientAddressFilter(address));
            services.AddSingleton<ILoggerProvider>(new CaptureProvider(Logs));
            configure?.Invoke(services);
        });
    }
    public EvoraDbContext Db() => new(new DbContextOptionsBuilder<EvoraDbContext>().UseSqlServer(connection).Options);
    public HttpClient Client(bool https = true) => CreateDefaultClient(new Uri(https ? "https://localhost" : "http://localhost"), new TrackRequests(requests));
    public static string Password() => "AuthTest!" + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
    public string Email()
    {
        var email = $"auth-{Guid.NewGuid():N}@integration.evora.test"; ownedEmails.Add(email.ToUpperInvariant()); return email;
    }
    public async Task<(string Email, string Password, UserProfile User)> RegisterAsync(HttpClient client)
    {
        var email = Email(); var password = Password();
        using var response = await client.PostAsJsonAsync("/api/auth/register", new { email, password, displayName = "Integration user" }, CT);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var user = await response.Content.ReadFromJsonAsync<UserProfile>(CT); Assert.NotNull(user);
        return (email, password, user);
    }
    public static async Task<TokenPair> LoginAsync(HttpClient client, string email, string password)
    {
        using var response = await client.PostAsJsonAsync("/api/auth/login", new { email, password }, CT);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var tokens = await response.Content.ReadFromJsonAsync<TokenPair>(CT); Assert.NotNull(tokens); return tokens;
    }
    public async Task<ResetDelivery> ResetDeliveryAsync(HttpClient client, string email)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/dev/auth/reset-token") { Content = JsonContent.Create(new { email }) };
        request.Headers.Add("X-Evora-Dev-Key", Options.DevelopmentResetKey);
        using var response = await client.SendAsync(request, CT); Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var reset = await response.Content.ReadFromJsonAsync<ResetDelivery>(CT); Assert.NotNull(reset); return reset;
    }
    public async Task ProveSqlAsync()
    {
        await using var db = Db();
        Assert.Equal("Microsoft.EntityFrameworkCore.SqlServer", db.Database.ProviderName);
        await using var sql = new SqlConnection(connection); await sql.OpenAsync(CT);
        await using var command = sql.CreateCommand(); command.CommandText = "SELECT 1";
        Assert.Equal(1, Convert.ToInt32(await command.ExecuteScalarAsync(CT)));
        Assert.Empty(await db.Database.GetPendingMigrationsAsync(CT));
    }
    public override async ValueTask DisposeAsync()
    {
        // Delete only exact identities/request IDs generated by this test instance. Never drop a database.
        await using (var db = Db())
        {
            var emails = ownedEmails.ToArray(); var ids = await db.Users.Where(user => emails.Contains(user.NormalizedEmail)).Select(user => user.Id).ToArrayAsync(CancellationToken.None);
            var requestIds = requests.ToArray();
            var houses = await db.Households.Where(h => ids.Contains(h.CreatedByUserId)).Select(h => h.Id).ToArrayAsync(CancellationToken.None);
            var spaces = await db.FinanceSpaces.Where(s => s.UserId != null && ids.Contains(s.UserId.Value) || s.HouseholdId != null && houses.Contains(s.HouseholdId.Value)).Select(s => s.Id).ToArrayAsync(CancellationToken.None);
            await db.FinanceChanges.Where(x => spaces.Contains(x.SpaceId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.PaymentReminders.Where(x => spaces.Contains(x.SpaceId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.RecurringExpenses.Where(x => spaces.Contains(x.SpaceId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.Expenses.Where(x => spaces.Contains(x.SpaceId) && x.RefundOfExpenseId != null).ExecuteDeleteAsync(CancellationToken.None);
            await db.Expenses.Where(x => spaces.Contains(x.SpaceId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.Incomes.Where(x => spaces.Contains(x.SpaceId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.Budgets.Where(x => spaces.Contains(x.SpaceId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.ExpenseCategories.Where(x => spaces.Contains(x.SpaceId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.FinanceSpaces.Where(x => spaces.Contains(x.Id)).ExecuteDeleteAsync(CancellationToken.None);
            await db.Households.Where(h => houses.Contains(h.Id)).ExecuteDeleteAsync(CancellationToken.None);
            await db.AuthAuditEvents.Where(audit => requestIds.Contains(audit.RequestId) || (audit.UserId != null && ids.Contains(audit.UserId.Value))).ExecuteDeleteAsync(CancellationToken.None);
            await db.PasswordResetTokens.Where(reset => ids.Contains(reset.UserId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.RefreshTokenSessions.Where(session => ids.Contains(session.UserId)).ExecuteDeleteAsync(CancellationToken.None);
            await db.Users.Where(user => ids.Contains(user.Id)).ExecuteDeleteAsync(CancellationToken.None);
        }
        await base.DisposeAsync();
        var testRoot = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "EVORA-avatar-tests")) + Path.DirectorySeparatorChar;
        if (!Path.GetFullPath(AvatarRoot).StartsWith(testRoot, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Test avatar cleanup boundary mismatch.");
        if (Directory.Exists(AvatarRoot)) Directory.Delete(AvatarRoot, recursive: true);
    }
    private sealed class TrackRequests(ConcurrentBag<Guid> requests) : DelegatingHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var response = await base.SendAsync(request, cancellationToken);
            if (response.Headers.TryGetValues("X-Request-ID", out var values) && Guid.TryParse(values.First(), out var id)) requests.Add(id);
            return response;
        }
    }
    private sealed class ClientAddressFilter(IPAddress address) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => builder =>
        {
            builder.Use(async (context, nextMiddleware) => { context.Connection.RemoteIpAddress = address; await nextMiddleware(); }); next(builder);
        };
    }
    private sealed class CaptureProvider(ConcurrentQueue<string> logs) : ILoggerProvider
    {
        public ILogger CreateLogger(string categoryName) => new CaptureLogger(logs);
        public void Dispose() { }
    }
    private sealed class CaptureLogger(ConcurrentQueue<string> logs) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error, Func<TState, Exception?, string> formatter) => logs.Enqueue(formatter(state, error));
    }
}
