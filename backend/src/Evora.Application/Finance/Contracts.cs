using Evora.Application.Households;
using Evora.Domain.Finance;
using Evora.Domain.Households;
using System.Text.Json.Serialization;

namespace Evora.Application.Finance;

public enum FinanceError { None, InvalidInput, NotFound, Forbidden, Conflict }
public sealed record FinanceResult<T>(T? Value, FinanceError Error, string? Code = null)
{
    public static FinanceResult<T> Ok(T value) => new(value, FinanceError.None);
    public static FinanceResult<T> Fail(FinanceError error, string? code = null) => new(default, error, code ?? "finance." + error.ToString().ToLowerInvariant());
}
public sealed record FinancePage<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);
public sealed record FinanceFilter(int Page = 1, int PageSize = 20, DateOnly? FromDate = null, DateOnly? ToDateExclusive = null,
    FinanceState? Status = null, Guid? CategoryId = null, bool IncludeInactive = false);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SpaceInput(string? CurrencyCode, string? ReportTimeZone);
public sealed record SpaceView(Guid Id, Guid? HouseholdId, Guid? UserId, string CurrencyCode, string ReportTimeZone,
    Guid CreatedByUserId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, int Revision, string ConcurrencyToken);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CategoryInput(string? Code, string? Name, bool IsArchived = false);
public sealed record CategoryView(Guid Id, Guid SpaceId, string Code, string? Name, bool IsArchived,
    Guid CreatedByUserId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, int Revision, string ConcurrencyToken);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record ExpenseInput(Guid CategoryId, string? Amount, string? CurrencyCode, DateOnly OccurredOn,
    string? Kind, Guid? RefundOfExpenseId, string? Status, string? Description);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record IncomeInput(string? Amount, string? CurrencyCode, DateOnly ReceivedOn, string? Status, string? SourceLabel);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public record BudgetInput(Guid? CategoryId, string? Amount, string? CurrencyCode, DateOnly PeriodStart, DateOnly PeriodEndExclusive, bool IsActive = true);
public sealed record ExpenseView(Guid Id, Guid SpaceId, Guid CategoryId, string Amount, string CurrencyCode, DateOnly OccurredOn,
    string Kind, Guid? RefundOfExpenseId, string Status, string? Description, Guid CreatedByUserId,
    DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, int Revision, string ConcurrencyToken);
public sealed record IncomeView(Guid Id, Guid SpaceId, string Amount, string CurrencyCode, DateOnly ReceivedOn, string Status,
    string? SourceLabel, Guid CreatedByUserId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, int Revision, string ConcurrencyToken);
public sealed record BudgetView(Guid Id, Guid SpaceId, Guid? CategoryId, string Amount, string CurrencyCode, DateOnly PeriodStart,
    DateOnly PeriodEndExclusive, bool IsActive, Guid CreatedByUserId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, int Revision, string ConcurrencyToken);
public sealed record FinanceChangeView(Guid Id, string EntityType, Guid EntityId, int Revision, Guid ActorUserId,
    string Action, DateTimeOffset AtUtc, Guid CorrelationId, string? BeforeJson, string AfterJson);
public interface IFinanceRequestContext { Guid CorrelationId { get; } }
public interface IFinanceStore
{
    Task<IHouseholdTransaction> BeginAsync(Guid user, Guid? household, bool write, CancellationToken ct);
    Task<IHouseholdTransaction> BeginReportAsync(Guid user, Guid? household, CancellationToken ct);
    Task<bool> UserExistsAsync(Guid user, CancellationToken ct);
    Task<HouseholdMember?> MemberAsync(Guid household, Guid user, CancellationToken ct);
    Task<FinanceSpace?> SpaceAsync(Guid user, Guid? household, CancellationToken ct);
    Task<bool> HasRecordsAsync(Guid space, CancellationToken ct);
    Task<FinanceSpace> UpdateSpaceAsync(FinanceSpace space, string currency, string timeZone, DateTimeOffset now, CancellationToken ct);
    Task<T?> FindAsync<T>(Guid space, Guid id, CancellationToken ct) where T : class, IFinanceRow;
    Task<T?> RequestAsync<T>(Guid space, Guid user, Guid request, CancellationToken ct) where T : class, IFinanceRequestRow;
    Task<FinancePage<T>> PageAsync<T>(Guid space, FinanceFilter filter, CancellationToken ct) where T : class, IFinanceRow;
    Task<FinancePage<FinanceChangeView>> HistoryAsync(Guid space, string type, Guid id, FinanceFilter filter, CancellationToken ct);
    Task<decimal> RefundsAsync(Guid space, Guid original, Guid? excluding, CancellationToken ct);
    Task<bool> HasRefundsAsync(Guid space, Guid original, CancellationToken ct);
    Task<FinancePage<RecurringExpense>> SchedulesAsync(Guid space, ScheduleFilter filter, CancellationToken ct);
    Task<FinancePage<PaymentReminder>> RemindersAsync(Guid space, ScheduleFilter filter, CancellationToken ct);
    Task<PaymentReminder[]> OccurrencesAsync(Guid space, Guid schedule, DateOnly from, DateOnly to, CancellationToken ct);
    Task<PaymentReminder[]> PendingAsync(Guid space, Guid schedule, CancellationToken ct);
    void Add<T>(T row) where T : class;
    Task SaveAsync(CancellationToken ct);
}
public sealed class FinanceConflictException : Exception;
