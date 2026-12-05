using Evora.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

if (args.Length != 1 || args[0] is not ("inspect" or "apply"))
{
    Console.Error.WriteLine("Usage: Evora.Database inspect|apply. Target is restricted to local Evora, port 14333.");
    return 2;
}
try
{
    var connection = AuthDatabaseTarget.Validate(Environment.GetEnvironmentVariable("ConnectionStrings__Evora"));
    Console.WriteLine("Verified target: local SQL Server port 14333, database Evora. Credentials withheld.");
    // CREATE DATABASE targets only the dedicated database. No writes to existing master/other databases.
    var server = new SqlConnectionStringBuilder(connection.ConnectionString) { InitialCatalog = "master" };
    await using (var sql = new SqlConnection(server.ConnectionString))
    {
        await sql.OpenAsync();
        await using var command = sql.CreateCommand(); command.CommandText = "SELECT DB_ID(N'Evora')";
        var exists = await command.ExecuteScalarAsync() is not DBNull;
        Console.WriteLine($"Evora database exists: {exists}");
        if (!exists)
        {
            if (args[0] == "inspect") return 0;
            command.CommandText = "CREATE DATABASE [Evora]"; await command.ExecuteNonQueryAsync();
            Console.WriteLine("Created only [Evora].");
        }
    }
    await using var db = new EvoraDbContext(new DbContextOptionsBuilder<EvoraDbContext>().UseSqlServer(connection.ConnectionString).Options);
    var defined = db.Database.GetMigrations().ToArray();
    var applied = (await db.Database.GetAppliedMigrationsAsync()).ToArray();
    var pending = (await db.Database.GetPendingMigrationsAsync()).ToArray();
    string[] reviewed = ["20261118131107_InitialAuth", "20261127112751_HouseholdManagement", "20261127134729_ShoppingLists", "20261130063735_HouseholdTasks", "20261202120143_FinanceCore", "20261202145157_FinanceSchedules", "20261205080756_UserProfileAvatar"];
    if (!defined.SequenceEqual(reviewed) || applied.Except(reviewed).Any() || !applied.SequenceEqual(reviewed.Take(applied.Length)))
        throw new InvalidOperationException("Only the explicitly reviewed migration chain is allowed.");
    if (db.Database.HasPendingModelChanges()) throw new InvalidOperationException("Model/snapshot mismatch must be reviewed before migration.");
    await db.Database.OpenConnectionAsync();
    await using (var proof = db.Database.GetDbConnection().CreateCommand())
    {
        proof.CommandText = "SELECT CASE WHEN DB_NAME() = N'Evora' THEN 1 ELSE 0 END";
        if (Convert.ToInt32(await proof.ExecuteScalarAsync()) != 1) throw new InvalidOperationException("Database identity mismatch.");
    }
    Console.WriteLine("Actual SQL connection and database identity verified; model/snapshot consistent.");
    Console.WriteLine($"Defined: {string.Join(',', defined)}; applied: {string.Join(',', applied)}; pending: {string.Join(',', pending)}");
    if (args[0] == "apply" && pending.Length > 0)
    {
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.CommandText = applied.Length == 0
            ? "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0 AND name <> '__EFMigrationsHistory'"
            : applied.Length == 1
                ? "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0 AND name IN ('Households','HouseholdMembers','HouseholdInvitations','ShoppingLists','ShoppingItems','HouseholdTasks','TaskCompletionHistory','FinanceSpaces','ExpenseCategories','Expenses','Incomes','Budgets','FinanceChanges','RecurringExpenses','PaymentReminders')"
                : applied.Length == 2
                    ? "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0 AND name IN ('ShoppingLists','ShoppingItems','HouseholdTasks','TaskCompletionHistory','FinanceSpaces','ExpenseCategories','Expenses','Incomes','Budgets','FinanceChanges','RecurringExpenses','PaymentReminders')"
                    : applied.Length == 3
                        ? "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0 AND name IN ('HouseholdTasks','TaskCompletionHistory','FinanceSpaces','ExpenseCategories','Expenses','Incomes','Budgets','FinanceChanges','RecurringExpenses','PaymentReminders')"
                        : applied.Length == 4
                            ? "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0 AND name IN ('FinanceSpaces','ExpenseCategories','Expenses','Incomes','Budgets','FinanceChanges','RecurringExpenses','PaymentReminders')"
                            : applied.Length == 5
                                ? "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0 AND name IN ('RecurringExpenses','PaymentReminders')"
                                : "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Users') AND name IN ('AvatarKey','AvatarBytes','AvatarUpdatedAt')";
        if (Convert.ToInt32(await command.ExecuteScalarAsync()) != 0)
            throw new InvalidOperationException("Migration refused: untracked target tables exist. Review ownership/schema manually.");
        var includeHouseholds = applied.Length >= 2;
        var includeShopping = applied.Length >= 3;
        var includeTasks = applied.Length >= 4;
        var includeFinance = applied.Length >= 5;
        var before = applied.Length > 0 ? await ExistingCounts(db, includeHouseholds, includeShopping, includeTasks, includeFinance) : null;
        await db.Database.MigrateAsync();
        if (before is not null)
        {
            var after = await ExistingCounts(db, includeHouseholds, includeShopping, includeTasks, includeFinance);
            Console.WriteLine($"Existing auth/household/shopping/task/finance row counts preserved: {before.SequenceEqual(after)}.");
            if (!before.SequenceEqual(after)) throw new InvalidOperationException("Existing counts changed; inspect concurrent activity without deleting data.");
        }
        Console.WriteLine("Reviewed pending migrations applied only to Evora; no other database/container was changed.");
    }
    Console.WriteLine($"Pending after operation: {(await db.Database.GetPendingMigrationsAsync()).Count()}");
    return 0;
}

catch (Exception error)
{
    // No provider exception payload, SQL parameters or connection strings in console output.
    Console.Error.WriteLine($"Database operation failed ({error.GetType().Name}). Target guard/SQL access/migration must be reviewed; credentials withheld.");
    return 1;
}

static async Task<long[]> ExistingCounts(EvoraDbContext db, bool households, bool shopping, bool tasks, bool finance)
{
    List<long> counts = [await db.Users.LongCountAsync(), await db.RefreshTokenSessions.LongCountAsync(), await db.PasswordResetTokens.LongCountAsync(), await db.AuthAuditEvents.LongCountAsync()];
    if (households) { counts.Add(await db.Households.LongCountAsync()); counts.Add(await db.HouseholdMembers.LongCountAsync()); counts.Add(await db.HouseholdInvitations.LongCountAsync()); }
    if (shopping) { counts.Add(await db.ShoppingLists.LongCountAsync()); counts.Add(await db.ShoppingItems.LongCountAsync()); }
    if (tasks) { counts.Add(await db.HouseholdTasks.LongCountAsync()); counts.Add(await db.TaskCompletionHistory.LongCountAsync()); }
    if (finance) { counts.Add(await db.FinanceSpaces.LongCountAsync()); counts.Add(await db.ExpenseCategories.LongCountAsync()); counts.Add(await db.Expenses.LongCountAsync()); counts.Add(await db.Incomes.LongCountAsync()); counts.Add(await db.Budgets.LongCountAsync()); counts.Add(await db.FinanceChanges.LongCountAsync()); }
    return counts.ToArray();
}
