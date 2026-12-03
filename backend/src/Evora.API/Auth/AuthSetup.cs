using System.Security.Claims;
using System.Threading.RateLimiting;
using Evora.Application.Auth;
using Evora.Infrastructure.Auth;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;

namespace Evora.API.Auth;

public static class AuthSetup
{
    public static IServiceCollection AddEvoraAuthentication(this IServiceCollection services)
    {
        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme).Configure<AuthOptions>((jwt, options) =>
        {
            jwt.MapInboundClaims = false; jwt.IncludeErrorDetails = false;
            jwt.TokenValidationParameters = new()
            {
                ValidateIssuer = true, ValidIssuer = options.Issuer,
                ValidateAudience = true, ValidAudience = options.Audience,
                ValidateIssuerSigningKey = true, IssuerSigningKey = new SymmetricSecurityKey(options.GetSigningKey()),
                ValidateLifetime = true, RequireExpirationTime = true, RequireSignedTokens = true,
                ClockSkew = TimeSpan.Zero, ValidAlgorithms = [SecurityAlgorithms.HmacSha256], ValidTypes = ["at+jwt"],
                NameClaimType = "sub",
            };
            jwt.Events = new JwtBearerEvents
            {
                OnTokenValidated = async context =>
                {
                    var principal = context.Principal;
                    if (!Guid.TryParse(principal?.FindFirstValue("sub"), out var userId) || !Guid.TryParse(principal?.FindFirstValue("sid"), out var family) ||
                        !Guid.TryParse(principal?.FindFirstValue("ver"), out var stamp) || string.IsNullOrEmpty(principal?.FindFirstValue("jti")) ||
                        principal?.FindFirstValue("client_id") != options.Audience ||
                        !await context.HttpContext.RequestServices.GetRequiredService<AuthService>().ValidateAccessAsync(userId, family, stamp, context.HttpContext.RequestAborted))
                        context.Fail("Session is not active.");
                },
            };
        });
        services.AddAuthorization();
        services.AddRateLimiter(_ => { });
        services.AddOptions<RateLimiterOptions>().Configure<AuthOptions>((limiter, options) =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            AddPolicy(limiter, "auth-register", options.RegisterLimit, options.RateWindowSeconds);
            AddPolicy(limiter, "auth-login", options.LoginLimit, options.RateWindowSeconds);
            AddPolicy(limiter, "auth-forgot", options.ForgotLimit, options.RateWindowSeconds);
            AddPolicy(limiter, "auth-refresh", 30, 60); AddPolicy(limiter, "auth-reset", 5, 60);
            AddPolicy(limiter, "auth-dev", 10, 60);
            limiter.OnRejected = async (context, ct) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retry))
                    context.HttpContext.Response.Headers.RetryAfter = Math.Ceiling(retry.TotalSeconds).ToString(System.Globalization.CultureInfo.InvariantCulture);
                context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("AuthAudit")
                    .LogWarning("Auth rate limited request {RequestId}", context.HttpContext.TraceIdentifier);
                await Results.Problem(statusCode: 429, title: "Too many requests.").ExecuteAsync(context.HttpContext);
            };
        });
        return services;
    }
    private static void AddPolicy(RateLimiterOptions options, string name, int limit, int seconds) =>
        options.AddPolicy(name, context => RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
            { PermitLimit = limit, Window = TimeSpan.FromSeconds(seconds), QueueLimit = 0, AutoReplenishment = true }));
}
