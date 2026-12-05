using Evora.API.Health;
using Evora.Infrastructure;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Evora.API.Auth;
using Evora.Infrastructure.Auth;
using Evora.API.Households;
using Evora.API.Shopping;
using Evora.API.Tasks;
using Evora.API.Finance;
using Evora.API.Avatars;
using Evora.Infrastructure.Avatars;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 16 * 1024);
builder.Logging.ClearProviders();
builder.Logging.AddSimpleConsole();
builder.Services.AddProblemDetails();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddAuthServices();
builder.Services.AddEvoraAuthentication();
builder.Services.AddHouseholdPolicies();
builder.Services.AddFinanceApi();
builder.Services.AddAvatarServices(builder.Environment);
builder.Services.AddAvatarLimits();
builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("sqlserver", tags: ["ready"]);
builder.Services.AddOpenApi();

var app = builder.Build();
var authOptions = app.Services.GetRequiredService<AuthOptions>();
app.UseExceptionHandler();
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/users/me/avatar") || context.Request.Path.StartsWithSegments("/api/auth") || context.Request.Path.StartsWithSegments("/api/dev/auth") || context.Request.Path.StartsWithSegments("/api/households") || context.Request.Path.StartsWithSegments("/api/me/finance"))
    {
        context.TraceIdentifier = Guid.NewGuid().ToString("N");
        context.Response.Headers["X-Request-ID"] = context.TraceIdentifier;
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers.Pragma = "no-cache";
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (!app.Environment.IsDevelopment() && !context.Request.IsHttps)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }
    }
    await next();
});
app.UseRouting();
app.UseShoppingRequestErrors();
app.UseTaskRequestErrors();
app.UseFinanceRequestErrors();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(options => options.SwaggerEndpoint("/openapi/v1.json", "EVORA API v1"));
}

app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });
app.MapGet("/health", () => Results.Ok(new { status = "healthy", service = "EVORA" }))
    .WithName("GetHealth");
app.MapEvoraAuth(authOptions);
app.MapHouseholds();
app.MapShopping();
app.MapTasks();
app.MapFinance();
app.MapAvatars();

app.Run();

public partial class Program;
