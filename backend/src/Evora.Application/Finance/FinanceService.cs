using System.Text.Json;
using Evora.Domain.Finance;
using Evora.Domain.Households;

namespace Evora.Application.Finance;

public sealed partial class FinanceService(IFinanceStore store, TimeProvider clock, IFinanceRequestContext request)
{
    private DateTimeOffset Now => clock.GetUtcNow().ToUniversalTime();
    private static FinanceResult<T> Bad<T>(string? code = null) => FinanceResult<T>.Fail(FinanceError.InvalidInput, code);
    private static FinanceResult<T> Missing<T>() => FinanceResult<T>.Fail(FinanceError.NotFound);
    private static FinanceResult<T> Denied<T>() => FinanceResult<T>.Fail(FinanceError.Forbidden);
    private static FinanceResult<T> Conflict<T>(string? code = null) => FinanceResult<T>.Fail(FinanceError.Conflict, code);
    private async Task<FinanceResult<T>> Authorized<T>(Guid user, Guid? household, bool write, Func<bool, Task<FinanceResult<T>>> action, CancellationToken ct, bool report = false)
    {
        if (user == Guid.Empty || household == Guid.Empty) return Missing<T>();
        try
        {
            await using var tx = report ? await store.BeginReportAsync(user, household, ct) : await store.BeginAsync(user, household, write, ct);
            var owner = true;
            if (household is { } h)
            {
                var member = await store.MemberAsync(h, user, ct);
                if (member is null) return Missing<T>();
                owner = member.Role == HouseholdRole.Owner;
            }
            else if (!await store.UserExistsAsync(user, ct)) return Missing<T>();
            var result = await action(owner);
            if (result.Error == FinanceError.None) await tx.CommitAsync(ct);
            return result;
        }
        catch (FinanceConflictException) { return Conflict<T>(); }
    }
    private Task<FinanceResult<T>> Scoped<T>(Guid user, Guid? household, bool write, Func<FinanceSpace, bool, Task<FinanceResult<T>>> action, CancellationToken ct, bool report = false) =>
        Authorized(user, household, write, async owner =>
        {
            var space = await store.SpaceAsync(user, household, ct);
            return space is null ? FinanceResult<T>.Fail(FinanceError.NotFound, "finance.space_not_configured") : await action(space, owner);
        }, ct, report);
    public static SpaceView View(FinanceSpace s) => new(s.Id, s.HouseholdId, s.UserId, s.CurrencyCode, s.ReportTimeZone, s.CreatedByUserId, s.CreatedAtUtc, s.UpdatedAtUtc, s.Revision, Convert.ToBase64String(s.Version));
    public object View(IFinanceRow r) => r switch
    {
        RecurringExpense s => ScheduleViewOf(s),
        PaymentReminder p => ReminderViewOf(p),
        Expense e => new ExpenseView(e.Id, e.SpaceId, e.CategoryId, FinanceRules.Amount(e.Amount, e.CurrencyCode), e.CurrencyCode, e.OccurredOn, e.Kind.ToString(), e.RefundOfExpenseId, e.Status.ToString(), e.Description, e.CreatedByUserId, e.CreatedAtUtc, e.UpdatedAtUtc, e.Revision, Convert.ToBase64String(e.Version)),
        Income i => new IncomeView(i.Id, i.SpaceId, FinanceRules.Amount(i.Amount, i.CurrencyCode), i.CurrencyCode, i.ReceivedOn, i.Status.ToString(), i.SourceLabel, i.CreatedByUserId, i.CreatedAtUtc, i.UpdatedAtUtc, i.Revision, Convert.ToBase64String(i.Version)),
        Budget b => new BudgetView(b.Id, b.SpaceId, b.CategoryId, FinanceRules.Amount(b.Amount, b.CurrencyCode), b.CurrencyCode, b.PeriodStart, b.PeriodEndExclusive, b.IsActive, b.CreatedByUserId, b.CreatedAtUtc, b.UpdatedAtUtc, b.Revision, Convert.ToBase64String(b.Version)),
        ExpenseCategory c => new CategoryView(c.Id, c.SpaceId, c.Code, c.Name, c.IsArchived, c.CreatedByUserId, c.CreatedAtUtc, c.UpdatedAtUtc, c.Revision, Convert.ToBase64String(c.Version)),
        _ => throw new InvalidOperationException("Unsupported finance resource.")
    };
    private void Change(Guid space, string type, Guid id, int revision, Guid user, string action, string? before, object after) => store.Add(new FinanceChange
    {
        Id = Guid.NewGuid(), SpaceId = space, EntityType = type, EntityId = id, Revision = revision, ActorUserId = user,
        Action = action, AtUtc = Now, CorrelationId = request.CorrelationId, BeforeJson = before, AfterJson = JsonSerializer.Serialize(after)
    });
    private async Task<FinanceResult<object>> Save<T>(T row, Guid user, string action, string? before, CancellationToken ct) where T : class, IFinanceRow
    {
        await store.SaveAsync(ct);
        var view = View(row); Change(row.SpaceId, typeof(T).Name, row.Id, row.Revision, user, action, before, view);
        await store.SaveAsync(ct); return FinanceResult<object>.Ok(view);
    }
    private void Touch(IFinanceRow row) { row.UpdatedAtUtc = Now; row.Revision = checked(row.Revision + 1); }
    private void Initialize(IFinanceRow row, Guid space, Guid user)
    { row.Id = Guid.NewGuid(); row.SpaceId = space; row.CreatedByUserId = user; row.CreatedAtUtc = Now; row.UpdatedAtUtc = Now; }
    public Task<FinanceResult<SpaceView>> GetSpaceAsync(Guid user, Guid? household, CancellationToken ct) =>
        Scoped(user, household, false, (s, _) => Task.FromResult(FinanceResult<SpaceView>.Ok(View(s))), ct);
    public Task<FinanceResult<SpaceView>> CreateSpaceAsync(Guid user, Guid? household, SpaceInput input, CancellationToken ct) =>
        Authorized(user, household, true, async owner =>
        {
            if (!owner) return Denied<SpaceView>();
            if (input.CurrencyCode is null || !FinanceRules.Currencies.ContainsKey(input.CurrencyCode) || !FinanceRules.TimeZone(input.ReportTimeZone)) return Bad<SpaceView>();
            var existing = await store.SpaceAsync(user, household, ct);
            if (existing is not null) return existing.CurrencyCode == input.CurrencyCode && existing.ReportTimeZone == input.ReportTimeZone
                ? FinanceResult<SpaceView>.Ok(View(existing)) : Conflict<SpaceView>();
            var s = new FinanceSpace { Id = Guid.NewGuid(), HouseholdId = household, UserId = household is null ? user : null,
                CurrencyCode = input.CurrencyCode, ReportTimeZone = input.ReportTimeZone!, CreatedByUserId = user, CreatedAtUtc = Now, UpdatedAtUtc = Now };
            store.Add(s); var categories = new List<ExpenseCategory>();
            foreach (var code in FinanceRules.DefaultCategories)
            { var c = new ExpenseCategory { Code = code }; Initialize(c, s.Id, user); categories.Add(c); store.Add(c); }
            await store.SaveAsync(ct);
            Change(s.Id, nameof(FinanceSpace), s.Id, s.Revision, user, "Created", null, View(s));
            foreach (var c in categories) Change(s.Id, nameof(ExpenseCategory), c.Id, c.Revision, user, "Created", null, View(c));
            await store.SaveAsync(ct); return FinanceResult<SpaceView>.Ok(View(s));
        }, ct);
    public Task<FinanceResult<SpaceView>> UpdateSpaceAsync(Guid user, Guid? household, SpaceInput input, string? version, CancellationToken ct) =>
        Scoped(user, household, true, async (s, owner) =>
        {
            if (!owner) return Denied<SpaceView>();
            if (!FinanceRules.Version(version, out var expected) || input.CurrencyCode is null || !FinanceRules.Currencies.ContainsKey(input.CurrencyCode) || !FinanceRules.TimeZone(input.ReportTimeZone)) return Bad<SpaceView>();
            if (!s.Version.SequenceEqual(expected)) return Conflict<SpaceView>();
            if (s.CurrencyCode != input.CurrencyCode && await store.HasRecordsAsync(s.Id, ct)) return Conflict<SpaceView>("finance.currency_locked");
            var before = JsonSerializer.Serialize(View(s));
            s = await store.UpdateSpaceAsync(s, input.CurrencyCode, input.ReportTimeZone!, Now, ct);
            Change(s.Id, nameof(FinanceSpace), s.Id, s.Revision, user, "Updated", before, View(s));
            await store.SaveAsync(ct); return FinanceResult<SpaceView>.Ok(View(s));
        }, ct);
    public Task<FinanceResult<FinancePage<object>>> ListAsync<T>(Guid user, Guid? household, FinanceFilter filter, CancellationToken ct) where T : class, IFinanceRow =>
        Scoped(user, household, false, async (s, _) =>
        {
            if (!FinanceRules.Filter(filter)) return Bad<FinancePage<object>>();
            if (typeof(T) == typeof(ExpenseCategory) && (filter.FromDate is not null || filter.ToDateExclusive is not null || filter.Status is not null || filter.CategoryId is not null) ||
                typeof(T) == typeof(Income) && filter.CategoryId is not null || typeof(T) == typeof(Budget) && filter.Status is not null) return Bad<FinancePage<object>>();
            var page = await store.PageAsync<T>(s.Id, filter, ct);
            return FinanceResult<FinancePage<object>>.Ok(new(page.Items.Select(r => View(r)).ToArray(), page.Page, page.PageSize, page.TotalCount));
        }, ct);
    public Task<FinanceResult<object>> GetAsync<T>(Guid user, Guid? household, Guid id, CancellationToken ct) where T : class, IFinanceRow =>
        Scoped(user, household, false, async (s, _) => { var r = await store.FindAsync<T>(s.Id, id, ct); return r is null ? Missing<object>() : FinanceResult<object>.Ok(View(r)); }, ct);
    public Task<FinanceResult<FinancePage<FinanceChangeView>>> HistoryAsync<T>(Guid user, Guid? household, Guid id, FinanceFilter filter, CancellationToken ct) where T : class, IFinanceRow =>
        Scoped(user, household, false, async (s, _) =>
        {
            if (!FinanceRules.Filter(filter)) return Bad<FinancePage<FinanceChangeView>>();
            if (await store.FindAsync<T>(s.Id, id, ct) is null) return Missing<FinancePage<FinanceChangeView>>();
            return FinanceResult<FinancePage<FinanceChangeView>>.Ok(await store.HistoryAsync(s.Id, typeof(T).Name, id, filter, ct));
        }, ct);
    private static bool CategoryValid(CategoryInput r) => FinanceRules.Code(r.Code) && FinanceRules.Text(r.Name, 80, !FinanceRules.DefaultCategories.Contains(r.Code!)) && (r.Name is null || !r.Name.Any(char.IsControl));
    public Task<FinanceResult<object>> CreateCategoryAsync(Guid user, Guid? household, CategoryInput input, CancellationToken ct) =>
        Scoped(user, household, true, async (s, owner) =>
        {
            if (!owner) return Denied<object>(); if (!CategoryValid(input)) return Bad<object>();
            var c = new ExpenseCategory { Code = input.Code!, Name = FinanceRules.Clean(input.Name), IsArchived = input.IsArchived }; Initialize(c, s.Id, user);
            store.Add(c); return await Save(c, user, "Created", null, ct);
        }, ct);
    public Task<FinanceResult<object>> UpdateCategoryAsync(Guid user, Guid? household, Guid id, CategoryInput input, string? version, CancellationToken ct) =>
        Mutate<ExpenseCategory>(user, household, id, version, true, async (_, c, _) =>
        {
            if (!CategoryValid(input) || c.Code != input.Code) return Bad<object>();
            var before = JsonSerializer.Serialize(View(c)); c.Name = FinanceRules.Clean(input.Name); c.IsArchived = input.IsArchived; Touch(c);
            return await Save(c, user, "Updated", before, ct);
        }, ct);
    private Task<FinanceResult<object>> Mutate<T>(Guid user, Guid? household, Guid id, string? version, bool ownerOnly,
        Func<FinanceSpace, T, bool, Task<FinanceResult<object>>> action, CancellationToken ct) where T : class, IFinanceRow =>
        Scoped(user, household, true, async (s, owner) =>
        {
            var row = await store.FindAsync<T>(s.Id, id, ct); if (row is null) return Missing<object>();
            if (!owner && (ownerOnly || row.CreatedByUserId != user)) return Denied<object>();
            if (!FinanceRules.Version(version, out var expected)) return Bad<object>();
            if (!row.Version.SequenceEqual(expected)) return Conflict<object>();
            return await action(s, row, owner);
        }, ct);
    private async Task<bool> CategoryAsync(Guid space, Guid? id, CancellationToken ct) => id is null ||
        await store.FindAsync<ExpenseCategory>(space, id.Value, ct) is { IsArchived: false };
    private static bool ExpenseValid(ExpenseInput r, out decimal amount) =>
        FinanceRules.Money(r.Amount, r.CurrencyCode, false, out amount) && FinanceRules.Date(r.OccurredOn) && FinanceRules.Text(r.Description, 1000) &&
        FinanceRules.Parse<FinanceState>(r.Status, out var status) && status != FinanceState.Voided && FinanceRules.Parse<ExpenseKind>(r.Kind, out var kind) &&
        (kind == ExpenseKind.Purchase ? r.RefundOfExpenseId is null : r.RefundOfExpenseId is { } id && id != Guid.Empty);
    private async Task<FinanceError> RefundRule(Guid user, FinanceSpace space, bool owner, ExpenseInput r, decimal amount, Guid? excluding, CancellationToken ct)
    {
        if (r.Kind != nameof(ExpenseKind.Refund)) return FinanceError.None;
        var original = await store.FindAsync<Expense>(space.Id, r.RefundOfExpenseId!.Value, ct);
        if (original is not { Kind: ExpenseKind.Purchase, Status: FinanceState.Posted } || original.CategoryId != r.CategoryId) return FinanceError.InvalidInput;
        if (!owner && original.CreatedByUserId != user) return FinanceError.Forbidden;
        return await store.RefundsAsync(space.Id, original.Id, excluding, ct) + amount > original.Amount ? FinanceError.Conflict : FinanceError.None;
    }
    private static string ExpenseFingerprint(ExpenseInput r, decimal amount) => FinanceRules.Fingerprint(r.CategoryId, FinanceRules.CanonicalAmount(amount), r.CurrencyCode, r.OccurredOn, r.Kind, r.RefundOfExpenseId, r.Status, FinanceRules.Clean(r.Description));
    public Task<FinanceResult<object>> CreateExpenseAsync(Guid user, Guid? household, ExpenseInput input, Guid requestId, CancellationToken ct) =>
        Scoped(user, household, true, async (s, owner) =>
        {
            if (requestId == Guid.Empty || !ExpenseValid(input, out var amount) || input.CurrencyCode != s.CurrencyCode) return Bad<object>();
            var hash = ExpenseFingerprint(input, amount); var previous = await store.RequestAsync<Expense>(s.Id, user, requestId, ct);
            if (previous is not null) return previous.CreateFingerprint == hash ? FinanceResult<object>.Ok(View(previous)) : Conflict<object>("finance.request_reused");
            if (input.Kind == nameof(ExpenseKind.Purchase) && !await CategoryAsync(s.Id, input.CategoryId, ct)) return Bad<object>("finance.category_invalid");
            var error = await RefundRule(user, s, owner, input, amount, null, ct); if (error != FinanceError.None) return FinanceResult<object>.Fail(error);
            var row = new Expense { CategoryId = input.CategoryId, Amount = amount, CurrencyCode = s.CurrencyCode, OccurredOn = input.OccurredOn,
                Kind = Enum.Parse<ExpenseKind>(input.Kind!), RefundOfExpenseId = input.RefundOfExpenseId, Status = Enum.Parse<FinanceState>(input.Status!), Description = FinanceRules.Clean(input.Description), ClientRequestId = requestId, CreateFingerprint = hash };
            Initialize(row, s.Id, user); store.Add(row); return await Save(row, user, "Created", null, ct);
        }, ct);
    public Task<FinanceResult<object>> UpdateExpenseAsync(Guid user, Guid? household, Guid id, ExpenseInput input, string? version, CancellationToken ct) =>
        Mutate<Expense>(user, household, id, version, false, async (s, row, owner) =>
        {
            if (!ExpenseValid(input, out var amount) || input.CurrencyCode != s.CurrencyCode || input.Kind != row.Kind.ToString() || input.RefundOfExpenseId != row.RefundOfExpenseId) return Bad<object>();
            if (row.Status == FinanceState.Voided) return Conflict<object>();
            if (!await CategoryAsync(s.Id, input.CategoryId, ct) && input.CategoryId != row.CategoryId) return Bad<object>("finance.category_invalid");
            if (row.Kind == ExpenseKind.Purchase && await store.HasRefundsAsync(s.Id, row.Id, ct) &&
                (input.Status != nameof(FinanceState.Posted) || input.CategoryId != row.CategoryId || amount < await store.RefundsAsync(s.Id, row.Id, null, ct))) return Conflict<object>();
            var error = await RefundRule(user, s, owner, input, amount, row.Id, ct); if (error != FinanceError.None) return FinanceResult<object>.Fail(error);
            var before = JsonSerializer.Serialize(View(row)); row.Amount = amount; row.CategoryId = input.CategoryId; row.OccurredOn = input.OccurredOn;
            row.Status = Enum.Parse<FinanceState>(input.Status!); row.Description = FinanceRules.Clean(input.Description); Touch(row);
            return await Save(row, user, "Updated", before, ct);
        }, ct);
    private static bool IncomeValid(IncomeInput r, out decimal amount) => FinanceRules.Money(r.Amount, r.CurrencyCode, false, out amount) &&
        FinanceRules.Date(r.ReceivedOn) && FinanceRules.Text(r.SourceLabel, 160) && FinanceRules.Parse<FinanceState>(r.Status, out var s) && s != FinanceState.Voided;
    public Task<FinanceResult<object>> CreateIncomeAsync(Guid user, Guid? household, IncomeInput input, Guid requestId, CancellationToken ct) =>
        Scoped(user, household, true, async (s, _) =>
        {
            if (requestId == Guid.Empty || !IncomeValid(input, out var amount) || input.CurrencyCode != s.CurrencyCode) return Bad<object>();
            var hash = FinanceRules.Fingerprint(FinanceRules.CanonicalAmount(amount), input.CurrencyCode, input.ReceivedOn, input.Status, FinanceRules.Clean(input.SourceLabel));
            var previous = await store.RequestAsync<Income>(s.Id, user, requestId, ct);
            if (previous is not null) return previous.CreateFingerprint == hash ? FinanceResult<object>.Ok(View(previous)) : Conflict<object>("finance.request_reused");
            var row = new Income { Amount = amount, CurrencyCode = s.CurrencyCode, ReceivedOn = input.ReceivedOn, Status = Enum.Parse<FinanceState>(input.Status!), SourceLabel = FinanceRules.Clean(input.SourceLabel), ClientRequestId = requestId, CreateFingerprint = hash };
            Initialize(row, s.Id, user); store.Add(row); return await Save(row, user, "Created", null, ct);
        }, ct);
    public Task<FinanceResult<object>> UpdateIncomeAsync(Guid user, Guid? household, Guid id, IncomeInput input, string? version, CancellationToken ct) =>
        Mutate<Income>(user, household, id, version, false, async (s, row, _) =>
        {
            if (!IncomeValid(input, out var amount) || input.CurrencyCode != s.CurrencyCode) return Bad<object>();
            if (row.Status == FinanceState.Voided) return Conflict<object>();
            var before = JsonSerializer.Serialize(View(row)); row.Amount = amount; row.ReceivedOn = input.ReceivedOn;
            row.Status = Enum.Parse<FinanceState>(input.Status!); row.SourceLabel = FinanceRules.Clean(input.SourceLabel); Touch(row);
            return await Save(row, user, "Updated", before, ct);
        }, ct);
    private static bool BudgetValid(BudgetInput r, out decimal amount) => FinanceRules.Money(r.Amount, r.CurrencyCode, true, out amount) && FinanceRules.Period(r.PeriodStart, r.PeriodEndExclusive) && r.CategoryId != Guid.Empty;
    public Task<FinanceResult<object>> CreateBudgetAsync(Guid user, Guid? household, BudgetInput input, Guid requestId, CancellationToken ct) =>
        Scoped(user, household, true, async (s, owner) =>
        {
            if (!owner) return Denied<object>();
            if (requestId == Guid.Empty || !BudgetValid(input, out var amount) || input.CurrencyCode != s.CurrencyCode) return Bad<object>();
            var hash = FinanceRules.Fingerprint(input.CategoryId, FinanceRules.CanonicalAmount(amount), input.CurrencyCode, input.PeriodStart, input.PeriodEndExclusive, input.IsActive);
            var previous = await store.RequestAsync<Budget>(s.Id, user, requestId, ct);
            if (previous is not null) return previous.CreateFingerprint == hash ? FinanceResult<object>.Ok(View(previous)) : Conflict<object>("finance.request_reused");
            if (!await CategoryAsync(s.Id, input.CategoryId, ct)) return Bad<object>("finance.category_invalid");
            var row = new Budget { CategoryId = input.CategoryId, Amount = amount, CurrencyCode = s.CurrencyCode, PeriodStart = input.PeriodStart, PeriodEndExclusive = input.PeriodEndExclusive, IsActive = input.IsActive, ClientRequestId = requestId, CreateFingerprint = hash };
            Initialize(row, s.Id, user); store.Add(row); return await Save(row, user, "Created", null, ct);
        }, ct);
    public Task<FinanceResult<object>> UpdateBudgetAsync(Guid user, Guid? household, Guid id, BudgetInput input, string? version, CancellationToken ct) =>
        Mutate<Budget>(user, household, id, version, true, async (s, row, _) =>
        {
            if (!BudgetValid(input, out var amount) || input.CurrencyCode != s.CurrencyCode) return Bad<object>();
            if (!await CategoryAsync(s.Id, input.CategoryId, ct) && input.CategoryId != row.CategoryId) return Bad<object>("finance.category_invalid");
            var before = JsonSerializer.Serialize(View(row)); row.Amount = amount; row.CategoryId = input.CategoryId;
            row.PeriodStart = input.PeriodStart; row.PeriodEndExclusive = input.PeriodEndExclusive; row.IsActive = input.IsActive; Touch(row);
            return await Save(row, user, "Updated", before, ct);
        }, ct);
    public Task<FinanceResult<object>> DeleteAsync<T>(Guid user, Guid? household, Guid id, string? version, CancellationToken ct) where T : class, IFinanceRow =>
        Mutate<T>(user, household, id, version, typeof(T) == typeof(Budget) || typeof(T) == typeof(ExpenseCategory), async (s, row, _) =>
        {
            var before = JsonSerializer.Serialize(View(row));
            switch (row)
            {
                case Expense e:
                    if (e.Kind == ExpenseKind.Purchase && await store.HasRefundsAsync(s.Id, e.Id, ct)) return Conflict<object>();
                    if (e.Status == FinanceState.Voided) return FinanceResult<object>.Ok(View(e));
                    e.Status = FinanceState.Voided; break;
                case Income i: if (i.Status == FinanceState.Voided) return FinanceResult<object>.Ok(View(i)); i.Status = FinanceState.Voided; break;
                case Budget b: if (!b.IsActive) return FinanceResult<object>.Ok(View(b)); b.IsActive = false; break;
                case ExpenseCategory c: if (c.IsArchived) return FinanceResult<object>.Ok(View(c)); c.IsArchived = true; break;
            }
            Touch(row); return await Save(row, user, "VoidedOrArchived", before, ct);
        }, ct);
}
