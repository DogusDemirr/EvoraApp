using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Evora.API.Tests;

public sealed class FinanceScheduleContractTests
{
    [Fact]
    public async Task BothScopesExposeOnlyApprovedScheduleAndPaymentContracts()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        { b.UseEnvironment("Development"); b.ConfigureAppConfiguration((_, c) => TestAuthConfiguration.Add(c)); });
        using var client = factory.CreateClient(); using var response = await client.GetAsync("/openapi/v1.json", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var paths = json.RootElement.GetProperty("paths");
        foreach (var root in new[] { "/api/me/finance", "/api/households/{householdId}/finance" })
        {
            foreach (var resource in new[] { "recurring-expenses", "payment-reminders" })
            {
                Assert.True(paths.GetProperty(root + "/" + resource).TryGetProperty("get", out _));
                Assert.True(paths.GetProperty(root + "/" + resource + "/{id}").TryGetProperty("get", out _));
                Assert.True(paths.GetProperty(root + "/" + resource + "/{id}/history").TryGetProperty("get", out _));
            }
            foreach (var suffix in new[] { "/state", "/generate" }) Assert.True(paths.GetProperty(root + "/recurring-expenses/{id}" + suffix).TryGetProperty("post", out _));
            Assert.True(paths.GetProperty(root + "/recurring-expenses/{id}/preview").TryGetProperty("get", out _));
            Assert.True(paths.GetProperty(root + "/payment-reminders/{id}/pay").TryGetProperty("post", out _));
        }
        var schemas = json.RootElement.GetProperty("components").GetProperty("schemas");
        foreach (var name in new[] { "ScheduleView", "ReminderView" })
            Assert.Equal("string", schemas.GetProperty(name).GetProperty("properties").GetProperty("amount").GetProperty("type").GetString());
        Assert.DoesNotContain(paths.EnumerateObject(), p => p.Name.Contains("recurring-incomes"));
    }
}
