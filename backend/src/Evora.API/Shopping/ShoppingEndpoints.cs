using System.Security.Claims;
using Evora.Application.Shopping;

namespace Evora.API.Shopping;

public static class ShoppingEndpoints
{
    public static void UseShoppingRequestErrors(this WebApplication app) => app.Use(async (context, next) =>
    {
        try { await next(); }
        catch (BadHttpRequestException error) when (!context.Response.HasStarted && context.GetEndpoint()?.Metadata.GetMetadata<ShoppingEndpointMarker>() is not null)
        {
            context.Response.Clear();
            context.Response.Headers["X-Request-ID"] = context.TraceIdentifier;
            context.Response.Headers.CacheControl = "no-store";
            context.Response.Headers.Pragma = "no-cache";
            await Results.Problem(statusCode: error.StatusCode, title: "Invalid shopping request.").ExecuteAsync(context);
        }
    });
    private static Guid UserId(HttpContext c) => Guid.Parse(c.User.FindFirstValue("sub")!);
    private static string? DeleteVersion(HttpContext c)
    {
        var value = c.Request.Headers.IfMatch.ToString();
        // One strong ETag, no wildcard, weak tag or multiple values.
        return value.Length == 14 && value[0] == '"' && value[^1] == '"' ? value[1..^1] : null;
    }
    public static void MapShopping(this WebApplication app)
    {
        var g = app.MapGroup("/api/households/{householdId:guid}/shopping-lists").RequireAuthorization().WithTags("Shopping").WithMetadata(new ShoppingEndpointMarker());
        g.MapGet("", async (Guid householdId, HttpContext c, ShoppingService s, CancellationToken ct, int page = 1, int pageSize = 50, bool includeArchived = false) =>
            Reply(await s.ListsAsync(UserId(c), householdId, page, pageSize, includeArchived, ct)));
        g.MapPost("", async (Guid householdId, ListInput r, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.CreateAsync(UserId(c), householdId, r.Name, r.Description, ct), c, 201));
        g.MapGet("/{listId:guid}", async (Guid householdId, Guid listId, HttpContext c, ShoppingService s, CancellationToken ct) => Reply(await s.GetAsync(UserId(c), householdId, listId, ct), c));
        g.MapPut("/{listId:guid}", async (Guid householdId, Guid listId, ListUpdate r, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.UpdateAsync(UserId(c), householdId, listId, r.Name, r.Description, r.ConcurrencyToken, ct), c));
        g.MapDelete("/{listId:guid}", async (Guid householdId, Guid listId, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.DeleteAsync(UserId(c), householdId, listId, DeleteVersion(c), ct), status: 204));
        g.MapPatch("/{listId:guid}/archive", async (Guid householdId, Guid listId, ArchiveInput r, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.ArchiveAsync(UserId(c), householdId, listId, r.IsArchived, r.ConcurrencyToken, ct), c));
        g.MapGet("/{listId:guid}/items", async (Guid householdId, Guid listId, HttpContext c, ShoppingService s, CancellationToken ct, int page = 1, int pageSize = 50) =>
            Reply(await s.ItemsAsync(UserId(c), householdId, listId, page, pageSize, ct)));
        g.MapPost("/{listId:guid}/items", async (Guid householdId, Guid listId, ItemInput r, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.AddItemAsync(UserId(c), householdId, listId, r.Name, r.Quantity, r.Unit, r.Note, ct), c, 201));
        g.MapPut("/{listId:guid}/items/{itemId:guid}", async (Guid householdId, Guid listId, Guid itemId, ItemUpdate r, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.UpdateItemAsync(UserId(c), householdId, listId, itemId, r.Name, r.Quantity, r.Unit, r.Note, r.ConcurrencyToken, ct), c));
        g.MapDelete("/{listId:guid}/items/{itemId:guid}", async (Guid householdId, Guid listId, Guid itemId, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.DeleteItemAsync(UserId(c), householdId, listId, itemId, DeleteVersion(c), ct), status: 204));
        g.MapPatch("/{listId:guid}/items/{itemId:guid}/completion", async (Guid householdId, Guid listId, Guid itemId, CompletionInput r, HttpContext c, ShoppingService s, CancellationToken ct) =>
            Reply(await s.CompleteAsync(UserId(c), householdId, listId, itemId, r.IsCompleted, r.ConcurrencyToken, ct), c));
    }
    private static IResult Reply<T>(ShoppingResult<T> r, HttpContext? context = null, int status = 200)
    {
        if (r.Error != ShoppingError.None) return Results.Problem(statusCode: r.Error switch { ShoppingError.InvalidInput => 400, ShoppingError.NotFound => 404, _ => 409 },
            title: r.Error switch { ShoppingError.InvalidInput => "Invalid shopping request.", ShoppingError.NotFound => "Resource not found.", ShoppingError.Capacity => "Shopping capacity reached.", _ => "Resource changed or list is archived. Reload before retrying." });
        var version = r.Value switch { ShoppingListView l => l.ConcurrencyToken, ShoppingItemView i => i.ConcurrencyToken, _ => null };
        if (context is not null && version is not null) context.Response.Headers.ETag = '"' + version + '"';
        if (status == 204) return Results.NoContent();
        if (status == 201 && context is not null)
        {
            // Item collection is its read endpoint; the draft has no GET item-by-id.
            var location = r.Value is ShoppingListView l ? $"/api/households/{l.HouseholdId}/shopping-lists/{l.Id}" : context.Request.Path.ToString();
            context.Response.Headers.Location = location;
        }
        return Results.Json(r.Value, statusCode: status);
    }
}
public sealed record ListInput(string? Name, string? Description);
public sealed record ListUpdate(string? Name, string? Description, string? ConcurrencyToken);
public sealed record ItemInput(string? Name, decimal Quantity, string? Unit, string? Note);
public sealed record ItemUpdate(string? Name, decimal Quantity, string? Unit, string? Note, string? ConcurrencyToken);
public sealed record ArchiveInput(bool? IsArchived, string? ConcurrencyToken);
public sealed record CompletionInput(bool? IsCompleted, string? ConcurrencyToken);
public sealed class ShoppingEndpointMarker;
