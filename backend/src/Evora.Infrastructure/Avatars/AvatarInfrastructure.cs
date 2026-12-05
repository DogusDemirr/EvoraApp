using Evora.Application.Avatars;
using Evora.Domain.Auth;
using Evora.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
namespace Evora.Infrastructure.Avatars;
public sealed class SqlAvatarStore(EvoraDbContext db) : IAvatarStore
{
    public async Task<IAvatarLease> LockAsync(Guid userId, CancellationToken ct)
    {
        var tx = await db.Database.BeginTransactionAsync(ct);
        try { var user = await db.Users.FromSqlInterpolated($"SELECT * FROM [Users] WITH (UPDLOCK,HOLDLOCK) WHERE [Id]={userId}").SingleOrDefaultAsync(ct); return new Lease(db,tx,user); }
        catch { await tx.DisposeAsync(); throw; }
    }
    private sealed class Lease(EvoraDbContext db, IDbContextTransaction tx, User? user) : IAvatarLease
    {
        public User? User => user;
        public async Task CommitAsync(CancellationToken ct) { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        public ValueTask DisposeAsync() => tx.DisposeAsync();
    }
}
public sealed class LocalAvatarFiles : IAvatarFiles
{
    public string Root { get; }
    private readonly ILogger<LocalAvatarFiles> log;
    public LocalAvatarFiles(IConfiguration config, IHostEnvironment env, ILogger<LocalAvatarFiles> log)
    {
        var configured = config["Avatars:StorageRoot"];
        if (configured is not null && !Path.IsPathFullyQualified(configured)) throw new InvalidOperationException("Avatar storage requires an absolute private path.");
        this.log = log; Root = Path.GetFullPath(configured ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"EVORA","private-avatars"));
        var directory = new DirectoryInfo(env.ContentRootPath); var forbidden = new List<string> { env.ContentRootPath, AppContext.BaseDirectory };
        while (directory is not null) { if (Directory.Exists(Path.Combine(directory.FullName,".git"))) { forbidden.Add(directory.FullName); break; } directory = directory.Parent; }
        if (forbidden.Any(path => Root.Equals(Path.GetFullPath(path),StringComparison.OrdinalIgnoreCase) || Root.StartsWith(Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))) throw new InvalidOperationException("Avatars storage must be private and outside the app/repository.");
    }
    private string FilePath(string key) => key.Length == 36 && key.EndsWith(".png",StringComparison.Ordinal) && Guid.TryParseExact(key[..32],"N",out _) ? Path.Combine(Root,key) : throw new InvalidOperationException("Invalid avatar storage key.");
    public async Task WriteAsync(string key, byte[] content, CancellationToken ct)
    {
        if (OperatingSystem.IsWindows()) Directory.CreateDirectory(Root); else Directory.CreateDirectory(Root,UnixFileMode.UserRead|UnixFileMode.UserWrite|UnixFileMode.UserExecute);
        await using var stream = new FileStream(FilePath(key),FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,FileOptions.Asynchronous);
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(FilePath(key),UnixFileMode.UserRead|UnixFileMode.UserWrite);
        await stream.WriteAsync(content,ct); await stream.FlushAsync(ct);
    }
    public async Task<byte[]> ReadAsync(string key,CancellationToken ct) { var path = FilePath(key); if (new FileInfo(path).Length > 2*1024*1024) throw new IOException("Invalid stored avatar size."); return await File.ReadAllBytesAsync(path,ct); }
    public void Retire(string key) { try { File.Delete(FilePath(key)); } catch (IOException) { log.LogWarning("Private avatar cleanup deferred to reconciliation."); } catch (UnauthorizedAccessException) { log.LogWarning("Private avatar cleanup deferred to reconciliation."); } }
}
public sealed class AvatarReconciler(IServiceScopeFactory scopes, LocalAvatarFiles files, ILogger<AvatarReconciler> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        try { while (await timer.WaitForNextTickAsync(stoppingToken)) {
            try {
                if (!Directory.Exists(files.Root)) continue;
                await using var scope = scopes.CreateAsyncScope();
                var keys = (await scope.ServiceProvider.GetRequiredService<EvoraDbContext>().Users.Where(u => u.AvatarKey != null).Select(u => u.AvatarKey!).ToListAsync(stoppingToken)).ToHashSet(StringComparer.Ordinal);
                foreach (var path in Directory.EnumerateFiles(files.Root,"*.png",SearchOption.TopDirectoryOnly)) { var key=Path.GetFileName(path); if (key.Length==36 && Guid.TryParseExact(key[..32],"N",out _) && !keys.Contains(key) && File.GetLastWriteTimeUtc(path) < DateTime.UtcNow.AddDays(-1)) files.Retire(key); }
            } catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Data.Common.DbException) { log.LogWarning("Avatar reconciliation unavailable; no file reference was exposed."); }
        } } catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }
}
public static class AvatarRegistration
{
    public static IServiceCollection AddAvatarServices(this IServiceCollection services, IHostEnvironment env)
    {
        services.AddSingleton(new AvatarPolicy(env.IsDevelopment())); services.AddScoped<IAvatarStore,SqlAvatarStore>(); services.AddScoped<AvatarService>();
        services.AddSingleton<IAvatarCodec,SkiaAvatarCodec>();
        if (env.IsDevelopment()) {
            services.AddSingleton<LocalAvatarFiles>(); services.AddSingleton<IAvatarFiles>(p => p.GetRequiredService<LocalAvatarFiles>());
            services.AddHostedService<AvatarReconciler>();
        } else services.AddSingleton<IAvatarFiles,DisabledAvatarFiles>();
        return services;
    }
}
internal sealed class DisabledAvatarFiles : IAvatarFiles
{
    public Task WriteAsync(string key, byte[] content, CancellationToken ct) => throw new AvatarException(503,"avatar.development_only");
    public Task<byte[]> ReadAsync(string key, CancellationToken ct) => throw new AvatarException(503,"avatar.development_only");
    public void Retire(string key) => throw new AvatarException(503,"avatar.development_only");
}
