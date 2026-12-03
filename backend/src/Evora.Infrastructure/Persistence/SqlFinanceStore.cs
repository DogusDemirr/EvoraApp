using Evora.Application.Finance;
using Evora.Application.Households;
using Evora.Domain.Finance;
using Evora.Domain.Households;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Evora.Infrastructure.Persistence;

public sealed class SqlFinanceStore(EvoraDbContext db) : IFinanceStore
{
    public async Task<IHouseholdTransaction> BeginAsync(Guid user, Guid? household, bool write, CancellationToken ct)
        => await Begin(user, household, write, System.Data.IsolationLevel.ReadCommitted, ct);
    public async Task<IHouseholdTransaction> BeginReportAsync(Guid user, Guid? household, CancellationToken ct)
        => await Begin(user, household, false, System.Data.IsolationLevel.Serializable, ct);
    private async Task<IHouseholdTransaction> Begin(Guid user, Guid? household, bool write, System.Data.IsolationLevel isolation, CancellationToken ct)
    {
        db.ChangeTracker.Clear(); var tx = await db.Database.BeginTransactionAsync(isolation, ct);
        try
        {
            var resource = household is { } h ? $"Evora.Household.{h:N}" : $"Evora.Finance.User.{user:N}";
            var mode = write ? "Exclusive" : "Shared";
            await db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource={resource}, @LockMode={mode}, @LockOwner=N'Transaction', @LockTimeout=4000; IF @r<0 THROW 51004, 'Finance lock unavailable', 1;", ct);
            return new Transaction(tx);
        }
        catch (SqlException e) when (e.Number is 51004 or 1205) { await tx.DisposeAsync(); throw new FinanceConflictException(); }
        catch { await tx.DisposeAsync(); throw; }
    }
    public Task<bool> UserExistsAsync(Guid user, CancellationToken ct) => db.Users.AnyAsync(u => u.Id == user, ct);
    public Task<HouseholdMember?> MemberAsync(Guid household, Guid user, CancellationToken ct) => db.HouseholdMembers.SingleOrDefaultAsync(m => m.HouseholdId == household && m.UserId == user, ct);
    public Task<FinanceSpace?> SpaceAsync(Guid user, Guid? household, CancellationToken ct) => household is { } h
        ? db.FinanceSpaces.SingleOrDefaultAsync(s => s.HouseholdId == h && s.UserId == null, ct)
        : db.FinanceSpaces.SingleOrDefaultAsync(s => s.UserId == user && s.HouseholdId == null, ct);
    public async Task<bool> HasRecordsAsync(Guid space, CancellationToken ct) => await db.Expenses.AnyAsync(x => x.SpaceId == space, ct) ||
        await db.Incomes.AnyAsync(x => x.SpaceId == space, ct) || await db.Budgets.AnyAsync(x => x.SpaceId == space, ct) ||
        await db.RecurringExpenses.AnyAsync(x => x.SpaceId == space, ct);
    public async Task<FinanceSpace> UpdateSpaceAsync(FinanceSpace space, string currency, string timeZone, DateTimeOffset now, CancellationToken ct)
    {
        // Currency participates in a principal key. Update only an unused space,
        // using an explicit version predicate, then reload its tracked identity.
        var id = space.Id; var version = space.Version; var revision = checked(space.Revision + 1);
        db.Entry(space).State = EntityState.Detached;
        var affected = await db.FinanceSpaces.Where(s => s.Id == id && s.Version == version).ExecuteUpdateAsync(set => set
            .SetProperty(s => s.CurrencyCode, currency).SetProperty(s => s.ReportTimeZone, timeZone)
            .SetProperty(s => s.UpdatedAtUtc, now).SetProperty(s => s.Revision, revision), ct);
        if (affected != 1) throw new FinanceConflictException();
        return await db.FinanceSpaces.SingleAsync(s => s.Id == id, ct);
    }
    public Task<T?> FindAsync<T>(Guid space, Guid id, CancellationToken ct) where T : class, IFinanceRow =>
        db.Set<T>().SingleOrDefaultAsync(r => EF.Property<Guid>(r, "SpaceId") == space && EF.Property<Guid>(r, "Id") == id, ct);
    public Task<T?> RequestAsync<T>(Guid space, Guid user, Guid request, CancellationToken ct) where T : class, IFinanceRequestRow =>
        db.Set<T>().SingleOrDefaultAsync(r => EF.Property<Guid>(r, "SpaceId") == space && EF.Property<Guid>(r, "CreatedByUserId") == user && EF.Property<Guid>(r, "ClientRequestId") == request, ct);
    public async Task<FinancePage<T>> PageAsync<T>(Guid space, FinanceFilter f, CancellationToken ct) where T : class, IFinanceRow
    {
        IQueryable<T> query = db.Set<T>().AsNoTracking().Where(r => EF.Property<Guid>(r, "SpaceId") == space);
        if (typeof(T) == typeof(ExpenseCategory))
        { if (!f.IncludeInactive) query = query.Where(r => !EF.Property<bool>(r, "IsArchived")); }
        else
        {
            var date = typeof(T) == typeof(Expense) ? "OccurredOn" : typeof(T) == typeof(Income) ? "ReceivedOn" : "PeriodStart";
            if (f.FromDate is { } from) query = query.Where(r => EF.Property<DateOnly>(r, date) >= from);
            if (f.ToDateExclusive is { } to) query = query.Where(r => EF.Property<DateOnly>(r, date) < to);
            if (typeof(T) == typeof(Budget))
            {
                if (!f.IncludeInactive) query = query.Where(r => EF.Property<bool>(r, "IsActive"));
                if (f.CategoryId is { } category) query = query.Where(r => EF.Property<Guid?>(r, "CategoryId") == category);
            }
            else
            {
                if (f.Status is { } status) query = query.Where(r => EF.Property<FinanceState>(r, "Status") == status);
                else if (!f.IncludeInactive) query = query.Where(r => EF.Property<FinanceState>(r, "Status") != FinanceState.Voided);
                if (f.CategoryId is { } category) query = query.Where(r => EF.Property<Guid>(r, "CategoryId") == category);
            }
        }
        var count = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(r => EF.Property<DateTimeOffset>(r, "CreatedAtUtc")).ThenBy(r => EF.Property<Guid>(r, "Id"))
            .Skip((f.Page - 1) * f.PageSize).Take(f.PageSize).ToArrayAsync(ct);
        return new(rows, f.Page, f.PageSize, count);
    }
    public async Task<FinancePage<FinanceChangeView>> HistoryAsync(Guid space, string type, Guid id, FinanceFilter f, CancellationToken ct)
    {
        var q = db.FinanceChanges.AsNoTracking().Where(c => c.SpaceId == space && c.EntityType == type && c.EntityId == id);
        var count = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(c => c.Revision).ThenBy(c => c.Id).Skip((f.Page - 1) * f.PageSize).Take(f.PageSize)
            .Select(c => new FinanceChangeView(c.Id, c.EntityType, c.EntityId, c.Revision, c.ActorUserId, c.Action, c.AtUtc, c.CorrelationId, c.BeforeJson, c.AfterJson)).ToArrayAsync(ct);
        return new(rows, f.Page, f.PageSize, count);
    }
    public async Task<decimal> RefundsAsync(Guid space, Guid original, Guid? excluding, CancellationToken ct) => await db.Expenses
        .Where(e => e.SpaceId == space && e.RefundOfExpenseId == original && e.Id != excluding && e.Status != FinanceState.Voided)
        .SumAsync(e => (decimal?)e.Amount, ct) ?? 0m;
    public Task<bool> HasRefundsAsync(Guid space, Guid original, CancellationToken ct) => db.Expenses.AnyAsync(e => e.SpaceId == space && e.RefundOfExpenseId == original && e.Status != FinanceState.Voided, ct);
    public void Add<T>(T row) where T : class => db.Set<T>().Add(row);
    public async Task<FinancePage<RecurringExpense>> SchedulesAsync(Guid space, ScheduleFilter f, CancellationToken ct)
    {
        var q = db.RecurringExpenses.AsNoTracking().Where(x => x.SpaceId == space);
        if (f.Status is not null) { var state = Enum.Parse<ScheduleState>(f.Status); q = q.Where(x => x.State == state); }
        var count = await q.CountAsync(ct);
        return new(await q.OrderByDescending(x => x.CreatedAtUtc).ThenBy(x => x.Id).Skip((f.Page - 1) * f.PageSize).Take(f.PageSize).ToArrayAsync(ct), f.Page, f.PageSize, count);
    }
    public async Task<FinancePage<PaymentReminder>> RemindersAsync(Guid space, ScheduleFilter f, CancellationToken ct)
    {
        var q = db.PaymentReminders.AsNoTracking().Where(x => x.SpaceId == space);
        if (f.ScheduleId is { } schedule) q = q.Where(x => x.ScheduleId == schedule);
        if (f.FromDate is { } from) q = q.Where(x => x.DueOn >= from);
        if (f.ToDateExclusive is { } to) q = q.Where(x => x.DueOn < to);
        if (f.Status is not null) { var status = Enum.Parse<ReminderState>(f.Status); q = q.Where(x => x.Status == status); }
        var count = await q.CountAsync(ct);
        return new(await q.OrderBy(x => x.DueOn).ThenBy(x => x.Id).Skip((f.Page - 1) * f.PageSize).Take(f.PageSize).ToArrayAsync(ct), f.Page, f.PageSize, count);
    }
    public Task<PaymentReminder[]> OccurrencesAsync(Guid space, Guid schedule, DateOnly from, DateOnly to, CancellationToken ct) =>
        db.PaymentReminders.Where(x => x.SpaceId == space && x.ScheduleId == schedule && x.OccurrenceDate >= from && x.OccurrenceDate < to).ToArrayAsync(ct);
    public Task<PaymentReminder[]> PendingAsync(Guid space, Guid schedule, CancellationToken ct) =>
        db.PaymentReminders.Where(x => x.SpaceId == space && x.ScheduleId == schedule && x.Status == ReminderState.Pending).ToArrayAsync(ct);
    public async Task SaveAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new FinanceConflictException(); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 1205 or 2601 or 2627 or 547 }) { throw new FinanceConflictException(); }
    }
    private sealed class Transaction(IDbContextTransaction tx) : IHouseholdTransaction
    {
        public Task CommitAsync(CancellationToken ct) => tx.CommitAsync(ct);
        public ValueTask DisposeAsync() => tx.DisposeAsync();
    }
}
