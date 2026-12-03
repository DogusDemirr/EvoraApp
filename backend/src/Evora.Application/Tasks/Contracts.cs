using Evora.Application.Households;
using Evora.Domain.Households;
using Evora.Domain.Tasks;

namespace Evora.Application.Tasks;

public enum TaskError { None, InvalidInput, NotFound, Forbidden, Conflict, Capacity }
public sealed record TaskResult<T>(T? Value, TaskError Error)
{
    public static TaskResult<T> Ok(T value) => new(value, TaskError.None);
    public static TaskResult<T> Fail(TaskError error) => new(default, error);
}
public sealed record TaskInput(string? Title, string? Description, Guid? AssignedToUserId, DateTimeOffset? DueAtUtc,
    string? Priority, string? RecurrenceType, int RecurrenceInterval);
public sealed record TaskView(Guid Id, Guid HouseholdId, string Title, string? Description, Guid? AssignedToUserId,
    Guid CreatedByUserId, DateTimeOffset? DueAtUtc, string Status, string Priority, string RecurrenceType, int RecurrenceInterval,
    DateTimeOffset? CompletedAtUtc, Guid? CompletedByUserId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc,
    string ConcurrencyToken, int OccurrenceNumber);
public sealed record TaskHistoryView(Guid Id, Guid TaskId, Guid CompletedByUserId, DateTimeOffset CompletedAtUtc,
    DateTimeOffset? OccurrenceDueAtUtc, int OccurrenceNumber, DateTimeOffset? RevertedAtUtc, Guid? RevertedByUserId);
public sealed record TaskPage<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);
public interface ITaskStore
{
    Task<IHouseholdTransaction> BeginAsync(Guid household, bool write, CancellationToken ct);
    Task<HouseholdMember?> MemberAsync(Guid household, Guid user, CancellationToken ct);
    Task<HouseholdTask?> FindAsync(Guid household, Guid task, CancellationToken ct);
    Task<HouseholdTask?> RequestAsync(Guid household, Guid user, Guid request, CancellationToken ct);
    Task<int> CountAsync(Guid household, CancellationToken ct);
    Task<TaskPage<TaskView>> ListAsync(Guid household, int page, int size, HouseholdTaskStatus? status, Guid? assigned,
        DateTimeOffset? dueBefore, CancellationToken ct);
    Task<TaskPage<TaskHistoryView>> HistoryAsync(Guid task, int page, int size, CancellationToken ct);
    Task<TaskCompletionHistory?> LatestAsync(Guid task, int occurrence, CancellationToken ct);
    void Add(HouseholdTask task);
    void Add(TaskCompletionHistory history);
    Task SaveAsync(CancellationToken ct);
}
public sealed class TaskConflictException : Exception;
