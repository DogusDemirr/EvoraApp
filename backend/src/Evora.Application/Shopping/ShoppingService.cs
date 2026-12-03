using Evora.Domain.Shopping;

namespace Evora.Application.Shopping;

public sealed class ShoppingService(IShoppingStore store, TimeProvider clock)
{
    private DateTimeOffset Now => clock.GetUtcNow().ToUniversalTime();
    public static ShoppingListView View(ShoppingList l) => new(l.Id, l.HouseholdId, l.Name, l.Description, l.CreatedByUserId, l.CreatedAtUtc, l.UpdatedAtUtc, l.IsArchived, Convert.ToBase64String(l.Version));
    public static ShoppingItemView View(ShoppingItem i) => new(i.Id, i.ShoppingListId, i.Name, i.Quantity, i.Unit, i.Note, i.IsCompleted,
        i.CompletedByUserId, i.CompletedAtUtc, i.CreatedByUserId, i.CreatedAtUtc, i.UpdatedAtUtc, Convert.ToBase64String(i.Version));
    private async Task<ShoppingResult<T>> Authorized<T>(Guid user, Guid household, bool write, Func<Task<ShoppingResult<T>>> action, CancellationToken ct)
    {
        try
        {
            await using var tx = await store.BeginAsync(household, write, ct);
            if (!await store.IsMemberAsync(household, user, ct)) return ShoppingResult<T>.Fail(ShoppingError.NotFound);
            var result = await action();
            if (result.Error == ShoppingError.None) await tx.CommitAsync(ct);
            return result;
        }
        catch (ShoppingConflictException) { return ShoppingResult<T>.Fail(ShoppingError.Conflict); }
    }
    public Task<ShoppingResult<ShoppingPage<ShoppingListView>>> ListsAsync(Guid user, Guid household, int page, int size, bool archived, CancellationToken ct)
    {
        if (!ShoppingValidation.Paging(page, size)) return Task.FromResult(ShoppingResult<ShoppingPage<ShoppingListView>>.Fail(ShoppingError.InvalidInput));
        return Authorized(user, household, false, async () => ShoppingResult<ShoppingPage<ShoppingListView>>.Ok(await store.ListsAsync(household, page, size, archived, ct)), ct);
    }
    public Task<ShoppingResult<ShoppingListView>> GetAsync(Guid user, Guid household, Guid list, CancellationToken ct) =>
        Authorized(user, household, false, async () => await store.FindListAsync(household, list, ct) is { } l ? ShoppingResult<ShoppingListView>.Ok(View(l)) : ShoppingResult<ShoppingListView>.Fail(ShoppingError.NotFound), ct);
    public Task<ShoppingResult<ShoppingPage<ShoppingItemView>>> ItemsAsync(Guid user, Guid household, Guid list, int page, int size, CancellationToken ct)
    {
        if (!ShoppingValidation.Paging(page, size)) return Task.FromResult(ShoppingResult<ShoppingPage<ShoppingItemView>>.Fail(ShoppingError.InvalidInput));
        return Authorized(user, household, false, async () => await store.FindListAsync(household, list, ct) is null
            ? ShoppingResult<ShoppingPage<ShoppingItemView>>.Fail(ShoppingError.NotFound)
            : ShoppingResult<ShoppingPage<ShoppingItemView>>.Ok(await store.ItemsAsync(list, page, size, ct)), ct);
    }
    public Task<ShoppingResult<ShoppingListView>> CreateAsync(Guid user, Guid household, string? name, string? description, CancellationToken ct)
    {
        if (!ShoppingValidation.Name(name) || !ShoppingValidation.Text(description, 500)) return Task.FromResult(ShoppingResult<ShoppingListView>.Fail(ShoppingError.InvalidInput));
        return Authorized(user, household, true, async () =>
        {
            if (await store.ListCountAsync(household, ct) >= ShoppingValidation.MaxLists) return ShoppingResult<ShoppingListView>.Fail(ShoppingError.Capacity);
            var l = new ShoppingList { Id = Guid.NewGuid(), HouseholdId = household, Name = name!.Trim(), Description = ShoppingValidation.Clean(description), CreatedByUserId = user, CreatedAtUtc = Now, UpdatedAtUtc = Now };
            store.Add(l); await store.SaveAsync(ct); return ShoppingResult<ShoppingListView>.Ok(View(l));
        }, ct);
    }
    public Task<ShoppingResult<ShoppingListView>> UpdateAsync(Guid user, Guid household, Guid list, string? name, string? description, string? version, CancellationToken ct)
    {
        if (!ShoppingValidation.Name(name) || !ShoppingValidation.Text(description, 500) || !ShoppingValidation.Version(version, out var expected)) return Task.FromResult(ShoppingResult<ShoppingListView>.Fail(ShoppingError.InvalidInput));
        return ListMutation(user, household, list, expected, false, async l =>
        {
            l.Name = name!.Trim(); l.Description = ShoppingValidation.Clean(description); l.UpdatedAtUtc = Now;
            await store.SaveAsync(ct); return ShoppingResult<ShoppingListView>.Ok(View(l));
        }, ct);
    }
    public Task<ShoppingResult<ShoppingListView>> ArchiveAsync(Guid user, Guid household, Guid list, bool? archived, string? version, CancellationToken ct)
    {
        if (archived is null || !ShoppingValidation.Version(version, out var expected)) return Task.FromResult(ShoppingResult<ShoppingListView>.Fail(ShoppingError.InvalidInput));
        return ListMutation(user, household, list, expected, true, async l =>
        {
            if (l.IsArchived != archived.Value) { l.IsArchived = archived.Value; l.UpdatedAtUtc = Now; await store.SaveAsync(ct); }
            return ShoppingResult<ShoppingListView>.Ok(View(l));
        }, ct);
    }
    public Task<ShoppingResult<bool>> DeleteAsync(Guid user, Guid household, Guid list, string? version, CancellationToken ct)
    {
        if (!ShoppingValidation.Version(version, out var expected)) return Task.FromResult(ShoppingResult<bool>.Fail(ShoppingError.InvalidInput));
        return ListMutation(user, household, list, expected, false, async l => { store.Remove(l); await store.SaveAsync(ct); return ShoppingResult<bool>.Ok(true); }, ct);
    }
    private Task<ShoppingResult<T>> ListMutation<T>(Guid user, Guid household, Guid list, byte[] expected, bool allowArchived, Func<ShoppingList, Task<ShoppingResult<T>>> action, CancellationToken ct) =>
        Authorized(user, household, true, async () =>
        {
            var l = await store.FindListAsync(household, list, ct);
            if (l is null) return ShoppingResult<T>.Fail(ShoppingError.NotFound);
            if (!l.Version.SequenceEqual(expected) || l.IsArchived && !allowArchived) return ShoppingResult<T>.Fail(ShoppingError.Conflict);
            return await action(l);
        }, ct);
    public Task<ShoppingResult<ShoppingItemView>> AddItemAsync(Guid user, Guid household, Guid list, string? name, decimal quantity, string? unit, string? note, CancellationToken ct)
    {
        if (!ShoppingValidation.Item(name, quantity, unit, note)) return Task.FromResult(ShoppingResult<ShoppingItemView>.Fail(ShoppingError.InvalidInput));
        return Authorized(user, household, true, async () =>
        {
            var l = await store.FindListAsync(household, list, ct);
            if (l is null) return ShoppingResult<ShoppingItemView>.Fail(ShoppingError.NotFound);
            if (l.IsArchived) return ShoppingResult<ShoppingItemView>.Fail(ShoppingError.Conflict);
            if (await store.ItemCountAsync(list, ct) >= ShoppingValidation.MaxItems) return ShoppingResult<ShoppingItemView>.Fail(ShoppingError.Capacity);
            var i = new ShoppingItem { Id = Guid.NewGuid(), ShoppingListId = list, Name = name!.Trim(), Quantity = quantity, Unit = ShoppingValidation.Clean(unit), Note = ShoppingValidation.Clean(note), CreatedByUserId = user, CreatedAtUtc = Now, UpdatedAtUtc = Now };
            store.Add(i); l.UpdatedAtUtc = Now; await store.SaveAsync(ct); return ShoppingResult<ShoppingItemView>.Ok(View(i));
        }, ct);
    }
    private Task<ShoppingResult<T>> ItemMutation<T>(Guid user, Guid household, Guid list, Guid item, byte[] expected, Func<ShoppingList, ShoppingItem, Task<ShoppingResult<T>>> action, CancellationToken ct) =>
        Authorized(user, household, true, async () =>
        {
            var l = await store.FindListAsync(household, list, ct); var i = l is null ? null : await store.FindItemAsync(household, list, item, ct);
            if (l is null || i is null) return ShoppingResult<T>.Fail(ShoppingError.NotFound);
            if (l.IsArchived || !i.Version.SequenceEqual(expected)) return ShoppingResult<T>.Fail(ShoppingError.Conflict);
            return await action(l, i);
        }, ct);
    public Task<ShoppingResult<ShoppingItemView>> UpdateItemAsync(Guid user, Guid household, Guid list, Guid item, string? name, decimal quantity, string? unit, string? note, string? version, CancellationToken ct)
    {
        if (!ShoppingValidation.Item(name, quantity, unit, note) || !ShoppingValidation.Version(version, out var expected)) return Task.FromResult(ShoppingResult<ShoppingItemView>.Fail(ShoppingError.InvalidInput));
        return ItemMutation(user, household, list, item, expected, async (l, i) =>
        {
            i.Name = name!.Trim(); i.Quantity = quantity; i.Unit = ShoppingValidation.Clean(unit); i.Note = ShoppingValidation.Clean(note);
            i.UpdatedAtUtc = Now; l.UpdatedAtUtc = Now; await store.SaveAsync(ct); return ShoppingResult<ShoppingItemView>.Ok(View(i));
        }, ct);
    }
    public Task<ShoppingResult<ShoppingItemView>> CompleteAsync(Guid user, Guid household, Guid list, Guid item, bool? completed, string? version, CancellationToken ct)
    {
        if (completed is null || !ShoppingValidation.Version(version, out var expected)) return Task.FromResult(ShoppingResult<ShoppingItemView>.Fail(ShoppingError.InvalidInput));
        return ItemMutation(user, household, list, item, expected, async (l, i) =>
        {
            if (i.IsCompleted != completed.Value)
            {
                var now = Now; i.IsCompleted = completed.Value; i.CompletedByUserId = completed.Value ? user : null; i.CompletedAtUtc = completed.Value ? now : null;
                i.UpdatedAtUtc = now; l.UpdatedAtUtc = now; await store.SaveAsync(ct);
            }
            return ShoppingResult<ShoppingItemView>.Ok(View(i));
        }, ct);
    }
    public Task<ShoppingResult<bool>> DeleteItemAsync(Guid user, Guid household, Guid list, Guid item, string? version, CancellationToken ct)
    {
        if (!ShoppingValidation.Version(version, out var expected)) return Task.FromResult(ShoppingResult<bool>.Fail(ShoppingError.InvalidInput));
        return ItemMutation(user, household, list, item, expected, async (l, i) => { store.Remove(i); l.UpdatedAtUtc = Now; await store.SaveAsync(ct); return ShoppingResult<bool>.Ok(true); }, ct);
    }
}
