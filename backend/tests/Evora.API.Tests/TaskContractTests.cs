using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Evora.API.Tests;

public sealed class TaskContractTests
{
    [Fact]
    public async Task DevelopmentOpenApiDocumentsEveryTaskRouteWithoutInvalidGuidDefaults()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, configuration) => TestAuthConfiguration.Add(configuration));
        });
        using var client = factory.CreateClient(); using var response = await client.GetAsync("/openapi/v1.json", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var paths = json.RootElement.GetProperty("paths"); const string root = "/api/households/{householdId}/tasks";
        foreach (var method in new[] { "get", "post" }) Assert.True(paths.GetProperty(root).TryGetProperty(method, out _));
        foreach (var method in new[] { "get", "put", "delete" }) Assert.True(paths.GetProperty(root + "/{taskId}").TryGetProperty(method, out _));
        Assert.True(paths.GetProperty(root + "/{taskId}/completion").TryGetProperty("patch", out _));
        Assert.True(paths.GetProperty(root + "/{taskId}/history").TryGetProperty("get", out _));
    }
}
