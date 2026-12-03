using Evora.Domain.Auth;

namespace Evora.Application.Auth;

public sealed class AuthService(IAuthStore store, IPasswordService passwords, ITokenService tokens,
    IPasswordResetDelivery delivery, AuthPolicy policy, TimeProvider clock)
{
    private DateTimeOffset Now => clock.GetUtcNow();
    private static UserProfile Profile(User user) => new(user.Id, user.Email, user.DisplayName);
    private void Audit(string kind, Guid requestId, Guid? userId = null, Guid? family = null)
    {
        var audit = new AuthAuditEvent { Kind = kind, RequestId = requestId, UserId = userId, FamilyId = family, OccurredAt = Now };
        store.Add(audit);
    }

    public async Task<AuthResult<UserProfile>> RegisterAsync(string? email, string? password, string? name, Guid requestId, CancellationToken ct)
    {
        if (!AuthValidation.Email(email) || !AuthValidation.Password(password) || string.IsNullOrWhiteSpace(name) || name.Trim().Length is < 2 or > 100)
            return AuthResult<UserProfile>.Fail(AuthError.InvalidInput);
        var normalized = AuthValidation.NormalizeEmail(email!);
        if (await store.FindUserByEmailAsync(normalized, ct) is not null)
        {
            Audit("register_duplicate", requestId); await store.SaveAsync(ct);
            return AuthResult<UserProfile>.Fail(AuthError.DuplicateEmail);
        }
        var user = new User { Email = email!.Trim(), NormalizedEmail = normalized, DisplayName = name.Trim(), CreatedAt = Now };
        user.PasswordHash = passwords.Hash(user, password!);
        store.Add(user); Audit("register_success", requestId, user.Id);
        try { await store.SaveAsync(ct); }
        catch (DuplicateEmailException)
        {
            Audit("register_duplicate", requestId); await store.SaveAsync(ct);
            return AuthResult<UserProfile>.Fail(AuthError.DuplicateEmail);
        }
        return AuthResult<UserProfile>.Ok(Profile(user));
    }

    public async Task<AuthResult<TokenPair>> LoginAsync(string? email, string? password, Guid requestId, CancellationToken ct)
    {
        if (!AuthValidation.Email(email) || password is not { Length: > 0 and <= 128 })
            return AuthResult<TokenPair>.Fail(AuthError.InvalidCredentials);
        var found = await store.FindUserByEmailAsync(AuthValidation.NormalizeEmail(email!), ct);
        if (found is null)
        {
            passwords.VerifyDummy(password); Audit("login_failed", requestId); await store.SaveAsync(ct);
            return AuthResult<TokenPair>.Fail(AuthError.InvalidCredentials);
        }
        await using var transaction = await store.LockUserAsync(found.Id, ct);
        var user = (await store.FindUserAsync(found.Id, ct))!;
        if (user.LockoutUntil > Now)
        {
            passwords.VerifyDummy(password); Audit("login_locked", requestId, user.Id);
            await store.SaveAsync(ct); await transaction.CommitAsync(ct);
            return AuthResult<TokenPair>.Fail(AuthError.InvalidCredentials);
        }
        if (!passwords.Verify(user, password, out var rehash))
        {
            user.FailedLoginCount++;
            if (user.FailedLoginCount >= 5) { user.LockoutUntil = Now.AddMinutes(5); user.FailedLoginCount = 0; }
            Audit("login_failed", requestId, user.Id); await store.SaveAsync(ct); await transaction.CommitAsync(ct);
            return AuthResult<TokenPair>.Fail(AuthError.InvalidCredentials);
        }
        if (rehash) user.PasswordHash = passwords.Hash(user, password);
        user.FailedLoginCount = 0; user.LockoutUntil = null;
        var raw = tokens.CreateOpaqueToken(); var family = Guid.NewGuid();
        store.Add(new RefreshTokenSession { UserId = user.Id, FamilyId = family, TokenHash = tokens.HashOpaqueToken(raw), CreatedAt = Now, ExpiresAt = Now + policy.RefreshLifetime });
        Audit("login_success", requestId, user.Id, family);
        await store.SaveAsync(ct); await transaction.CommitAsync(ct);
        return AuthResult<TokenPair>.Ok(new(tokens.CreateAccessToken(user, family, Now), raw, Now + policy.AccessLifetime, Profile(user)));
    }

    public async Task<AuthResult<TokenPair>> RefreshAsync(string? raw, Guid requestId, CancellationToken ct)
    {
        if (!AuthValidation.Token(raw)) return AuthResult<TokenPair>.Fail(AuthError.InvalidToken);
        var hash = tokens.HashOpaqueToken(raw!);
        var found = await store.FindSessionAsync(hash, ct);
        if (found is null) { Audit("refresh_invalid", requestId); await store.SaveAsync(ct); return AuthResult<TokenPair>.Fail(AuthError.InvalidToken); }
        await using var transaction = await store.LockUserAsync(found.UserId, ct);
        var session = (await store.FindSessionAsync(hash, ct))!;
        if (session.ConsumedAt is not null || session.RevokedAt is not null)
        {
            await store.RevokeSessionsAsync(session.UserId, session.FamilyId, Now, "replay", ct);
            Audit("refresh_replay_family_revoked", requestId, session.UserId, session.FamilyId);
            await store.SaveAsync(ct); await transaction.CommitAsync(ct);
            return AuthResult<TokenPair>.Fail(AuthError.InvalidToken);
        }
        if (session.ExpiresAt <= Now)
        {
            Audit("refresh_expired", requestId, session.UserId, session.FamilyId);
            await store.SaveAsync(ct); await transaction.CommitAsync(ct);
            return AuthResult<TokenPair>.Fail(AuthError.InvalidToken);
        }
        var user = (await store.FindUserAsync(session.UserId, ct))!;
        var nextRaw = tokens.CreateOpaqueToken();
        var next = new RefreshTokenSession { UserId = user.Id, FamilyId = session.FamilyId, TokenHash = tokens.HashOpaqueToken(nextRaw), CreatedAt = Now, ExpiresAt = session.ExpiresAt };
        session.ConsumedAt = Now; session.ReplacedById = next.Id;
        store.Add(next); Audit("refresh_rotated", requestId, user.Id, session.FamilyId);
        await store.SaveAsync(ct); await transaction.CommitAsync(ct);
        return AuthResult<TokenPair>.Ok(new(tokens.CreateAccessToken(user, session.FamilyId, Now), nextRaw, Now + policy.AccessLifetime, Profile(user)));
    }

    public async Task LogoutAsync(string? raw, Guid requestId, CancellationToken ct)
    {
        if (!AuthValidation.Token(raw)) return;
        var found = await store.FindSessionAsync(tokens.HashOpaqueToken(raw!), ct);
        if (found is null) return;
        await using var transaction = await store.LockUserAsync(found.UserId, ct);
        await store.RevokeSessionsAsync(found.UserId, found.FamilyId, Now, "logout", ct);
        Audit("logout_family_revoked", requestId, found.UserId, found.FamilyId);
        await store.SaveAsync(ct); await transaction.CommitAsync(ct);
    }

    public async Task<AuthError> ForgotPasswordAsync(string? email, Guid requestId, CancellationToken ct)
    {
        if (!AuthValidation.Email(email)) return AuthError.InvalidInput;
        if (!delivery.IsAvailable)
        {
            Audit("reset_delivery_unavailable", requestId); await store.SaveAsync(ct); return AuthError.DeliveryUnavailable;
        }
        var user = await store.FindUserByEmailAsync(AuthValidation.NormalizeEmail(email!), ct);
        var raw = tokens.CreateOpaqueToken(); // same crypto work for unknown addresses
        if (user is null)
        {
            _ = tokens.HashOpaqueToken(raw); Audit("reset_requested", requestId); await store.SaveAsync(ct); return AuthError.None;
        }
        await using (var transaction = await store.LockUserAsync(user.Id, ct))
        {
            await store.ConsumeResetsAsync(user.Id, Now, ct);
            store.Add(new PasswordResetToken { UserId = user.Id, TokenHash = tokens.HashOpaqueToken(raw), CreatedAt = Now, ExpiresAt = Now + policy.ResetLifetime });
            Audit("reset_requested", requestId, user.Id); await store.SaveAsync(ct); await transaction.CommitAsync(ct);
        }
        delivery.Deliver(user.NormalizedEmail, new(raw, Now + policy.ResetLifetime));
        return AuthError.None;
    }

    public async Task<AuthError> ResetPasswordAsync(string? raw, string? password, Guid requestId, CancellationToken ct)
    {
        if (!AuthValidation.Token(raw) || !AuthValidation.Password(password)) return AuthError.InvalidInput;
        var hash = tokens.HashOpaqueToken(raw!);
        var found = await store.FindResetAsync(hash, ct);
        if (found is null) { Audit("reset_invalid", requestId); await store.SaveAsync(ct); return AuthError.InvalidToken; }
        await using var transaction = await store.LockUserAsync(found.UserId, ct);
        var reset = (await store.FindResetAsync(hash, ct))!;
        if (reset.ConsumedAt is not null || reset.ExpiresAt <= Now)
        {
            Audit("reset_invalid", requestId, reset.UserId); await store.SaveAsync(ct); await transaction.CommitAsync(ct); return AuthError.InvalidToken;
        }
        var user = (await store.FindUserAsync(reset.UserId, ct))!;
        user.PasswordHash = passwords.Hash(user, password!); user.SecurityStamp = Guid.NewGuid();
        user.FailedLoginCount = 0; user.LockoutUntil = null;
        await store.ConsumeResetsAsync(user.Id, Now, ct);
        await store.RevokeSessionsAsync(user.Id, null, Now, "password_reset", ct);
        Audit("password_reset_success", requestId, user.Id);
        await store.SaveAsync(ct); await transaction.CommitAsync(ct); return AuthError.None;
    }

    public async Task<UserProfile?> GetProfileAsync(Guid userId, CancellationToken ct) =>
        await store.FindUserAsync(userId, ct) is { } user ? Profile(user) : null;
    public Task<bool> ValidateAccessAsync(Guid userId, Guid familyId, Guid stamp, CancellationToken ct) =>
        store.IsAccessActiveAsync(userId, familyId, stamp, Now, ct);
}
