using Evora.Application.Auth;
using Evora.Domain.Auth;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Evora.Infrastructure.Persistence;

public sealed class SqlAuthStore(EvoraDbContext db, IAuthAuditLogger logger) : IAuthStore
{
    private readonly List<AuthAuditEvent> pendingAudit = [];
    private IQueryable<T> Query<T>() where T : class => db.Database.CurrentTransaction is null ? db.Set<T>().AsNoTracking() : db.Set<T>();
    public Task<User?> FindUserByEmailAsync(string email, CancellationToken ct) => db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.NormalizedEmail == email, ct);
    public Task<User?> FindUserAsync(Guid id, CancellationToken ct) => Query<User>().SingleOrDefaultAsync(x => x.Id == id, ct);
    public Task<RefreshTokenSession?> FindSessionAsync(string hash, CancellationToken ct) => Query<RefreshTokenSession>().SingleOrDefaultAsync(x => x.TokenHash == hash, ct);
    public Task<PasswordResetToken?> FindResetAsync(string hash, CancellationToken ct) => Query<PasswordResetToken>().SingleOrDefaultAsync(x => x.TokenHash == hash, ct);
    public async Task<IAuthTransaction> LockUserAsync(Guid userId, CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var resource = $"Evora.Auth.User.{userId:N}";
            await db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r = sys.sp_getapplock @Resource={resource}, @LockMode=N'Exclusive', @LockOwner=N'Transaction', @LockTimeout=4000; IF @r < 0 THROW 51000, 'Auth lock unavailable', 1;", ct);
            return new AuthTransaction(transaction, this);
        }
        catch { await transaction.DisposeAsync(); throw; }
    }
    public Task RevokeSessionsAsync(Guid userId, Guid? family, DateTimeOffset now, string reason, CancellationToken ct) =>
        db.RefreshTokenSessions.Where(x => x.UserId == userId && (family == null || x.FamilyId == family) && x.RevokedAt == null)
            .ExecuteUpdateAsync(update => update.SetProperty(x => x.RevokedAt, now).SetProperty(x => x.RevocationReason, reason), ct);
    public Task ConsumeResetsAsync(Guid userId, DateTimeOffset now, CancellationToken ct) =>
        db.PasswordResetTokens.Where(x => x.UserId == userId && x.ConsumedAt == null).ExecuteUpdateAsync(update => update.SetProperty(x => x.ConsumedAt, now), ct);
    public Task<bool> IsAccessActiveAsync(Guid userId, Guid familyId, Guid stamp, DateTimeOffset now, CancellationToken ct) =>
        db.Users.AnyAsync(user => user.Id == userId && user.SecurityStamp == stamp && db.RefreshTokenSessions.Any(session => session.UserId == userId && session.FamilyId == familyId && session.RevokedAt == null && session.ConsumedAt == null && session.ExpiresAt > now), ct);
    public void Add(User user) => db.Users.Add(user);
    public void Add(RefreshTokenSession session) => db.RefreshTokenSessions.Add(session);
    public void Add(PasswordResetToken reset) => db.PasswordResetTokens.Add(reset);
    public void Add(AuthAuditEvent audit) { db.AuthAuditEvents.Add(audit); pendingAudit.Add(audit); }
    public async Task SaveAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException error) when (error.InnerException is SqlException { Number: 2601 or 2627 } && db.ChangeTracker.Entries<User>().Any(entry => entry.State == EntityState.Added))
        { pendingAudit.Clear(); db.ChangeTracker.Clear(); throw new DuplicateEmailException(); }
        if (db.Database.CurrentTransaction is null) FlushAudit();
    }
    private void FlushAudit() { foreach (var audit in pendingAudit) logger.Write(audit); pendingAudit.Clear(); }
    private sealed class AuthTransaction(IDbContextTransaction transaction, SqlAuthStore owner) : IAuthTransaction
    {
        public async Task CommitAsync(CancellationToken ct) { await transaction.CommitAsync(ct); owner.FlushAudit(); }
        public async ValueTask DisposeAsync() { await transaction.DisposeAsync(); owner.pendingAudit.Clear(); }
    }
}
