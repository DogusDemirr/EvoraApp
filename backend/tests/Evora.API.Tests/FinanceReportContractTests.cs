using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Evora.API.Tests;
public sealed class FinanceReportContractTests
{
    [Fact]
    public async Task ReportRoutesAreReadOnlyInBothScopesAndAmountsAreStrings()
    {
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(b => { b.UseEnvironment("Development"); b.ConfigureAppConfiguration((_, c) => TestAuthConfiguration.Add(c)); });
        using var c = app.CreateClient(); using var r = await c.GetAsync("/openapi/v1.json", TestContext.Current.CancellationToken); Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var json = JsonDocument.Parse(await r.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)); var paths = json.RootElement.GetProperty("paths");
        foreach (var root in new[] { "/api/me/finance", "/api/households/{householdId}/finance" })
            foreach (var name in new[] { "overview", "summary", "categories", "monthly-trend", "budget-comparison", "upcoming-payments" })
            {
                var path = paths.GetProperty(root + "/reports/" + name); Assert.True(path.TryGetProperty("get", out _));
                Assert.False(path.TryGetProperty("post", out _)); Assert.False(path.TryGetProperty("put", out _)); Assert.False(path.TryGetProperty("delete", out _));
            }
        var totals = json.RootElement.GetProperty("components").GetProperty("schemas").GetProperty("ReportTotals").GetProperty("properties");
        foreach (var name in new[] { "grossExpenses", "refunds", "netExpenses", "income", "recordedDifference" }) Assert.Equal("string", totals.GetProperty(name).GetProperty("type").GetString());
        Assert.DoesNotContain(paths.EnumerateObject(), p => p.Name.Contains("vehicle-costs"));
    }
}
