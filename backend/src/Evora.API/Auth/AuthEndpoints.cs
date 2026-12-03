using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Diagnostics;
using Evora.Application.Auth;
using Evora.Infrastructure.Auth;

namespace Evora.API.Auth;

public static class AuthEndpoints
{
    private sealed record RegisterRequest(string? Email, string? Password, string? DisplayName);
    private sealed record LoginRequest(string? Email, string? Password);
    private sealed record RefreshRequest(string? RefreshToken);
    private sealed record EmailRequest(string? Email);
    private sealed record ResetRequest(string? Token, string? NewPassword);
    private static Guid RequestId(HttpContext context) => Guid.ParseExact(context.TraceIdentifier, "N");

    public static void MapEvoraAuth(this WebApplication app, AuthOptions options)
    {
        var group = app.MapGroup("/api/auth").WithTags("Authentication");
        group.MapPost("/register", async (RegisterRequest request, AuthService service, HttpContext context, CancellationToken ct) =>
        {
            var result = await service.RegisterAsync(request.Email, request.Password, request.DisplayName, RequestId(context), ct);
            return result.Error == AuthError.None ? Results.Json(result.Value, statusCode: 201) : Failure(result.Error);
        }).RequireRateLimiting("auth-register");
        group.MapPost("/login", async (LoginRequest request, AuthService service, HttpContext context, CancellationToken ct) =>
        {
            var result = await service.LoginAsync(request.Email, request.Password, RequestId(context), ct);
            return result.Error == AuthError.None ? Results.Ok(result.Value) : Failure(result.Error);
        }).RequireRateLimiting("auth-login");
        group.MapPost("/refresh", async (RefreshRequest request, AuthService service, HttpContext context, CancellationToken ct) =>
        {
            var result = await service.RefreshAsync(request.RefreshToken, RequestId(context), ct);
            return result.Error == AuthError.None ? Results.Ok(result.Value) : Failure(result.Error);
        }).RequireRateLimiting("auth-refresh");
        group.MapPost("/logout", async (RefreshRequest request, AuthService service, HttpContext context, CancellationToken ct) =>
        {
            await service.LogoutAsync(request.RefreshToken, RequestId(context), ct);
            return Results.NoContent();
        }).RequireRateLimiting("auth-refresh");
        group.MapGet("/me", async (ClaimsPrincipal principal, AuthService service, CancellationToken ct) =>
        {
            var profile = await service.GetProfileAsync(Guid.Parse(principal.FindFirstValue("sub")!), ct);
            return profile is null ? Results.Unauthorized() : Results.Ok(profile);
        }).RequireAuthorization();
        group.MapPost("/forgot-password", async (EmailRequest request, AuthService service, HttpContext context, CancellationToken ct) =>
        {
            var started = Stopwatch.GetTimestamp();
            var error = await service.ForgotPasswordAsync(request.Email, RequestId(context), ct);
            var remaining = TimeSpan.FromMilliseconds(350 + RandomNumberGenerator.GetInt32(100)) - Stopwatch.GetElapsedTime(started);
            if (remaining > TimeSpan.Zero) await Task.Delay(remaining, ct);
            return error == AuthError.None ? Results.Json(new { message = "If the account exists, password reset instructions will be provided." }, statusCode: 202) : Failure(error);
        }).RequireRateLimiting("auth-forgot");
        group.MapPost("/reset-password", async (ResetRequest request, AuthService service, HttpContext context, CancellationToken ct) =>
        {
            var error = await service.ResetPasswordAsync(request.Token, request.NewPassword, RequestId(context), ct);
            return error == AuthError.None ? Results.NoContent() : Failure(error);
        }).RequireRateLimiting("auth-reset");

        // No production route, no emailed URL, no query-string tokens. Local secret is separate from JWT key.
        if (app.Environment.IsDevelopment() && options.DevelopmentResetKey.Length >= 32)
        {
            app.MapPost("/api/dev/auth/reset-token", (EmailRequest request, HttpContext context, DevelopmentResetInbox inbox) =>
            {
                var remote = context.Connection.RemoteIpAddress;
                var supplied = context.Request.Headers["X-Evora-Dev-Key"].ToString();
                if (remote is null || !IPAddress.IsLoopback(remote) ||
                    !CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(supplied)), SHA256.HashData(Encoding.UTF8.GetBytes(options.DevelopmentResetKey))))
                    return Results.NotFound();
                if (!AuthValidation.Email(request.Email)) return Results.BadRequest();
                var reset = inbox.Take(request.Email!);
                return reset is null ? Results.NotFound() : Results.Ok(reset);
            }).RequireRateLimiting("auth-dev").ExcludeFromDescription();
        }
    }
    private static IResult Failure(AuthError error) => error switch
    {
        AuthError.DuplicateEmail => Results.Problem(statusCode: 409, title: "Registration could not be completed: email already registered."),
        AuthError.InvalidCredentials or AuthError.InvalidToken => Results.Problem(statusCode: 401, title: "Invalid credentials or token."),
        AuthError.DeliveryUnavailable => Results.Problem(statusCode: 503, title: "Password recovery is unavailable. Delivery is not configured."),
        _ => Results.Problem(statusCode: 400, title: "Invalid request. Check field formats, password policy and reset token."),
    };
}
