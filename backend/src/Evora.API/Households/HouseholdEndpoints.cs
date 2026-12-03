using System.Security.Claims;
using System.Threading.RateLimiting;
using Evora.Application.Households;
using Microsoft.AspNetCore.RateLimiting;

namespace Evora.API.Households;

public static class HouseholdEndpoints
{
    public static IServiceCollection AddHouseholdPolicies(this IServiceCollection services)
    {
        services.AddOptions<RateLimiterOptions>().Configure<IConfiguration>((options, effectiveConfiguration) =>
        {
            var create = effectiveConfiguration.GetValue("Households:CreatePermitLimit", 10);
            var accept = effectiveConfiguration.GetValue("Households:AcceptPermitLimit", 20);
            if (create is < 1 or > 100 || accept is < 1 or > 100) throw new InvalidOperationException("Household rate limits must be between 1 and 100.");
            AddPolicy(options, "household-create", create); AddPolicy(options, "household-accept", accept);
        });
        return services;
    }
    private static void AddPolicy(RateLimiterOptions options, string name, int limit) => options.AddPolicy(name, context =>
        context.User.Identity?.IsAuthenticated == true
            ? RateLimitPartition.GetFixedWindowLimiter(context.User.FindFirstValue("sub")!, _ => new FixedWindowRateLimiterOptions
                { PermitLimit = limit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true })
            : RateLimitPartition.GetNoLimiter("anonymous"));
    private static Guid UserId(HttpContext context) => Guid.Parse(context.User.FindFirstValue("sub")!);
    public static void MapHouseholds(this WebApplication app)
    {
        var group = app.MapGroup("/api/households").RequireAuthorization().WithTags("Households");
        group.MapPost("", async (CreateHousehold request, HttpContext context, HouseholdService service, CancellationToken ct) =>
        {
            var result = await service.CreateAsync(UserId(context), request.Name, request.Description, ct);
            return Respond(result, h => Results.Created($"/api/households/{h.Id}", h));
        }).RequireRateLimiting("household-create");
        group.MapGet("", async (HttpContext context, HouseholdService service, CancellationToken ct) => Results.Ok(await service.ListAsync(UserId(context), ct)));
        group.MapGet("/{id:guid}", async (Guid id, HttpContext context, HouseholdService service, CancellationToken ct) => Respond(await service.GetAsync(UserId(context), id, ct)));
        group.MapPut("/{id:guid}", async (Guid id, UpdateHousehold request, HttpContext context, HouseholdService service, CancellationToken ct) =>
            Respond(await service.UpdateAsync(UserId(context), id, request.Name, request.Description, request.ConcurrencyToken, ct)));
        group.MapGet("/{id:guid}/members", async (Guid id, HttpContext context, HouseholdService service, CancellationToken ct) => Respond(await service.MembersAsync(UserId(context), id, ct)));
        group.MapDelete("/{id:guid}/members/{memberId:guid}", async (Guid id, Guid memberId, HttpContext context, HouseholdService service, CancellationToken ct) =>
            Respond(await service.RemoveAsync(UserId(context), id, memberId, ct), _ => Results.NoContent()));
        group.MapPost("/{id:guid}/invitations", async (Guid id, CreateInvitation request, HttpContext context, HouseholdService service, CancellationToken ct) =>
            Respond(await service.InviteAsync(UserId(context), id, request.MaxUses, ct), value => Results.Json(value, statusCode: 201)));
        group.MapDelete("/{id:guid}/invitations/{invitationId:guid}", async (Guid id, Guid invitationId, HttpContext context, HouseholdService service, CancellationToken ct) =>
            Respond(await service.RevokeAsync(UserId(context), id, invitationId, ct), _ => Results.NoContent()));
        group.MapPost("/invitations/accept", async (AcceptInvitation request, HttpContext context, HouseholdService service, CancellationToken ct) =>
            Respond(await service.AcceptAsync(UserId(context), request.Token, ct))).RequireRateLimiting("household-accept");
        group.MapPost("/{id:guid}/leave", async (Guid id, HttpContext context, HouseholdService service, CancellationToken ct) =>
            Respond(await service.RemoveAsync(UserId(context), id, null, ct), _ => Results.NoContent()));
        group.MapPost("/{id:guid}/transfer-ownership", async (Guid id, TransferOwnership request, HttpContext context, HouseholdService service, CancellationToken ct) =>
            Respond(await service.TransferAsync(UserId(context), id, request.MemberId, request.ConcurrencyToken, ct)));
    }
    private static IResult Respond<T>(HouseholdResult<T> result, Func<T, IResult>? success = null) => result.Error switch
    {
        HouseholdError.None => success is null ? Results.Ok(result.Value) : success(result.Value!),
        HouseholdError.InvalidInput => Results.Problem(statusCode: 400, title: "Invalid household request."),
        HouseholdError.NotFound => Results.Problem(statusCode: 404, title: "Resource not found."),
        HouseholdError.Forbidden => Results.Problem(statusCode: 403, title: "Owner role required."),
        HouseholdError.Conflict => Results.Problem(statusCode: 409, title: "Household changed or ownership must be transferred. Reload before retrying."),
        _ => throw new InvalidOperationException("Unknown household result.")
    };
}
public sealed record CreateHousehold(string? Name, string? Description);
public sealed record UpdateHousehold(string? Name, string? Description, string? ConcurrencyToken);
public sealed record CreateInvitation(int MaxUses = 1);
public sealed record AcceptInvitation(string? Token)
{
    public override string ToString() => "AcceptInvitation { token redacted }";
}
public sealed record TransferOwnership(Guid MemberId, string? ConcurrencyToken);
