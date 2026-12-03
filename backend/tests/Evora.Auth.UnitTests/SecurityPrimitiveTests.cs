using System.Buffers.Binary;
using System.Security.Cryptography;
using Evora.Application.Auth;
using Evora.Domain.Auth;
using Evora.Infrastructure.Auth;
using Evora.Infrastructure.Persistence;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace Evora.Auth.UnitTests;

public sealed class SecurityPrimitiveTests
{
    private static AuthOptions Options() => new() { Issuer = "https://unit.evora.test", Audience = "evora-unit", SigningKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64)) };
    private static string Password() => "Unit!" + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
    [Fact]
    public void PasswordHasherUsesSaltedIdentityV3Pbkdf2AndVerifiesPasswords()
    {
        var passwords = new IdentityPasswordService(Options()); var user = new User(); var raw = Password();
        user.PasswordHash = passwords.Hash(user, raw); var another = passwords.Hash(user, raw);
        Assert.False(string.Equals(raw, user.PasswordHash, StringComparison.Ordinal));
        Assert.False(string.Equals(another, user.PasswordHash, StringComparison.Ordinal));
        var bytes = Convert.FromBase64String(user.PasswordHash);
        Assert.Equal(1, bytes[0]); Assert.True(BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(5, 4)) >= 210_000);
        Assert.True(passwords.Verify(user, raw, out var rehash)); Assert.False(rehash);
        Assert.False(passwords.Verify(user, Password(), out _));
    }
    [Fact]
    public void OlderHashIsAcceptedAndRequestsRehash()
    {
        var weaker = Options(); weaker.PasswordIterations = 100_000;
        var user = new User(); var raw = Password(); user.PasswordHash = new IdentityPasswordService(weaker).Hash(user, raw);
        Assert.True(new IdentityPasswordService(Options()).Verify(user, raw, out var rehash)); Assert.True(rehash);
    }
    [Fact]
    public void OpaqueTokensAreHighEntropyAndOnlyTheirHashIsPersistenceSized()
    {
        var service = new JwtTokenService(Options()); var raw = service.CreateOpaqueToken();
        Assert.True(AuthValidation.Token(raw)); Assert.Equal(64, service.HashOpaqueToken(raw).Length);
        Assert.False(string.Equals(raw, service.CreateOpaqueToken(), StringComparison.Ordinal));
    }
    [Fact]
    public async Task JwtLifetimeIsEnforcedWithoutClockSkew()
    {
        var options = Options(); var service = new JwtTokenService(options);
        var expired = service.CreateAccessToken(new User(), Guid.NewGuid(), DateTimeOffset.UtcNow.AddMinutes(-20));
        var result = await new JsonWebTokenHandler().ValidateTokenAsync(expired, new TokenValidationParameters
        {
            ValidIssuer = options.Issuer, ValidAudience = options.Audience, IssuerSigningKey = new SymmetricSecurityKey(options.GetSigningKey()),
            ValidateIssuer = true, ValidateAudience = true, ValidateIssuerSigningKey = true, ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero, RequireExpirationTime = true, ValidAlgorithms = [SecurityAlgorithms.HmacSha256], ValidTypes = ["at+jwt"],
        });
        Assert.False(result.IsValid); Assert.IsType<SecurityTokenExpiredException>(result.Exception);
    }
    [Theory]
    [InlineData("master", "127.0.0.1,14333")]
    [InlineData("PayAhead", "127.0.0.1,14333")]
    [InlineData("Evora", "example.test,1433")]
    public void MigrationGuardRejectsUnrelatedDatabaseOrServer(string database, string server) =>
        Assert.Throws<InvalidOperationException>(() => AuthDatabaseTarget.Validate($"Server={server};Database={database};Integrated Security=True"));
    [Theory]
    [InlineData("", false)]
    [InlineData("short", false)]
    [InlineData("aaaaaaaaaaaa", false)]
    [InlineData("a long sample passphrase", true)]
    public void PasswordPolicyRejectsShortOrLowDiversityInput(string password, bool valid) => Assert.Equal(valid, AuthValidation.Password(password));
    [Fact]
    public void DevelopmentInboxIsOneReadAndDoesNotReturnExpiredDelivery()
    {
        var inbox = new DevelopmentResetInbox(TimeProvider.System);
        inbox.Deliver("USER@EXAMPLE.TEST", new("opaque-value-for-unit-only", DateTimeOffset.UtcNow.AddMinutes(1)));
        Assert.NotNull(inbox.Take(" user@example.test ")); Assert.Null(inbox.Take("user@example.test"));
        inbox.Deliver("USER@EXAMPLE.TEST", new("expired-unit-value", DateTimeOffset.UtcNow.AddMinutes(-1)));
        Assert.Null(inbox.Take("user@example.test"));
    }
    [Theory]
    [InlineData("missing")]
    [InlineData("short")]
    [InlineData("same-development-key")]
    [InlineData("lifetime")]
    public void UnsafeAuthConfigurationFailsWithoutPrintingSecrets(string invalid)
    {
        var key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var values = new Dictionary<string, string?>
        {
            ["Auth:Issuer"] = "https://unit.evora.test", ["Auth:Audience"] = "evora-unit",
            ["Auth:SigningKey"] = invalid == "missing" ? "" : invalid == "short" ? Convert.ToBase64String(RandomNumberGenerator.GetBytes(8)) : key,
            ["Auth:DevelopmentResetKey"] = invalid == "same-development-key" ? key : "",
            ["Auth:AccessTokenMinutes"] = invalid == "lifetime" ? "120" : "5",
        };
        var error = Assert.Throws<InvalidOperationException>(() => AuthOptions.Load(new ConfigurationBuilder().AddInMemoryCollection(values).Build()));
        Assert.False(error.Message.Contains(key, StringComparison.Ordinal));
    }
}
