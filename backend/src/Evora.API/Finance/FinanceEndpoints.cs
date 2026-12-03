using System.Security.Claims;
using System.Text.Json.Serialization;
using Evora.Application.Finance;
using Evora.Domain.Finance;

namespace Evora.API.Finance;

public static partial class FinanceEndpoints
{
    public static void AddFinanceApi(this IServiceCollection services)
    {
        services.AddHttpContextAccessor(); services.AddScoped<IFinanceRequestContext, FinanceRequestContext>();
    }
    public static void UseFinanceRequestErrors(this WebApplication app) => app.Use(async (c, next) =>
    {
        try { await next(); }
        catch (BadHttpRequestException e) when (!c.Response.HasStarted && c.GetEndpoint()?.Metadata.GetMetadata<FinanceEndpointMarker>() is not null)
        {
            c.Response.Clear(); c.Response.Headers["X-Request-ID"] = c.TraceIdentifier;
            c.Response.Headers.CacheControl = "no-store"; c.Response.Headers.Pragma = "no-cache";
            await Results.Problem(statusCode: e.StatusCode, title: "Invalid finance request.", extensions: new Dictionary<string, object?> { ["code"] = "finance.invalid_request" }).ExecuteAsync(c);
        }
    });
    private static Guid Actor(HttpContext c) => Guid.Parse(c.User.FindFirstValue("sub")!);
    private static Guid? Household(HttpContext c) => c.Request.RouteValues.TryGetValue("householdId", out var value) ? Guid.Parse(value!.ToString()!) : null;
    private static string? Version(HttpContext c)
    {
        var v = c.Request.Headers.IfMatch.ToString(); return v.Length == 14 && v[0] == '"' && v[^1] == '"' ? v[1..^1] : null;
    }
    private static FinanceFilter Filter(int page, int size, DateOnly? from, DateOnly? to, string? status, Guid? category, bool inactive) =>
        new(page, size, from, to, status is null ? null : FinanceRules.Parse<FinanceState>(status, out var parsed) ? parsed : (FinanceState)(-1), category, inactive);
    public static void MapFinance(this WebApplication app)
    {
        foreach (var path in new[] { "/api/households/{householdId:guid}/finance", "/api/me/finance" })
        {
            var g = app.MapGroup(path).RequireAuthorization().WithTags("Finance").WithMetadata(new FinanceEndpointMarker());
            MapSchedules(g);
            MapReports(g);
            g.MapGet("/space", async (HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.GetSpaceAsync(Actor(c), Household(c), ct), c)).Produces<SpaceView>();
            g.MapPost("/space", async (SpaceInput r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.CreateSpaceAsync(Actor(c), Household(c), r, ct), c, 201)).Produces<SpaceView>(201);
            g.MapPut("/space", async (SpaceInput r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.UpdateSpaceAsync(Actor(c), Household(c), r, Version(c), ct), c)).Produces<SpaceView>();
            MapReads<ExpenseCategory, CategoryView>(g, "/categories");
            MapReads<Expense, ExpenseView>(g, "/expenses");
            MapReads<Income, IncomeView>(g, "/incomes");
            MapReads<Budget, BudgetView>(g, "/budgets");
            g.MapPost("/categories", async (CategoryInput r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.CreateCategoryAsync(Actor(c), Household(c), r, ct), c, 201)).Produces<CategoryView>(201);
            g.MapPut("/categories/{id:guid}", async (Guid id, CategoryInput r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.UpdateCategoryAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<CategoryView>();
            g.MapPost("/expenses", async (CreateExpense r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.CreateExpenseAsync(Actor(c), Household(c), r, r.ClientRequestId, ct), c, 201)).Produces<ExpenseView>(201);
            g.MapPut("/expenses/{id:guid}", async (Guid id, ExpenseInput r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.UpdateExpenseAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<ExpenseView>();
            g.MapPost("/incomes", async (CreateIncome r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.CreateIncomeAsync(Actor(c), Household(c), r, r.ClientRequestId, ct), c, 201)).Produces<IncomeView>(201);
            g.MapPut("/incomes/{id:guid}", async (Guid id, IncomeInput r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.UpdateIncomeAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<IncomeView>();
            g.MapPost("/budgets", async (CreateBudget r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.CreateBudgetAsync(Actor(c), Household(c), r, r.ClientRequestId, ct), c, 201)).Produces<BudgetView>(201);
            g.MapPut("/budgets/{id:guid}", async (Guid id, BudgetInput r, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.UpdateBudgetAsync(Actor(c), Household(c), id, r, Version(c), ct), c)).Produces<BudgetView>();
        }
    }
    private static void MapReads<T, TView>(RouteGroupBuilder group, string path) where T : class, IFinanceRow
    {
        group.MapGet(path, async (HttpContext c, FinanceService s, CancellationToken ct, int page = 1, int pageSize = 20,
            DateOnly? fromDate = null, DateOnly? toDateExclusive = null, string? status = null, Guid? categoryId = null, bool includeInactive = false) =>
            Reply(await s.ListAsync<T>(Actor(c), Household(c), Filter(page, pageSize, fromDate, toDateExclusive, status, categoryId, includeInactive), ct), c)).Produces<FinancePage<TView>>();
        group.MapGet(path + "/{id:guid}", async (Guid id, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.GetAsync<T>(Actor(c), Household(c), id, ct), c)).Produces<TView>();
        group.MapGet(path + "/{id:guid}/history", async (Guid id, HttpContext c, FinanceService s, CancellationToken ct, int page = 1, int pageSize = 20) =>
            Reply(await s.HistoryAsync<T>(Actor(c), Household(c), id, new(page, pageSize), ct), c)).Produces<FinancePage<FinanceChangeView>>();
        group.MapDelete(path + "/{id:guid}", async (Guid id, HttpContext c, FinanceService s, CancellationToken ct) => Reply(await s.DeleteAsync<T>(Actor(c), Household(c), id, Version(c), ct), c, 204)).Produces(204);
    }
    private static IResult Reply<T>(FinanceResult<T> result, HttpContext context, int status = 200)
    {
        if (result.Error != FinanceError.None) return Results.Problem(statusCode: result.Error switch
        { FinanceError.InvalidInput => 400, FinanceError.NotFound => 404, FinanceError.Forbidden => 403, _ => 409 },
            title: "Finance request could not be completed.", extensions: new Dictionary<string, object?> { ["code"] = result.Code });
        var version = result.Value switch { ScheduleView s => s.ConcurrencyToken, ReminderView p => p.ConcurrencyToken, PaymentView p => p.Reminder.ConcurrencyToken, SpaceView s => s.ConcurrencyToken, CategoryView c => c.ConcurrencyToken, ExpenseView e => e.ConcurrencyToken, IncomeView i => i.ConcurrencyToken, BudgetView b => b.ConcurrencyToken, _ => null };
        if (version is not null) context.Response.Headers.ETag = '"' + version + '"';
        if (status == 201)
        {
            var id = result.Value switch { ScheduleView s => s.Id, CategoryView c => c.Id, ExpenseView e => e.Id, IncomeView i => i.Id, BudgetView b => b.Id, _ => (Guid?)null };
            context.Response.Headers.Location = context.Request.Path.ToString() + (id is null ? "" : "/" + id);
        }
        return status == 204 ? Results.NoContent() : Results.Json(result.Value, statusCode: status);
    }
    private sealed class FinanceRequestContext(IHttpContextAccessor accessor) : IFinanceRequestContext
    {
        public Guid CorrelationId => Guid.TryParse(accessor.HttpContext?.TraceIdentifier, out var id) ? id : Guid.Empty;
    }
}
public sealed class FinanceEndpointMarker;
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateExpense(Guid CategoryId, string? Amount, string? CurrencyCode, DateOnly OccurredOn, string? Kind,
    Guid? RefundOfExpenseId, string? Status, string? Description, Guid ClientRequestId)
    : ExpenseInput(CategoryId, Amount, CurrencyCode, OccurredOn, Kind, RefundOfExpenseId, Status, Description);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateIncome(string? Amount, string? CurrencyCode, DateOnly ReceivedOn, string? Status, string? SourceLabel, Guid ClientRequestId)
    : IncomeInput(Amount, CurrencyCode, ReceivedOn, Status, SourceLabel);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateBudget(Guid? CategoryId, string? Amount, string? CurrencyCode, DateOnly PeriodStart, DateOnly PeriodEndExclusive, Guid ClientRequestId, bool IsActive = true)
    : BudgetInput(CategoryId, Amount, CurrencyCode, PeriodStart, PeriodEndExclusive, IsActive);
