namespace Evora.Domain.Auth;

public sealed class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Email { get; set; } = "";
    public string NormalizedEmail { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public Guid SecurityStamp { get; set; } = Guid.NewGuid();
    public DateTimeOffset CreatedAt { get; set; }
    public int FailedLoginCount { get; set; }
    public DateTimeOffset? LockoutUntil { get; set; }
    public string? AvatarKey { get; set; }
    public int? AvatarBytes { get; set; }
    public DateTimeOffset? AvatarUpdatedAt { get; set; }
    public byte[] Version { get; set; } = [];
}
