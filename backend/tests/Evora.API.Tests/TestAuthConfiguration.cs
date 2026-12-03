using System.Security.Cryptography;
using Microsoft.Extensions.Configuration;

namespace Evora.API.Tests;

internal static class TestAuthConfiguration
{
    public static void Add(IConfigurationBuilder configuration) => configuration.AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Auth:Issuer"] = "https://evora.test", ["Auth:Audience"] = "evora-test-client",
        ["Auth:SigningKey"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64)),
        ["Auth:DevelopmentResetKey"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)),
    });
}
