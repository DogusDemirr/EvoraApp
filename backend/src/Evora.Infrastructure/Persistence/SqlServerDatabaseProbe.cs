using Evora.Application.Abstractions;
using Microsoft.EntityFrameworkCore;

namespace Evora.Infrastructure.Persistence;

public sealed class SqlServerDatabaseProbe(EvoraDbContext dbContext) : IDatabaseProbe
{
    public Task<bool> CanConnectAsync(CancellationToken cancellationToken) =>
        dbContext.Database.CanConnectAsync(cancellationToken);
}
