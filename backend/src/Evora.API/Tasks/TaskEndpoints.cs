using System.Security.Claims;
using Evora.Application.Tasks;

namespace Evora.API.Tasks;

public static class TaskEndpoints
{
    public static void UseTaskRequestErrors(this WebApplication app) => app.Use(async (context, next) =>
    {
        try { await next(); }
        catch (BadHttpRequestException error) when (!context.Response.HasStarted && context.GetEndpoint()?.Metadata.GetMetadata<TaskEndpointMarker>() is not null)
        {
            context.Response.Clear(); context.Response.Headers["X-Request-ID"] = context.TraceIdentifier;
            context.Response.Headers.CacheControl = "no-store"; context.Response.Headers.Pragma = "no-cache";
            await Results.Problem(statusCode: error.StatusCode, title: "Invalid task request.").ExecuteAsync(context);
        }
    });
    private static Guid UserId(HttpContext c) => Guid.Parse(c.User.FindFirstValue("sub")!);
    public static void MapTasks(this WebApplication app)
    {
        var g = app.MapGroup("/api/households/{householdId:guid}/tasks").RequireAuthorization().WithTags("Tasks").WithMetadata(new TaskEndpointMarker());
        g.MapGet("", async (Guid householdId, HttpContext c, TaskService s, CancellationToken ct, int page = 1, int pageSize = 50,
            string? status = null, Guid? assignedToUserId = null, DateTimeOffset? dueBeforeUtc = null) =>
            Reply(await s.ListAsync(UserId(c), householdId, page, pageSize, status, assignedToUserId, dueBeforeUtc, ct)));
        g.MapPost("", async (Guid householdId, CreateTask r, HttpContext c, TaskService s, CancellationToken ct) =>
            Reply(await s.CreateAsync(UserId(c), householdId, r.ClientRequestId, r.Input(), ct), c, 201));
        g.MapGet("/{taskId:guid}", async (Guid householdId, Guid taskId, HttpContext c, TaskService s, CancellationToken ct) => Reply(await s.GetAsync(UserId(c), householdId, taskId, ct), c));
        g.MapPut("/{taskId:guid}", async (Guid householdId, Guid taskId, UpdateTask r, HttpContext c, TaskService s, CancellationToken ct) =>
            Reply(await s.UpdateAsync(UserId(c), householdId, taskId, r.Input(), r.ConcurrencyToken, ct), c));
        g.MapDelete("/{taskId:guid}", async (Guid householdId, Guid taskId, HttpContext c, TaskService s, CancellationToken ct) =>
        {
            var header = c.Request.Headers.IfMatch.ToString(); var version = header.Length == 14 && header[0] == '"' && header[^1] == '"' ? header[1..^1] : null;
            return Reply(await s.DeleteAsync(UserId(c), householdId, taskId, version, ct), status: 204);
        });
        g.MapPatch("/{taskId:guid}/completion", async (Guid householdId, Guid taskId, TaskCompletion r, HttpContext c, TaskService s, CancellationToken ct) =>
            Reply(await s.CompleteAsync(UserId(c), householdId, taskId, r.IsCompleted, r.ConcurrencyToken, ct), c));
        g.MapGet("/{taskId:guid}/history", async (Guid householdId, Guid taskId, HttpContext c, TaskService s, CancellationToken ct, int page = 1, int pageSize = 50) =>
            Reply(await s.HistoryAsync(UserId(c), householdId, taskId, page, pageSize, ct)));
    }
    private static IResult Reply<T>(TaskResult<T> r, HttpContext? context = null, int status = 200)
    {
        if (r.Error != TaskError.None) return Results.Problem(statusCode: r.Error switch { TaskError.InvalidInput => 400, TaskError.NotFound => 404, TaskError.Forbidden => 403, _ => 409 },
            title: r.Error switch { TaskError.InvalidInput => "Invalid task request or assignment.", TaskError.NotFound => "Resource not found.",
                TaskError.Forbidden => "Task creator or Owner role required.", TaskError.Capacity => "Task capacity reached.", _ => "Task changed or operation conflicts with its state. Reload before retrying." });
        if (r.Value is TaskView t && context is not null)
        {
            context.Response.Headers.ETag = '"' + t.ConcurrencyToken + '"';
            if (status == 201) context.Response.Headers.Location = $"/api/households/{t.HouseholdId}/tasks/{t.Id}";
        }
        return status == 204 ? Results.NoContent() : Results.Json(r.Value, statusCode: status);
    }
}
public sealed record CreateTask(Guid ClientRequestId, string? Title, string? Description, Guid? AssignedToUserId, DateTimeOffset? DueAtUtc,
    string? Priority = "Normal", string? RecurrenceType = "None", int RecurrenceInterval = 1)
{
    public TaskInput Input() => new(Title, Description, AssignedToUserId, DueAtUtc, Priority, RecurrenceType, RecurrenceInterval);
}
public sealed record UpdateTask(string? Title, string? Description, Guid? AssignedToUserId, DateTimeOffset? DueAtUtc,
    string? Priority, string? RecurrenceType, int RecurrenceInterval, string? ConcurrencyToken)
{
    public TaskInput Input() => new(Title, Description, AssignedToUserId, DueAtUtc, Priority, RecurrenceType, RecurrenceInterval);
}
public sealed record TaskCompletion(bool? IsCompleted, string? ConcurrencyToken);
public sealed class TaskEndpointMarker;
