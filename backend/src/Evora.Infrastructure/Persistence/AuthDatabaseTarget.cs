using Microsoft.Data.SqlClient;

namespace Evora.Infrastructure.Persistence;

/// <summary>Explicit safety boundary for local migration/test tools, not runtime connection rewriting.</summary>
public static class AuthDatabaseTarget
{
    public static SqlConnectionStringBuilder Validate(string? connection)
    {
        if (string.IsNullOrWhiteSpace(connection)) throw new InvalidOperationException("Set ConnectionStrings__Evora for the dedicated Evora database.");
        var builder = new SqlConnectionStringBuilder(connection);
        if (!string.Equals(builder.InitialCatalog, "Evora", StringComparison.Ordinal) ||
            !(string.Equals(builder.DataSource, "127.0.0.1,14333", StringComparison.OrdinalIgnoreCase) || string.Equals(builder.DataSource, "localhost,14333", StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException("Refusing operation: expected database Evora on local SQL Server port 14333. Connection values are not printed.");
        return builder;
    }
}
