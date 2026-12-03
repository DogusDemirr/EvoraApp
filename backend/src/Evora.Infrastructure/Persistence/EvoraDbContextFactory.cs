using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Evora.Infrastructure.Persistence;

public sealed class EvoraDbContextFactory : IDesignTimeDbContextFactory<EvoraDbContext>
{
    public EvoraDbContext CreateDbContext(string[] args)
    {
        var connection = AuthDatabaseTarget.Validate(Environment.GetEnvironmentVariable("ConnectionStrings__Evora"));
        return new(new DbContextOptionsBuilder<EvoraDbContext>().UseSqlServer(connection.ConnectionString).Options);
    }
}
