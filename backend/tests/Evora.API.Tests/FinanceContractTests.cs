using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Evora.API.Tests;

public sealed class FinanceContractTests
{
    [Fact]
    public async Task OpenApiHasBothScopesAndNoLaterPhaseRoutes()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        { builder.UseEnvironment("Development"); builder.ConfigureAppConfiguration((_, c) => TestAuthConfiguration.Add(c)); });
        using var client = factory.CreateClient(); using var response = await client.GetAsync("/openapi/v1.json", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var paths = json.RootElement.GetProperty("paths");
        foreach (var root in new[] { "/api/me/finance", "/api/households/{householdId}/finance" })
        {
            foreach (var verb in new[] { "get", "post", "put" }) Assert.True(paths.GetProperty(root + "/space").TryGetProperty(verb, out _));
            foreach (var resource in new[] { "expenses", "incomes", "categories", "budgets" })
            {
                foreach (var verb in new[] { "get", "post" }) Assert.True(paths.GetProperty(root + "/" + resource).TryGetProperty(verb, out _));
                foreach (var verb in new[] { "get", "put", "delete" }) Assert.True(paths.GetProperty(root + "/" + resource + "/{id}").TryGetProperty(verb, out _));
                Assert.True(paths.GetProperty(root + "/" + resource + "/{id}/history").TryGetProperty("get", out _));
            }
        }
        Assert.DoesNotContain(paths.EnumerateObject(), p => p.Name.Contains("recurring-incomes"));
        var schemas = json.RootElement.GetProperty("components").GetProperty("schemas");
        foreach (var name in new[] { "ExpenseView", "IncomeView", "BudgetView" })
            Assert.Equal("string", schemas.GetProperty(name).GetProperty("properties").GetProperty("amount").GetProperty("type").GetString());
        Assert.Equal("date", schemas.GetProperty("ExpenseView").GetProperty("properties").GetProperty("occurredOn").GetProperty("format").GetString());
    }
}
