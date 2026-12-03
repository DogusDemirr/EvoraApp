using System.Security.Cryptography;
using System.Text.Json;
using Evora.Domain.Households;
using Evora.Domain.Tasks;

namespace Evora.Application.Tasks;

public sealed class TaskService(ITaskStore store, TimeProvider clock)
{
    private DateTimeOffset Now => clock.GetUtcNow().ToUniversalTime();
    public static TaskView View(HouseholdTask t) => new(t.Id, t.HouseholdId, t.Title, t.Description, t.AssignedToUserId,
        t.CreatedByUserId, t.DueAtUtc, t.Status.ToString(), t.Priority.ToString(), t.RecurrenceType.ToString(), t.RecurrenceInterval,
        t.CompletedAtUtc, t.CompletedByUserId, t.CreatedAtUtc, t.UpdatedAtUtc, Convert.ToBase64String(t.Version), t.OccurrenceNumber);
    private async Task<TaskResult<T>> Authorized<T>(Guid user, Guid household, bool write,
        Func<HouseholdMember, Task<TaskResult<T>>> action, CancellationToken ct)
    {
        try
        {
            await using var tx = await store.BeginAsync(household, write, ct);
            var member = await store.MemberAsync(household, user, ct);
            if (member is null) return TaskResult<T>.Fail(TaskError.NotFound);
            var result = await action(member);
            if (result.Error == TaskError.None) await tx.CommitAsync(ct);
            return result;
        }
        catch (TaskConflictException) { return TaskResult<T>.Fail(TaskError.Conflict); }
    }
    private static bool Valid(TaskInput r) => TaskRules.Title(r.Title) && TaskRules.Description(r.Description)
        && TaskRules.Parse<TaskPriority>(r.Priority, out _) && TaskRules.Parse<TaskRecurrence>(r.RecurrenceType, out var recurrence)
        && TaskRules.Schedule(r.DueAtUtc, recurrence, r.RecurrenceInterval);
    private static TaskInput Normalize(TaskInput r) => r with { Title = r.Title!.Trim(), Description = TaskRules.Clean(r.Description) };
    private static string Fingerprint(TaskInput r) => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(r)));
    private static bool Paging(int page, int size) => page is >= 1 and <= 10000 && size is >= 1 and <= 100;
    public Task<TaskResult<TaskPage<TaskView>>> ListAsync(Guid user, Guid household, int page, int size, string? status,
        Guid? assigned, DateTimeOffset? dueBefore, CancellationToken ct)
    {
        HouseholdTaskStatus? filter = null;
        if (!Paging(page, size) || !TaskRules.Date(dueBefore) || status is not null && !TaskRules.Parse<HouseholdTaskStatus>(status, out _))
            return Task.FromResult(TaskResult<TaskPage<TaskView>>.Fail(TaskError.InvalidInput));
        if (status is not null) filter = Enum.Parse<HouseholdTaskStatus>(status);
        return Authorized(user, household, false, async _ => TaskResult<TaskPage<TaskView>>.Ok(await store.ListAsync(household, page, size, filter, assigned, dueBefore, ct)), ct);
    }
    public Task<TaskResult<TaskView>> GetAsync(Guid user, Guid household, Guid task, CancellationToken ct) =>
        Authorized(user, household, false, async _ => await store.FindAsync(household, task, ct) is { } t
            ? TaskResult<TaskView>.Ok(View(t)) : TaskResult<TaskView>.Fail(TaskError.NotFound), ct);
    public Task<TaskResult<TaskView>> CreateAsync(Guid user, Guid household, Guid requestId, TaskInput input, CancellationToken ct)
    {
        if (requestId == Guid.Empty || !Valid(input)) return Task.FromResult(TaskResult<TaskView>.Fail(TaskError.InvalidInput));
        var r = Normalize(input); var fingerprint = Fingerprint(r);
        return Authorized(user, household, true, async _ =>
        {
            var retry = await store.RequestAsync(household, user, requestId, ct);
            if (retry is not null) return !retry.IsDeleted && retry.CreateFingerprint == fingerprint
                ? TaskResult<TaskView>.Ok(View(retry)) : TaskResult<TaskView>.Fail(TaskError.Conflict);
            if (r.AssignedToUserId is { } assigned && await store.MemberAsync(household, assigned, ct) is null)
                return TaskResult<TaskView>.Fail(TaskError.InvalidInput);
            if (await store.CountAsync(household, ct) >= 2000) return TaskResult<TaskView>.Fail(TaskError.Capacity);
            var t = new HouseholdTask { Id = Guid.NewGuid(), HouseholdId = household, Title = r.Title!, Description = r.Description,
                AssignedToUserId = r.AssignedToUserId, CreatedByUserId = user, DueAtUtc = r.DueAtUtc, Priority = Enum.Parse<TaskPriority>(r.Priority!),
                RecurrenceType = Enum.Parse<TaskRecurrence>(r.RecurrenceType!), RecurrenceInterval = r.RecurrenceInterval,
                RecurrenceAnchorUtc = r.DueAtUtc, ClientRequestId = requestId, CreateFingerprint = fingerprint, CreatedAtUtc = Now, UpdatedAtUtc = Now };
            store.Add(t); await store.SaveAsync(ct); return TaskResult<TaskView>.Ok(View(t));
        }, ct);
    }
    private Task<TaskResult<T>> Mutation<T>(Guid user, Guid household, Guid task, byte[] expected, bool edit,
        Func<HouseholdTask, Task<TaskResult<T>>> action, CancellationToken ct) => Authorized(user, household, true, async member =>
        {
            var t = await store.FindAsync(household, task, ct);
            if (t is null) return TaskResult<T>.Fail(TaskError.NotFound);
            // Active members can complete/undo; only creator or current Owner can edit/delete.
            if (edit && member.Role != HouseholdRole.Owner && t.CreatedByUserId != user) return TaskResult<T>.Fail(TaskError.Forbidden);
            if (!t.Version.SequenceEqual(expected)) return TaskResult<T>.Fail(TaskError.Conflict);
            return await action(t);
        }, ct);
    public Task<TaskResult<TaskView>> UpdateAsync(Guid user, Guid household, Guid task, TaskInput input, string? version, CancellationToken ct)
    {
        if (!Valid(input) || !TaskRules.Version(version, out var expected)) return Task.FromResult(TaskResult<TaskView>.Fail(TaskError.InvalidInput));
        var r = Normalize(input);
        return Mutation(user, household, task, expected, true, async t =>
        {
            if (t.Status == HouseholdTaskStatus.Completed) return TaskResult<TaskView>.Fail(TaskError.Conflict);
            if (r.AssignedToUserId is { } assigned && await store.MemberAsync(household, assigned, ct) is null) return TaskResult<TaskView>.Fail(TaskError.InvalidInput);
            var recurrence = Enum.Parse<TaskRecurrence>(r.RecurrenceType!);
            if (t.DueAtUtc != r.DueAtUtc || t.RecurrenceType != recurrence || t.RecurrenceInterval != r.RecurrenceInterval)
            { t.RecurrenceAnchorUtc = r.DueAtUtc; t.RecurrenceStep = 0; }
            t.Title = r.Title!; t.Description = r.Description; t.AssignedToUserId = r.AssignedToUserId; t.DueAtUtc = r.DueAtUtc;
            t.Priority = Enum.Parse<TaskPriority>(r.Priority!); t.RecurrenceType = recurrence; t.RecurrenceInterval = r.RecurrenceInterval;
            t.UpdatedAtUtc = Now; await store.SaveAsync(ct); return TaskResult<TaskView>.Ok(View(t));
        }, ct);
    }
    public Task<TaskResult<bool>> DeleteAsync(Guid user, Guid household, Guid task, string? version, CancellationToken ct)
    {
        if (!TaskRules.Version(version, out var expected)) return Task.FromResult(TaskResult<bool>.Fail(TaskError.InvalidInput));
        return Mutation(user, household, task, expected, true, async t =>
        { t.IsDeleted = true; t.UpdatedAtUtc = Now; await store.SaveAsync(ct); return TaskResult<bool>.Ok(true); }, ct);
    }
    public Task<TaskResult<TaskView>> CompleteAsync(Guid user, Guid household, Guid task, bool? completed, string? version, CancellationToken ct)
    {
        if (completed is null || !TaskRules.Version(version, out var expected)) return Task.FromResult(TaskResult<TaskView>.Fail(TaskError.InvalidInput));
        return Mutation(user, household, task, expected, false, async t =>
        {
            var now = Now;
            if (!completed.Value)
            {
                // Recurring completion already advances the schedule; reversing it needs a separate future contract.
                if (t.RecurrenceType != TaskRecurrence.None || t.Status != HouseholdTaskStatus.Completed) return TaskResult<TaskView>.Fail(TaskError.Conflict);
                var history = await store.LatestAsync(t.Id, t.OccurrenceNumber, ct);
                if (history is null || t.OccurrenceNumber == int.MaxValue) return TaskResult<TaskView>.Fail(TaskError.Conflict);
                history.RevertedAtUtc = now; history.RevertedByUserId = user;
                t.OccurrenceNumber++; t.Status = HouseholdTaskStatus.Pending; t.CompletedAtUtc = null; t.CompletedByUserId = null;
            }
            else
            {
                if (t.Status == HouseholdTaskStatus.Completed) return TaskResult<TaskView>.Fail(TaskError.Conflict);
                DateTimeOffset? next = null;
                if (t.RecurrenceType != TaskRecurrence.None)
                {
                    try { next = TaskRules.Next(t.RecurrenceAnchorUtc!.Value, t.RecurrenceType, t.RecurrenceInterval, checked(t.RecurrenceStep + 1)); }
                    catch (Exception e) when (e is ArgumentOutOfRangeException or OverflowException) { return TaskResult<TaskView>.Fail(TaskError.Conflict); }
                    if (!TaskRules.Date(next) || t.OccurrenceNumber == int.MaxValue) return TaskResult<TaskView>.Fail(TaskError.Conflict);
                }
                store.Add(new TaskCompletionHistory { Id = Guid.NewGuid(), TaskId = t.Id, CompletedByUserId = user, CompletedAtUtc = now,
                    OccurrenceDueAtUtc = t.DueAtUtc, OccurrenceNumber = t.OccurrenceNumber });
                if (next is not null) { t.DueAtUtc = next; t.RecurrenceStep++; t.OccurrenceNumber++; }
                else { t.Status = HouseholdTaskStatus.Completed; t.CompletedAtUtc = now; t.CompletedByUserId = user; }
            }
            t.UpdatedAtUtc = now; await store.SaveAsync(ct); return TaskResult<TaskView>.Ok(View(t));
        }, ct);
    }
    public Task<TaskResult<TaskPage<TaskHistoryView>>> HistoryAsync(Guid user, Guid household, Guid task, int page, int size, CancellationToken ct)
    {
        if (!Paging(page, size)) return Task.FromResult(TaskResult<TaskPage<TaskHistoryView>>.Fail(TaskError.InvalidInput));
        return Authorized(user, household, false, async _ => await store.FindAsync(household, task, ct) is null
            ? TaskResult<TaskPage<TaskHistoryView>>.Fail(TaskError.NotFound)
            : TaskResult<TaskPage<TaskHistoryView>>.Ok(await store.HistoryAsync(task, page, size, ct)), ct);
    }
}
