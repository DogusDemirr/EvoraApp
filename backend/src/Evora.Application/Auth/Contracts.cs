using Evora.Domain.Auth;

namespace Evora.Application.Auth;

public enum AuthError { None, InvalidInput, DuplicateEmail, InvalidCredentials, InvalidToken, DeliveryUnavailable }
public sealed record AuthResult<T>(T? Value, AuthError Error)
{
    public static AuthResult<T> Ok(T value) => new(value, AuthError.None);
    public static AuthResult<T> Fail(AuthError error) => new(default, error);
}
public sealed record UserProfile(Guid Id, string Email, string DisplayName);
public sealed record TokenPair(string AccessToken, string RefreshToken, DateTimeOffset AccessTokenExpiresAt, UserProfile User)
{
    public override string ToString() => "TokenPair { secrets redacted }";
}
public sealed record ResetDelivery(string Token, DateTimeOffset ExpiresAt)
{
    public override string ToString() => "ResetDelivery { token redacted }";
}
public sealed record AuthPolicy(TimeSpan AccessLifetime, TimeSpan RefreshLifetime, TimeSpan ResetLifetime);

public interface IAuthTransaction : IAsyncDisposable { Task CommitAsync(CancellationToken cancellationToken); }
public interface IAuthStore
{
    Task<User?> FindUserByEmailAsync(string email, CancellationToken ct);
    Task<User?> FindUserAsync(Guid id, CancellationToken ct);
    Task<RefreshTokenSession?> FindSessionAsync(string hash, CancellationToken ct);
    Task<PasswordResetToken?> FindResetAsync(string hash, CancellationToken ct);
    Task<IAuthTransaction> LockUserAsync(Guid userId, CancellationToken ct);
    Task RevokeSessionsAsync(Guid userId, Guid? family, DateTimeOffset now, string reason, CancellationToken ct);
    Task ConsumeResetsAsync(Guid userId, DateTimeOffset now, CancellationToken ct);
    Task<bool> IsAccessActiveAsync(Guid userId, Guid familyId, Guid stamp, DateTimeOffset now, CancellationToken ct);
    void Add(User user);
    void Add(RefreshTokenSession session);
    void Add(PasswordResetToken reset);
    void Add(AuthAuditEvent audit);
    Task SaveAsync(CancellationToken ct);
}
public interface IPasswordService
{
    string Hash(User user, string password);
    bool Verify(User user, string password, out bool rehash);
    void VerifyDummy(string password);
}
public interface ITokenService
{
    string CreateOpaqueToken();
    string HashOpaqueToken(string token);
    string CreateAccessToken(User user, Guid familyId, DateTimeOffset now);
}
public interface IPasswordResetDelivery
{
    bool IsAvailable { get; }
    void Deliver(string normalizedEmail, ResetDelivery delivery);
}
public interface IAuthAuditLogger { void Write(AuthAuditEvent audit); }
public sealed class DuplicateEmailException : Exception;
