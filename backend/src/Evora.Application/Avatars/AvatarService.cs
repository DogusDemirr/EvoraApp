using Evora.Domain.Auth;
namespace Evora.Application.Avatars;
public sealed class AvatarException(int status, string code) : Exception("Avatar operation failed") { public int Status { get; } = status; public string Code { get; } = code; }
public sealed record AvatarPolicy(bool Enabled) { public const int MaxBytes = 5 * 1024 * 1024; }
public interface IAvatarLease : IAsyncDisposable { User? User { get; } Task CommitAsync(CancellationToken ct); }
public interface IAvatarStore { Task<IAvatarLease> LockAsync(Guid userId, CancellationToken ct); }
public interface IAvatarCodec { byte[] Sanitize(byte[] content, string extension, string mime); }
public interface IAvatarFiles { Task WriteAsync(string key, byte[] content, CancellationToken ct); Task<byte[]> ReadAsync(string key, CancellationToken ct); void Retire(string key); }
public sealed class AvatarService(IAvatarStore store, IAvatarCodec codec, IAvatarFiles files, AvatarPolicy policy, TimeProvider clock)
{
    private void Enabled() { if (!policy.Enabled) throw new AvatarException(503, "avatar.development_only"); }
    public async Task UploadAsync(Guid userId, byte[] content, string extension, string mime, CancellationToken ct)
    {
        Enabled(); if (content.Length > AvatarPolicy.MaxBytes) throw new AvatarException(413, "avatar.too_large");
        if (content.Length == 0) throw new AvatarException(400, "avatar.invalid_image");
        var sanitized = codec.Sanitize(content, extension, mime);
        await using var lease = await store.LockAsync(userId, ct); var user = lease.User ?? throw new AvatarException(401, "avatar.unauthorized");
        var key = Guid.NewGuid().ToString("N") + ".png"; var old = user.AvatarKey;
        await files.WriteAsync(key, sanitized, ct); user.AvatarKey = key; user.AvatarBytes = sanitized.Length; user.AvatarUpdatedAt = clock.GetUtcNow(); await lease.CommitAsync(ct);
        // A commit error can have an unknown outcome. Reconciliation checks SQL
        // references before retiring an orphan; never delete a possibly committed key.
        if (old is not null) files.Retire(old);
    }
    public async Task<byte[]> ReadAsync(Guid userId, CancellationToken ct)
    {
        Enabled(); await using var lease = await store.LockAsync(userId, ct); var user = lease.User ?? throw new AvatarException(401, "avatar.unauthorized");
        if (user.AvatarKey is null) throw new AvatarException(404, "avatar.not_found");
        try { var data = await files.ReadAsync(user.AvatarKey, ct); await lease.CommitAsync(ct); return data; }
        catch (FileNotFoundException) { throw new AvatarException(404, "avatar.not_found"); }
    }
    public async Task RemoveAsync(Guid userId, CancellationToken ct)
    {
        Enabled(); await using var lease = await store.LockAsync(userId, ct); var user = lease.User ?? throw new AvatarException(401, "avatar.unauthorized"); var old = user.AvatarKey;
        user.AvatarKey = null; user.AvatarBytes = null; user.AvatarUpdatedAt = null; await lease.CommitAsync(ct); if (old is not null) files.Retire(old);
    }
}
