namespace Evora.Domain.Auth;

/// <summary>Allowlisted event metadata only: never email, password, token, or request payload.</summary>
public sealed class AuthAuditEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RequestId { get; set; }
    public Guid? UserId { get; set; }
    public Guid? FamilyId { get; set; }
    public string Kind { get; set; } = "";
    public DateTimeOffset OccurredAt { get; set; }
}
