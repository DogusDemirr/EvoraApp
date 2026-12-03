using Evora.Domain.Households;

namespace Evora.Application.Households;

public enum HouseholdError { None, InvalidInput, NotFound, Forbidden, Conflict }
public sealed record HouseholdResult<T>(T? Value, HouseholdError Error)
{
    public static HouseholdResult<T> Ok(T value) => new(value, HouseholdError.None);
    public static HouseholdResult<T> Fail(HouseholdError error) => new(default, error);
}
public sealed record HouseholdView(Guid Id, string Name, string? Description, Guid CreatedByUserId,
    DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, string Role, string ConcurrencyToken);
public sealed record MemberView(Guid Id, Guid UserId, string DisplayName, string Role, DateTimeOffset JoinedAtUtc);
public sealed record InvitationView(Guid Id, string Token, DateTimeOffset ExpiresAtUtc, int MaxUses)
{
    public override string ToString() => "InvitationView { token redacted }";
}
public interface IHouseholdTransaction : IAsyncDisposable { Task CommitAsync(CancellationToken ct); }
public interface IHouseholdStore
{
    Task<IHouseholdTransaction> LockAsync(Guid householdId, CancellationToken ct);
    Task<Household?> FindAsync(Guid id, CancellationToken ct);
    Task<HouseholdMember?> MembershipAsync(Guid householdId, Guid userId, CancellationToken ct);
    Task<HouseholdMember?> MemberAsync(Guid householdId, Guid memberId, CancellationToken ct);
    Task<HouseholdInvitation?> InvitationAsync(string hash, CancellationToken ct);
    Task<HouseholdInvitation?> InvitationAsync(Guid householdId, Guid invitationId, CancellationToken ct);
    Task<IReadOnlyList<HouseholdView>> ListAsync(Guid userId, CancellationToken ct);
    Task<IReadOnlyList<MemberView>> MembersAsync(Guid householdId, CancellationToken ct);
    void Add(Household household);
    void Add(HouseholdMember member);
    void Add(HouseholdInvitation invitation);
    void Remove(HouseholdMember member);
    Task SaveAsync(CancellationToken ct);
}
public interface IInvitationTokens
{
    string Create();
    string Hash(string token);
}
public sealed class HouseholdConflictException : Exception;
