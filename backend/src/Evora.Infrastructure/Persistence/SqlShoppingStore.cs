using Evora.Application.Households;
using Evora.Application.Shopping;
using Evora.Domain.Shopping;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Evora.Infrastructure.Persistence;

public sealed class SqlShoppingStore(EvoraDbContext db) : IShoppingStore
{
    public async Task<IHouseholdTransaction> BeginAsync(Guid household, bool write, CancellationToken ct)
    {
        db.ChangeTracker.Clear(); var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            // Same resource as household membership mutations. Authorization and resource use
            // are one transaction, so removal cannot race between the membership check and write.
            var resource = $"Evora.Household.{household:N}"; var mode = write ? "Exclusive" : "Shared";
            await db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource={resource}, @LockMode={mode}, @LockOwner=N'Transaction', @LockTimeout=4000; IF @r < 0 THROW 51002, 'Shopping lock unavailable', 1;", ct);
            return new Transaction(tx);
        }
        catch (SqlException e) when (e.Number is 51002 or 1205) { await tx.DisposeAsync(); throw new ShoppingConflictException(); }
        catch { await tx.DisposeAsync(); throw; }
    }
    public Task<bool> IsMemberAsync(Guid household, Guid user, CancellationToken ct) => db.HouseholdMembers.AnyAsync(m => m.HouseholdId == household && m.UserId == user, ct);
    public Task<ShoppingList?> FindListAsync(Guid household, Guid list, CancellationToken ct) => db.ShoppingLists.SingleOrDefaultAsync(l => l.HouseholdId == household && l.Id == list, ct);
    public Task<ShoppingItem?> FindItemAsync(Guid household, Guid list, Guid item, CancellationToken ct) =>
        (from i in db.ShoppingItems join l in db.ShoppingLists on i.ShoppingListId equals l.Id where l.HouseholdId == household && l.Id == list && i.Id == item select i).SingleOrDefaultAsync(ct);
    public async Task<ShoppingPage<ShoppingListView>> ListsAsync(Guid household, int page, int size, bool archived, CancellationToken ct)
    {
        var query = db.ShoppingLists.AsNoTracking().Where(l => l.HouseholdId == household && (archived || !l.IsArchived));
        var total = await query.CountAsync(ct); var rows = await query.OrderBy(l => l.CreatedAtUtc).ThenBy(l => l.Id).Skip((page - 1) * size).Take(size).ToArrayAsync(ct);
        return new(rows.Select(ShoppingService.View).ToArray(), page, size, total);
    }
    public async Task<ShoppingPage<ShoppingItemView>> ItemsAsync(Guid list, int page, int size, CancellationToken ct)
    {
        var query = db.ShoppingItems.AsNoTracking().Where(i => i.ShoppingListId == list);
        var total = await query.CountAsync(ct); var rows = await query.OrderBy(i => i.CreatedAtUtc).ThenBy(i => i.Id).Skip((page - 1) * size).Take(size).ToArrayAsync(ct);
        return new(rows.Select(ShoppingService.View).ToArray(), page, size, total);
    }
    public Task<int> ListCountAsync(Guid household, CancellationToken ct) => db.ShoppingLists.CountAsync(l => l.HouseholdId == household, ct);
    public Task<int> ItemCountAsync(Guid list, CancellationToken ct) => db.ShoppingItems.CountAsync(i => i.ShoppingListId == list, ct);
    public void Add(ShoppingList l) => db.ShoppingLists.Add(l);
    public void Add(ShoppingItem i) => db.ShoppingItems.Add(i);
    public void Remove(ShoppingList l) => db.ShoppingLists.Remove(l);
    public void Remove(ShoppingItem i) => db.ShoppingItems.Remove(i);
    public async Task SaveAsync(CancellationToken ct)
    {
        foreach (var entry in db.ChangeTracker.Entries<ShoppingList>().Where(e => e.State is EntityState.Unchanged or EntityState.Modified)) entry.Property(l => l.UpdatedAtUtc).IsModified = true;
        foreach (var entry in db.ChangeTracker.Entries<ShoppingItem>().Where(e => e.State == EntityState.Modified)) entry.Property(i => i.UpdatedAtUtc).IsModified = true;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new ShoppingConflictException(); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 1205 or 2601 or 2627 }) { throw new ShoppingConflictException(); }
    }
    private sealed class Transaction(IDbContextTransaction tx) : IHouseholdTransaction
    {
        public Task CommitAsync(CancellationToken ct) => tx.CommitAsync(ct);
        public ValueTask DisposeAsync() => tx.DisposeAsync();
    }
}
