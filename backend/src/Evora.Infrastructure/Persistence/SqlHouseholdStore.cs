using Evora.Application.Households;
using Evora.Domain.Households;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Evora.Infrastructure.Persistence;

public sealed class SqlHouseholdStore(EvoraDbContext db) : IHouseholdStore
{
    private IQueryable<T> Query<T>() where T : class => db.Database.CurrentTransaction is null ? db.Set<T>().AsNoTracking() : db.Set<T>();
    public Task<Household?> FindAsync(Guid id, CancellationToken ct) => Query<Household>().SingleOrDefaultAsync(x => x.Id == id, ct);
    public Task<HouseholdMember?> MembershipAsync(Guid id, Guid userId, CancellationToken ct) => Query<HouseholdMember>().SingleOrDefaultAsync(x => x.HouseholdId == id && x.UserId == userId, ct);
    public Task<HouseholdMember?> MemberAsync(Guid id, Guid memberId, CancellationToken ct) => Query<HouseholdMember>().SingleOrDefaultAsync(x => x.HouseholdId == id && x.Id == memberId, ct);
    public Task<HouseholdInvitation?> InvitationAsync(string hash, CancellationToken ct) => Query<HouseholdInvitation>().SingleOrDefaultAsync(x => x.TokenHash == hash, ct);
    public Task<HouseholdInvitation?> InvitationAsync(Guid id, Guid invitationId, CancellationToken ct) => Query<HouseholdInvitation>().SingleOrDefaultAsync(x => x.HouseholdId == id && x.Id == invitationId, ct);
    public async Task<IReadOnlyList<HouseholdView>> ListAsync(Guid userId, CancellationToken ct)
    {
        var rows = await (from h in db.Households.AsNoTracking() join m in db.HouseholdMembers.AsNoTracking() on h.Id equals m.HouseholdId
            where m.UserId == userId orderby h.CreatedAtUtc, h.Id select new { House = h, m.Role }).ToArrayAsync(ct);
        return rows.Select(row => new HouseholdView(row.House.Id, row.House.Name, row.House.Description, row.House.CreatedByUserId,
            row.House.CreatedAtUtc, row.House.UpdatedAtUtc, row.Role.ToString(), Convert.ToBase64String(row.House.Version))).ToArray();
    }
    public async Task<IReadOnlyList<MemberView>> MembersAsync(Guid id, CancellationToken ct) =>
        await (from m in db.HouseholdMembers.AsNoTracking() join u in db.Users.AsNoTracking() on m.UserId equals u.Id
            where m.HouseholdId == id orderby m.JoinedAtUtc, m.Id
            select new MemberView(m.Id, m.UserId, u.DisplayName, m.Role.ToString(), m.JoinedAtUtc)).ToArrayAsync(ct);
    public async Task<IHouseholdTransaction> LockAsync(Guid id, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var resource = $"Evora.Household.{id:N}";
            await db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r = sys.sp_getapplock @Resource={resource}, @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=4000; IF @r < 0 THROW 51001, 'Household lock unavailable', 1;", ct);
            return new HouseholdTransaction(transaction);
        }
        catch (SqlException e) when (e.Number is 51001 or 1205)
        { await transaction.DisposeAsync(); throw new HouseholdConflictException(); }
        catch { await transaction.DisposeAsync(); throw; }
    }
    public void Add(Household household) => db.Households.Add(household);
    public void Add(HouseholdMember member) => db.HouseholdMembers.Add(member);
    public void Add(HouseholdInvitation invitation) => db.HouseholdInvitations.Add(invitation);
    public void Remove(HouseholdMember member) => db.HouseholdMembers.Remove(member);
    public async Task SaveAsync(CancellationToken ct)
    {
        // The household transaction lock is also used by task writes. Leaving/removal atomically
        // clears assignment, changes task rowversion, and never deletes completion history.
        foreach (var removed in db.ChangeTracker.Entries<HouseholdMember>().Where(e => e.State == EntityState.Deleted).Select(e => e.Entity).ToArray())
            await db.HouseholdTasks.Where(t => t.HouseholdId == removed.HouseholdId && t.AssignedToUserId == removed.UserId)
                .ExecuteUpdateAsync(setters => setters.SetProperty(t => t.AssignedToUserId, (Guid?)null)
                    .SetProperty(t => t.UpdatedAtUtc, DateTimeOffset.UtcNow), ct);
        // Membership/invitation changes also invalidate the aggregate's optimistic concurrency token,
        // even when two operations observe the same wall-clock timestamp.
        foreach (var entry in db.ChangeTracker.Entries<Household>().Where(e => e.State is EntityState.Unchanged or EntityState.Modified))
            entry.Property(h => h.UpdatedAtUtc).IsModified = true;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new HouseholdConflictException(); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 or 1205 }) { throw new HouseholdConflictException(); }
    }
    private sealed class HouseholdTransaction(IDbContextTransaction transaction) : IHouseholdTransaction
    {
        public Task CommitAsync(CancellationToken ct) => transaction.CommitAsync(ct);
        public ValueTask DisposeAsync() => transaction.DisposeAsync();
    }
}
