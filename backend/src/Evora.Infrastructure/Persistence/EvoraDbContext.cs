using Microsoft.EntityFrameworkCore;
using Evora.Domain.Auth;
using Evora.Domain.Households;
using Evora.Domain.Shopping;
using Evora.Domain.Tasks;
using Evora.Domain.Finance;

namespace Evora.Infrastructure.Persistence;

public sealed class EvoraDbContext(DbContextOptions<EvoraDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<RefreshTokenSession> RefreshTokenSessions => Set<RefreshTokenSession>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<AuthAuditEvent> AuthAuditEvents => Set<AuthAuditEvent>();
    public DbSet<Household> Households => Set<Household>();
    public DbSet<HouseholdMember> HouseholdMembers => Set<HouseholdMember>();
    public DbSet<HouseholdInvitation> HouseholdInvitations => Set<HouseholdInvitation>();
    public DbSet<ShoppingList> ShoppingLists => Set<ShoppingList>();
    public DbSet<ShoppingItem> ShoppingItems => Set<ShoppingItem>();
    public DbSet<HouseholdTask> HouseholdTasks => Set<HouseholdTask>();
    public DbSet<TaskCompletionHistory> TaskCompletionHistory => Set<TaskCompletionHistory>();
    public DbSet<FinanceSpace> FinanceSpaces => Set<FinanceSpace>();
    public DbSet<ExpenseCategory> ExpenseCategories => Set<ExpenseCategory>();
    public DbSet<Expense> Expenses => Set<Expense>();
    public DbSet<Income> Incomes => Set<Income>();
    public DbSet<Budget> Budgets => Set<Budget>();
    public DbSet<FinanceChange> FinanceChanges => Set<FinanceChange>();
    public DbSet<RecurringExpense> RecurringExpenses => Set<RecurringExpense>();
    public DbSet<PaymentReminder> PaymentReminders => Set<PaymentReminder>();
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(EvoraDbContext).Assembly);
        base.OnModelCreating(modelBuilder);
    }
}
