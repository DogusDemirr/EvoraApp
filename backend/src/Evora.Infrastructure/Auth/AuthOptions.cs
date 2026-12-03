using Evora.Application.Auth;
using Microsoft.Extensions.Configuration;

namespace Evora.Infrastructure.Auth;

public sealed class AuthOptions
{
    public string Issuer { get; set; } = "";
    public string Audience { get; set; } = "";
    public string SigningKey { get; set; } = "";
    public string DevelopmentResetKey { get; set; } = "";
    public int AccessTokenMinutes { get; set; } = 5;
    public int RefreshTokenDays { get; set; } = 7;
    public int ResetTokenMinutes { get; set; } = 15;
    public int PasswordIterations { get; set; } = 210_000;
    public int RegisterLimit { get; set; } = 5;
    public int LoginLimit { get; set; } = 5;
    public int ForgotLimit { get; set; } = 3;
    public int RateWindowSeconds { get; set; } = 60;
    public byte[] GetSigningKey() => Convert.FromBase64String(SigningKey);
    public AuthPolicy Policy => new(TimeSpan.FromMinutes(AccessTokenMinutes), TimeSpan.FromDays(RefreshTokenDays), TimeSpan.FromMinutes(ResetTokenMinutes));

    public static AuthOptions Load(IConfiguration configuration)
    {
        var options = configuration.GetSection("Auth").Get<AuthOptions>() ?? new();
        try
        {
            if (string.IsNullOrWhiteSpace(options.Issuer) || string.IsNullOrWhiteSpace(options.Audience) || options.GetSigningKey().Length < 32 ||
                (!string.IsNullOrEmpty(options.DevelopmentResetKey) && (Convert.FromBase64String(options.DevelopmentResetKey).Length < 32 || options.DevelopmentResetKey == options.SigningKey)) ||
                options.AccessTokenMinutes is < 1 or > 15 || options.RefreshTokenDays is < 1 or > 30 || options.ResetTokenMinutes is < 1 or > 30 ||
                options.PasswordIterations is < 100_000 or > 1_000_000 || options.RegisterLimit is < 1 or > 100 || options.LoginLimit is < 1 or > 100 || options.ForgotLimit is < 1 or > 100 || options.RateWindowSeconds is < 1 or > 3600)
                throw new InvalidOperationException();
        }
        catch (Exception error) when (error is FormatException or InvalidOperationException)
        { throw new InvalidOperationException("Auth configuration is missing or invalid. Set issuer, audience and a base64 signing key of at least 32 random bytes; check policy limits. Values are not printed."); }
        return options;
    }
}
