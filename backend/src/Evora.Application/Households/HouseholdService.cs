using Evora.Domain.Households;

namespace Evora.Application.Households;

public sealed class HouseholdService(IHouseholdStore store, IInvitationTokens tokens, TimeProvider clock)
{
    public static bool ValidText(string? name, string? description) =>
        name is not null && name.Trim().Length is >= 2 and <= 100 && (description?.Length ?? 0) <= 500 &&
        !name.Any(char.IsControl) && !(description?.Any(c => char.IsControl(c) && c is not '\n' and not '\r' and not '\t') ?? false);
    public static bool ValidToken(string? token) => token is { Length: 86 } && token.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');
    private DateTimeOffset Now => clock.GetUtcNow().ToUniversalTime();
    private static HouseholdView View(Household h, HouseholdRole role) => new(h.Id, h.Name, h.Description, h.CreatedByUserId,
        h.CreatedAtUtc, h.UpdatedAtUtc, role.ToString(), Convert.ToBase64String(h.Version));
    private static bool ValidVersion(string? version, out byte[] bytes)
    {
        bytes = new byte[8]; return version is { Length: 12 } && Convert.TryFromBase64String(version, bytes, out var count) && count == 8;
    }
    public Task<IReadOnlyList<HouseholdView>> ListAsync(Guid userId, CancellationToken ct) => store.ListAsync(userId, ct);
    public async Task<HouseholdResult<HouseholdView>> GetAsync(Guid userId, Guid id, CancellationToken ct)
    {
        var member = await store.MembershipAsync(id, userId, ct);
        var h = member is null ? null : await store.FindAsync(id, ct);
        return h is null ? HouseholdResult<HouseholdView>.Fail(HouseholdError.NotFound) : HouseholdResult<HouseholdView>.Ok(View(h, member!.Role));
    }
    public async Task<HouseholdResult<IReadOnlyList<MemberView>>> MembersAsync(Guid userId, Guid id, CancellationToken ct) =>
        await store.MembershipAsync(id, userId, ct) is null
            ? HouseholdResult<IReadOnlyList<MemberView>>.Fail(HouseholdError.NotFound)
            : HouseholdResult<IReadOnlyList<MemberView>>.Ok(await store.MembersAsync(id, ct));
    public async Task<HouseholdResult<HouseholdView>> CreateAsync(Guid userId, string? name, string? description, CancellationToken ct)
    {
        if (!ValidText(name, description)) return HouseholdResult<HouseholdView>.Fail(HouseholdError.InvalidInput);
        var now = Now;
        var h = new Household { Id = Guid.NewGuid(), Name = name!.Trim(), Description = CleanDescription(description), CreatedByUserId = userId, CreatedAtUtc = now, UpdatedAtUtc = now };
        // Creation and its initial Owner are committed together; no invitation is needed.
        await using var tx = await store.LockAsync(h.Id, ct);
        store.Add(h); store.Add(new HouseholdMember { Id = Guid.NewGuid(), HouseholdId = h.Id, UserId = userId, Role = HouseholdRole.Owner, JoinedAtUtc = now });
        await store.SaveAsync(ct); await tx.CommitAsync(ct);
        return HouseholdResult<HouseholdView>.Ok(View(h, HouseholdRole.Owner));
    }
    public async Task<HouseholdResult<HouseholdView>> UpdateAsync(Guid userId, Guid id, string? name, string? description, string? version, CancellationToken ct)
    {
        if (!ValidText(name, description) || !ValidVersion(version, out var expected)) return HouseholdResult<HouseholdView>.Fail(HouseholdError.InvalidInput);
        return await MutateAsync(userId, id, true, async (h, _, token) =>
        {
            if (!h.Version.SequenceEqual(expected)) return HouseholdResult<HouseholdView>.Fail(HouseholdError.Conflict);
            h.Name = name!.Trim(); h.Description = CleanDescription(description); h.UpdatedAtUtc = Now;
            await store.SaveAsync(token); return HouseholdResult<HouseholdView>.Ok(View(h, HouseholdRole.Owner));
        }, ct);
    }
    public Task<HouseholdResult<InvitationView>> InviteAsync(Guid userId, Guid id, int maxUses, CancellationToken ct)
    {
        if (maxUses is < 1 or > 20) return Task.FromResult(HouseholdResult<InvitationView>.Fail(HouseholdError.InvalidInput));
        return MutateAsync(userId, id, true, async (h, _, token) =>
        {
            var raw = tokens.Create(); var now = Now;
            var invite = new HouseholdInvitation { Id = Guid.NewGuid(), HouseholdId = id, CreatedByUserId = userId,
                TokenHash = tokens.Hash(raw), CreatedAtUtc = now, ExpiresAtUtc = now.AddHours(48), MaxUses = maxUses };
            store.Add(invite); h.UpdatedAtUtc = now; await store.SaveAsync(token);
            return HouseholdResult<InvitationView>.Ok(new(invite.Id, raw, invite.ExpiresAtUtc, invite.MaxUses));
        }, ct);
    }
    public Task<HouseholdResult<bool>> RevokeAsync(Guid userId, Guid id, Guid invitationId, CancellationToken ct) =>
        MutateAsync(userId, id, true, async (h, _, token) =>
        {
            var invite = await store.InvitationAsync(id, invitationId, token);
            if (invite is null) return HouseholdResult<bool>.Fail(HouseholdError.NotFound);
            if (invite.RevokedAtUtc is null) { invite.RevokedAtUtc = Now; h.UpdatedAtUtc = Now; await store.SaveAsync(token); }
            return HouseholdResult<bool>.Ok(true);
        }, ct);
    public async Task<HouseholdResult<HouseholdView>> AcceptAsync(Guid userId, string? raw, CancellationToken ct)
    {
        if (!ValidToken(raw)) return HouseholdResult<HouseholdView>.Fail(HouseholdError.InvalidInput);
        var hash = tokens.Hash(raw!); var discovered = await store.InvitationAsync(hash, ct);
        if (discovered is null) return HouseholdResult<HouseholdView>.Fail(HouseholdError.NotFound);
        try
        {
            await using var tx = await store.LockAsync(discovered.HouseholdId, ct);
            // Re-read after acquiring the database-wide household lock. Never trust the earlier counter.
            var invite = await store.InvitationAsync(hash, ct); var now = Now;
            if (invite is null || invite.RevokedAtUtc is not null || invite.ExpiresAtUtc <= now) return HouseholdResult<HouseholdView>.Fail(HouseholdError.NotFound);
            var h = await store.FindAsync(invite.HouseholdId, ct);
            if (h is null) return HouseholdResult<HouseholdView>.Fail(HouseholdError.NotFound);
            var member = await store.MembershipAsync(h.Id, userId, ct);
            // A retry by an existing member is idempotent, even if the first request used the last slot.
            if (member is not null) return HouseholdResult<HouseholdView>.Ok(View(h, member.Role));
            if (invite.UsedCount >= invite.MaxUses) return HouseholdResult<HouseholdView>.Fail(HouseholdError.NotFound);
            store.Add(new HouseholdMember { Id = Guid.NewGuid(), HouseholdId = h.Id, UserId = userId, Role = HouseholdRole.Member, JoinedAtUtc = now });
            invite.UsedCount++; h.UpdatedAtUtc = now;
            await store.SaveAsync(ct); await tx.CommitAsync(ct);
            return HouseholdResult<HouseholdView>.Ok(View(h, HouseholdRole.Member));
        }
        catch (HouseholdConflictException) { return HouseholdResult<HouseholdView>.Fail(HouseholdError.Conflict); }
    }
    public Task<HouseholdResult<bool>> RemoveAsync(Guid userId, Guid id, Guid? memberId, CancellationToken ct) =>
        MutateAsync(userId, id, memberId is not null, async (h, actor, token) =>
        {
            var target = memberId is null ? actor : await store.MemberAsync(id, memberId.Value, token);
            if (target is null) return HouseholdResult<bool>.Fail(HouseholdError.NotFound);
            if (target.Role == HouseholdRole.Owner) return HouseholdResult<bool>.Fail(HouseholdError.Conflict);
            store.Remove(target); h.UpdatedAtUtc = Now; await store.SaveAsync(token);
            return HouseholdResult<bool>.Ok(true);
        }, ct);
    public Task<HouseholdResult<HouseholdView>> TransferAsync(Guid userId, Guid id, Guid memberId, string? version, CancellationToken ct)
    {
        if (!ValidVersion(version, out var expected) || memberId == Guid.Empty) return Task.FromResult(HouseholdResult<HouseholdView>.Fail(HouseholdError.InvalidInput));
        return MutateAsync(userId, id, true, async (h, actor, token) =>
        {
            if (!h.Version.SequenceEqual(expected)) return HouseholdResult<HouseholdView>.Fail(HouseholdError.Conflict);
            var target = await store.MemberAsync(id, memberId, token);
            if (target is null) return HouseholdResult<HouseholdView>.Fail(HouseholdError.NotFound);
            if (target.Id == actor.Id) return HouseholdResult<HouseholdView>.Fail(HouseholdError.InvalidInput);
            // Two saves within ONE transaction avoid the filtered unique Owner index during promotion.
            actor.Role = HouseholdRole.Member; await store.SaveAsync(token);
            target.Role = HouseholdRole.Owner; h.UpdatedAtUtc = Now;
            await store.SaveAsync(token); return HouseholdResult<HouseholdView>.Ok(View(h, HouseholdRole.Member));
        }, ct);
    }
    private async Task<HouseholdResult<T>> MutateAsync<T>(Guid userId, Guid id, bool ownerOnly,
        Func<Household, HouseholdMember, CancellationToken, Task<HouseholdResult<T>>> operation, CancellationToken ct)
    {
        try
        {
            await using var tx = await store.LockAsync(id, ct);
            var actor = await store.MembershipAsync(id, userId, ct);
            if (actor is null) return HouseholdResult<T>.Fail(HouseholdError.NotFound);
            if (ownerOnly && actor.Role != HouseholdRole.Owner) return HouseholdResult<T>.Fail(HouseholdError.Forbidden);
            var h = await store.FindAsync(id, ct);
            if (h is null) return HouseholdResult<T>.Fail(HouseholdError.NotFound);
            var result = await operation(h, actor, ct);
            if (result.Error == HouseholdError.None) await tx.CommitAsync(ct);
            return result;
        }
        catch (HouseholdConflictException) { return HouseholdResult<T>.Fail(HouseholdError.Conflict); }
    }
    private static string? CleanDescription(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
