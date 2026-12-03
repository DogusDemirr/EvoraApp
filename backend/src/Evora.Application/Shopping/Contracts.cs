using Evora.Application.Households;
using Evora.Domain.Shopping;

namespace Evora.Application.Shopping;

public enum ShoppingError { None, InvalidInput, NotFound, Conflict, Capacity }
public sealed record ShoppingResult<T>(T? Value, ShoppingError Error)
{
    public static ShoppingResult<T> Ok(T value) => new(value, ShoppingError.None);
    public static ShoppingResult<T> Fail(ShoppingError error) => new(default, error);
}
public sealed record ShoppingListView(Guid Id, Guid HouseholdId, string Name, string? Description, Guid CreatedByUserId,
    DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, bool IsArchived, string ConcurrencyToken);
public sealed record ShoppingItemView(Guid Id, Guid ShoppingListId, string Name, decimal Quantity, string? Unit, string? Note,
    bool IsCompleted, Guid? CompletedByUserId, DateTimeOffset? CompletedAtUtc, Guid CreatedByUserId,
    DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, string ConcurrencyToken);
public sealed record ShoppingPage<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);
public interface IShoppingStore
{
    Task<IHouseholdTransaction> BeginAsync(Guid householdId, bool write, CancellationToken ct);
    Task<bool> IsMemberAsync(Guid householdId, Guid userId, CancellationToken ct);
    Task<ShoppingList?> FindListAsync(Guid householdId, Guid listId, CancellationToken ct);
    Task<ShoppingItem?> FindItemAsync(Guid householdId, Guid listId, Guid itemId, CancellationToken ct);
    Task<ShoppingPage<ShoppingListView>> ListsAsync(Guid householdId, int page, int size, bool archived, CancellationToken ct);
    Task<ShoppingPage<ShoppingItemView>> ItemsAsync(Guid listId, int page, int size, CancellationToken ct);
    Task<int> ListCountAsync(Guid householdId, CancellationToken ct);
    Task<int> ItemCountAsync(Guid listId, CancellationToken ct);
    void Add(ShoppingList list);
    void Add(ShoppingItem item);
    void Remove(ShoppingList list);
    void Remove(ShoppingItem item);
    Task SaveAsync(CancellationToken ct);
}
public sealed class ShoppingConflictException : Exception;
