using Evora.Application.Auth;
using Evora.Domain.Auth;
using Microsoft.Extensions.Logging;

namespace Evora.Infrastructure.Auth;

public sealed class SecurityAuditLogger(ILogger<SecurityAuditLogger> logger) : IAuthAuditLogger
{
    public void Write(AuthAuditEvent audit) => logger.LogInformation("Auth audit {Kind} user {UserId} family {FamilyId} request {RequestId}", audit.Kind, audit.UserId, audit.FamilyId, audit.RequestId);
}
