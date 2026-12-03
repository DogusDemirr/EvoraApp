using Evora.Application.Auth;

namespace Evora.Infrastructure.Auth;

/// <summary>Development-only, bounded memory inbox. Never writes raw tokens to logs or files.</summary>
public sealed class DevelopmentResetInbox(TimeProvider clock) : IPasswordResetDelivery
{
    private readonly Dictionary<string, ResetDelivery> entries = new(StringComparer.Ordinal);
    private readonly object gate = new();
    public bool IsAvailable => true;
    public void Deliver(string normalizedEmail, ResetDelivery delivery)
    {
        lock (gate)
        {
            foreach (var key in entries.Where(pair => pair.Value.ExpiresAt <= clock.GetUtcNow()).Select(pair => pair.Key).ToArray()) entries.Remove(key);
            if (entries.Count >= 128) entries.Remove(entries.OrderBy(pair => pair.Value.ExpiresAt).First().Key);
            entries[normalizedEmail] = delivery;
        }
    }
    public ResetDelivery? Take(string email)
    {
        lock (gate)
        {
            if (!entries.Remove(AuthValidation.NormalizeEmail(email), out var delivery) || delivery.ExpiresAt <= clock.GetUtcNow()) return null;
            return delivery;
        }
    }
}
public sealed class UnavailableResetDelivery : IPasswordResetDelivery
{
    public bool IsAvailable => false;
    public void Deliver(string normalizedEmail, ResetDelivery delivery) => throw new InvalidOperationException("Production reset delivery is not configured.");
}
