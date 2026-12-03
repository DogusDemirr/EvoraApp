using Evora.Application.Abstractions;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace Evora.API.Health;

public sealed class DatabaseHealthCheck(IServiceScopeFactory scopeFactory) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var probe = scope.ServiceProvider.GetRequiredService<IDatabaseProbe>();
            return await probe.CanConnectAsync(cancellationToken)
                ? HealthCheckResult.Healthy()
                : HealthCheckResult.Unhealthy("Database is unavailable.");
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            // Never expose connection strings or provider exceptions through public health responses.
            return HealthCheckResult.Unhealthy("Database is unavailable.");
        }
    }
}
