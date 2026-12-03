using System.Text.Json;
using Evora.Domain.Finance;

namespace Evora.Application.Finance;

public sealed partial class FinanceService
{
    private ScheduleView ScheduleViewOf(RecurringExpense s)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(Now, TimeZoneInfo.FindSystemTimeZoneById(s.TimeZone)).DateTime);
        var from = today > s.ActiveFrom ? today : s.ActiveFrom;
        return new(s.Id, s.SpaceId, s.CategoryId, FinanceRules.Amount(s.Amount, s.CurrencyCode), s.CurrencyCode, s.Description,
            s.AnchorDate, s.Frequency.ToString(), s.Interval, s.EndDate, s.TimeZone, s.State.ToString(), s.ActiveFrom,
            s.State == ScheduleState.Active ? ScheduleRules.Next(s.AnchorDate, s.Frequency, s.Interval, from, s.EndDate) : null,
            s.CreatedByUserId, s.CreatedAtUtc, s.UpdatedAtUtc, s.Revision, Convert.ToBase64String(s.Version));
    }
    private static ReminderView ReminderViewOf(PaymentReminder p) => new(p.Id, p.SpaceId, p.ScheduleId, p.OccurrenceDate, p.DueOn,
        p.CategoryId, FinanceRules.Amount(p.Amount, p.CurrencyCode), p.CurrencyCode, p.Description, p.Status.ToString(),
        p.SettledExpenseId, p.PaidByUserId, p.PaidOn, p.PaidAtUtc, p.CreatedByUserId, p.CreatedAtUtc, p.UpdatedAtUtc, p.Revision, Convert.ToBase64String(p.Version));
    private static bool ScheduleFilterValid(ScheduleFilter f, bool reminder) => f.Page is >= 1 and <= 100000 && f.PageSize is >= 1 and <= 100 &&
        f.ScheduleId != Guid.Empty && (reminder || f.ScheduleId is null && f.FromDate is null && f.ToDateExclusive is null) &&
        (f.FromDate is null || FinanceRules.Date(f.FromDate.Value)) && (f.ToDateExclusive is null || FinanceRules.Date(f.ToDateExclusive.Value)) &&
        (f.FromDate is null || f.ToDateExclusive is null || f.ToDateExclusive > f.FromDate) &&
        (f.Status is null || (reminder ? FinanceRules.Parse<ReminderState>(f.Status, out _) : FinanceRules.Parse<ScheduleState>(f.Status, out _)));

    public Task<FinanceResult<FinancePage<object>>> ListSchedulesAsync(Guid user, Guid? house, ScheduleFilter f, CancellationToken ct) =>
        Scoped(user, house, false, async (s, _) => !ScheduleFilterValid(f, false) ? Bad<FinancePage<object>>() :
            FinanceResult<FinancePage<object>>.Ok(MapPage(await store.SchedulesAsync(s.Id, f, ct))), ct);
    public Task<FinanceResult<FinancePage<object>>> ListRemindersAsync(Guid user, Guid? house, ScheduleFilter f, CancellationToken ct) =>
        Scoped(user, house, false, async (s, _) => !ScheduleFilterValid(f, true) ? Bad<FinancePage<object>>() :
            FinanceResult<FinancePage<object>>.Ok(MapPage(await store.RemindersAsync(s.Id, f, ct))), ct);
    private FinancePage<object> MapPage<T>(FinancePage<T> p) where T : IFinanceRow => new(p.Items.Select(x => View(x)).ToArray(), p.Page, p.PageSize, p.TotalCount);

    public Task<FinanceResult<object>> CreateScheduleAsync(Guid user, Guid? house, ScheduleInput r, CancellationToken ct) =>
        Scoped(user, house, true, async (s, owner) =>
        {
            if (!owner) return Denied<object>();
            if (r.ClientRequestId == Guid.Empty || !FinanceRules.Money(r.Amount, r.CurrencyCode, false, out var amount) || r.CurrencyCode != s.CurrencyCode ||
                !FinanceRules.Text(r.Description, 1000) || !FinanceRules.Parse<FinanceFrequency>(r.Frequency, out var frequency) ||
                !ScheduleRules.Definition(r.AnchorDate, frequency, r.Interval, r.EndDate) || !FinanceRules.TimeZone(r.TimeZone)) return Bad<object>();
            var hash = FinanceRules.Fingerprint(r.CategoryId, FinanceRules.CanonicalAmount(amount), r.CurrencyCode, FinanceRules.Clean(r.Description), r.AnchorDate, r.Frequency, r.Interval, r.EndDate, r.TimeZone);
            var previous = await store.RequestAsync<RecurringExpense>(s.Id, user, r.ClientRequestId, ct);
            if (previous is not null) return previous.CreateFingerprint == hash ? FinanceResult<object>.Ok(View(previous)) : Conflict<object>("finance.request_reused");
            if (!await CategoryAsync(s.Id, r.CategoryId, ct)) return Bad<object>("finance.category_invalid");
            var row = new RecurringExpense { CategoryId = r.CategoryId, Amount = amount, CurrencyCode = s.CurrencyCode, Description = FinanceRules.Clean(r.Description),
                AnchorDate = r.AnchorDate, Frequency = frequency, Interval = r.Interval, EndDate = r.EndDate, TimeZone = r.TimeZone!, ActiveFrom = r.AnchorDate,
                ClientRequestId = r.ClientRequestId, CreateFingerprint = hash };
            Initialize(row, s.Id, user); store.Add(row); return await Save(row, user, "Created", null, ct);
        }, ct);
    public Task<FinanceResult<object>> EditScheduleAsync(Guid user, Guid? house, Guid id, ScheduleEdit r, string? version, CancellationToken ct) =>
        Mutate<RecurringExpense>(user, house, id, version, true, async (s, row, _) =>
        {
            if (row.State == ScheduleState.Cancelled) return Conflict<object>();
            if (!FinanceRules.Money(r.Amount, r.CurrencyCode, false, out var amount) || r.CurrencyCode != s.CurrencyCode ||
                !FinanceRules.Text(r.Description, 1000) || !await CategoryAsync(s.Id, r.CategoryId, ct)) return Bad<object>();
            var before = JsonSerializer.Serialize(View(row)); row.CategoryId = r.CategoryId; row.Amount = amount; row.Description = FinanceRules.Clean(r.Description); Touch(row);
            return await Save(row, user, "Updated", before, ct);
        }, ct);
    public Task<FinanceResult<object>> TransitionScheduleAsync(Guid user, Guid? house, Guid id, ScheduleTransition r, string? version, CancellationToken ct) =>
        Mutate<RecurringExpense>(user, house, id, version, true, async (s, row, _) =>
        {
            if (!FinanceRules.Parse<ScheduleState>(r.State, out var state) || (state != ScheduleState.Active && r.ResumeFrom is not null)) return Bad<object>();
            if (row.State == ScheduleState.Cancelled || state == row.State) return Conflict<object>();
            if (state == ScheduleState.Active && (row.State != ScheduleState.Paused || r.ResumeFrom is not { } from || !FinanceRules.Date(from) ||
                from < row.ActiveFrom || row.EndDate is { } end && from > end)) return Bad<object>();
            var before = JsonSerializer.Serialize(View(row)); row.State = state;
            if (state == ScheduleState.Active) row.ActiveFrom = r.ResumeFrom!.Value;
            if (state == ScheduleState.Cancelled)
            {
                // At most 1000 pending reminders per plan can be generated through this API.
                foreach (var p in await store.PendingAsync(s.Id, row.Id, ct))
                {
                    var old = JsonSerializer.Serialize(View(p)); p.Status = ReminderState.Cancelled; Touch(p);
                    await Save(p, user, "Cancelled", old, ct);
                }
            }
            Touch(row); return await Save(row, user, state.ToString(), before, ct);
        }, ct);
    private static string PreviewHash(RecurringExpense row, DateOnly from, DateOnly to, IReadOnlyList<DateOnly> dates) =>
        FinanceRules.Fingerprint(row.Id, row.Revision, from, to, dates);
    public Task<FinanceResult<SchedulePreview>> PreviewScheduleAsync(Guid user, Guid? house, Guid id, DateOnly from, DateOnly to, CancellationToken ct) =>
        Scoped(user, house, false, async (s, _) =>
        {
            var row = await store.FindAsync<RecurringExpense>(s.Id, id, ct); if (row is null) return Missing<SchedulePreview>();
            if (row.State != ScheduleState.Active) return Conflict<SchedulePreview>();
            var dates = ScheduleRules.Dates(row, from, to); if (dates is null) return Bad<SchedulePreview>();
            return FinanceResult<SchedulePreview>.Ok(new(from, to, row.TimeZone, "CalendarDate", dates, PreviewHash(row, from, to, dates), Convert.ToBase64String(row.Version)));
        }, ct);
    public Task<FinanceResult<object>> GenerateRemindersAsync(Guid user, Guid? house, Guid id, GenerateReminders r, string? version, CancellationToken ct) =>
        Mutate<RecurringExpense>(user, house, id, version, true, async (s, row, _) =>
        {
            if (row.State != ScheduleState.Active) return Conflict<object>();
            var dates = ScheduleRules.Dates(row, r.FromDate, r.ToDateExclusive); if (dates is null) return Bad<object>();
            if (r.PreviewToken != PreviewHash(row, r.FromDate, r.ToDateExclusive, dates)) return Conflict<object>("finance.preview_stale");
            if (!await CategoryAsync(s.Id, row.CategoryId, ct)) return Bad<object>("finance.category_invalid");
            var reminders = (await store.OccurrencesAsync(s.Id, id, r.FromDate, r.ToDateExclusive, ct)).ToList();
            if ((await store.PendingAsync(s.Id, id, ct)).Length + dates.Count(d => !reminders.Any(p => p.OccurrenceDate == d)) > 1000)
                return Conflict<object>("finance.pending_limit");
            foreach (var date in dates)
            {
                if (reminders.Any(p => p.OccurrenceDate == date)) continue;
                var p = new PaymentReminder { ScheduleId = id, OccurrenceDate = date, DueOn = date, CategoryId = row.CategoryId, Amount = row.Amount,
                    CurrencyCode = row.CurrencyCode, Description = row.Description };
                Initialize(p, s.Id, user); store.Add(p); reminders.Add(p); await Save(p, user, "Created", null, ct);
            }
            return FinanceResult<object>.Ok(reminders.Where(p => dates.Contains(p.OccurrenceDate)).OrderBy(p => p.DueOn).Select(ReminderViewOf).ToArray());
        }, ct);
    public Task<FinanceResult<PaymentView>> PayReminderAsync(Guid user, Guid? house, Guid id, PayReminder r, string? version, CancellationToken ct) =>
        Scoped(user, house, true, async (s, _) =>
        {
            var p = await store.FindAsync<PaymentReminder>(s.Id, id, ct); if (p is null) return Missing<PaymentView>();
            if (!FinanceRules.Version(version, out var expected) || !FinanceRules.Date(r.PaidOn)) return Bad<PaymentView>();
            var fingerprint = FinanceRules.Fingerprint(r.PaidOn);
            if (p.Status == ReminderState.Paid)
            {
                // A lost successful response can be retried with its old valid ETag. Never create another expense.
                if (p.PaymentFingerprint != fingerprint || version != p.PaymentRequestVersion && !p.Version.SequenceEqual(expected)) return Conflict<PaymentView>("finance.request_reused");
                var existing = await store.FindAsync<Expense>(s.Id, p.SettledExpenseId!.Value, ct);
                return FinanceResult<PaymentView>.Ok(new(ReminderViewOf(p), (ExpenseView)View(existing!)));
            }
            if (!p.Version.SequenceEqual(expected) || p.Status != ReminderState.Pending) return Conflict<PaymentView>();
            if (!await CategoryAsync(s.Id, p.CategoryId, ct)) return Bad<PaymentView>("finance.category_invalid");
            var expense = new Expense { CategoryId = p.CategoryId, Amount = p.Amount, CurrencyCode = p.CurrencyCode, OccurredOn = r.PaidOn,
                Status = FinanceState.Posted, Kind = ExpenseKind.Purchase, Description = p.Description, ClientRequestId = Guid.NewGuid(),
                CreateFingerprint = FinanceRules.Fingerprint("Reminder", p.Id, r.PaidOn) };
            Initialize(expense, s.Id, user); store.Add(expense); await Save(expense, user, "Created", null, ct);
            var before = JsonSerializer.Serialize(View(p)); p.Status = ReminderState.Paid; p.SettledExpenseId = expense.Id;
            p.PaidByUserId = user; p.PaidOn = r.PaidOn; p.PaidAtUtc = Now; p.PaymentFingerprint = fingerprint; p.PaymentRequestVersion = version; Touch(p);
            await Save(p, user, "Paid", before, ct);
            return FinanceResult<PaymentView>.Ok(new(ReminderViewOf(p), (ExpenseView)View(expense)));
        }, ct);
}
