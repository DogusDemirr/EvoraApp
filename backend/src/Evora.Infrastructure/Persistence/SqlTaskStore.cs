using Evora.Application.Households;
using Evora.Application.Tasks;
using Evora.Domain.Households;
using Evora.Domain.Tasks;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Evora.Infrastructure.Persistence;

public sealed class SqlTaskStore(EvoraDbContext db) : ITaskStore
{
    public async Task<IHouseholdTransaction> BeginAsync(Guid household, bool write, CancellationToken ct)
    {
        db.ChangeTracker.Clear(); var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var resource = $"Evora.Household.{household:N}"; var mode = write ? "Exclusive" : "Shared";
            await db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource={resource}, @LockMode={mode}, @LockOwner=N'Transaction', @LockTimeout=4000; IF @r < 0 THROW 51003, 'Task lock unavailable', 1;", ct);
            return new Transaction(tx);
        }
        catch (SqlException e) when (e.Number is 51003 or 1205) { await tx.DisposeAsync(); throw new TaskConflictException(); }
        catch { await tx.DisposeAsync(); throw; }
    }
    public Task<HouseholdMember?> MemberAsync(Guid household, Guid user, CancellationToken ct) => db.HouseholdMembers.SingleOrDefaultAsync(m => m.HouseholdId == household && m.UserId == user, ct);
    public Task<HouseholdTask?> FindAsync(Guid household, Guid task, CancellationToken ct) => db.HouseholdTasks.SingleOrDefaultAsync(t => t.HouseholdId == household && t.Id == task && !t.IsDeleted, ct);
    public Task<HouseholdTask?> RequestAsync(Guid household, Guid user, Guid request, CancellationToken ct) => db.HouseholdTasks.SingleOrDefaultAsync(t => t.HouseholdId == household && t.CreatedByUserId == user && t.ClientRequestId == request, ct);
    public Task<int> CountAsync(Guid household, CancellationToken ct) => db.HouseholdTasks.CountAsync(t => t.HouseholdId == household, ct);
    public async Task<TaskPage<TaskView>> ListAsync(Guid household, int page, int size, HouseholdTaskStatus? status, Guid? assigned, DateTimeOffset? dueBefore, CancellationToken ct)
    {
        var query = db.HouseholdTasks.AsNoTracking().Where(t => t.HouseholdId == household && !t.IsDeleted);
        if (status is not null) query = query.Where(t => t.Status == status);
        if (assigned is not null) query = query.Where(t => t.AssignedToUserId == assigned);
        if (dueBefore is not null) query = query.Where(t => t.DueAtUtc != null && t.DueAtUtc <= dueBefore);
        var total = await query.CountAsync(ct);
        var rows = await query.OrderBy(t => t.DueAtUtc == null).ThenBy(t => t.DueAtUtc).ThenBy(t => t.CreatedAtUtc).ThenBy(t => t.Id)
            .Skip((page - 1) * size).Take(size).ToArrayAsync(ct);
        return new(rows.Select(TaskService.View).ToArray(), page, size, total);
    }
    public async Task<TaskPage<TaskHistoryView>> HistoryAsync(Guid task, int page, int size, CancellationToken ct)
    {
        var query = db.TaskCompletionHistory.AsNoTracking().Where(h => h.TaskId == task); var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(h => h.OccurrenceNumber).Skip((page - 1) * size).Take(size)
            .Select(h => new TaskHistoryView(h.Id, h.TaskId, h.CompletedByUserId, h.CompletedAtUtc, h.OccurrenceDueAtUtc, h.OccurrenceNumber, h.RevertedAtUtc, h.RevertedByUserId)).ToArrayAsync(ct);
        return new(rows, page, size, total);
    }
    public Task<TaskCompletionHistory?> LatestAsync(Guid task, int occurrence, CancellationToken ct) => db.TaskCompletionHistory.SingleOrDefaultAsync(h => h.TaskId == task && h.OccurrenceNumber == occurrence, ct);
    public void Add(HouseholdTask task) => db.HouseholdTasks.Add(task);
    public void Add(TaskCompletionHistory history) => db.TaskCompletionHistory.Add(history);
    public async Task SaveAsync(CancellationToken ct)
    {
        foreach (var entry in db.ChangeTracker.Entries<HouseholdTask>().Where(e => e.State is EntityState.Unchanged or EntityState.Modified)) entry.Property(t => t.UpdatedAtUtc).IsModified = true;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new TaskConflictException(); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 1205 or 2601 or 2627 }) { throw new TaskConflictException(); }
    }
    private sealed class Transaction(IDbContextTransaction tx) : IHouseholdTransaction
    {
        public Task CommitAsync(CancellationToken ct) => tx.CommitAsync(ct);
        public ValueTask DisposeAsync() => tx.DisposeAsync();
    }
}
