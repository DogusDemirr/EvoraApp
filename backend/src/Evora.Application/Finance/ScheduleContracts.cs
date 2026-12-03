using System.Text.Json.Serialization;
using Evora.Domain.Finance;

namespace Evora.Application.Finance;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ScheduleInput(Guid CategoryId, string? Amount, string? CurrencyCode, string? Description,
    DateOnly AnchorDate, string? Frequency, int Interval, DateOnly? EndDate, string? TimeZone, Guid ClientRequestId);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ScheduleEdit(Guid CategoryId, string? Amount, string? CurrencyCode, string? Description);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ScheduleTransition(string? State, DateOnly? ResumeFrom);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record GenerateReminders(DateOnly FromDate, DateOnly ToDateExclusive, string? PreviewToken);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PayReminder(DateOnly PaidOn);
public sealed record ScheduleView(Guid Id, Guid SpaceId, Guid CategoryId, string Amount, string CurrencyCode, string? Description,
    DateOnly AnchorDate, string Frequency, int Interval, DateOnly? EndDate, string TimeZone, string State, DateOnly ActiveFrom,
    DateOnly? NextPaymentDate, Guid CreatedByUserId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, int Revision, string ConcurrencyToken);
public sealed record ReminderView(Guid Id, Guid SpaceId, Guid ScheduleId, DateOnly OccurrenceDate, DateOnly DueOn, Guid CategoryId,
    string Amount, string CurrencyCode, string? Description, string Status, Guid? SettledExpenseId, Guid? PaidByUserId,
    DateOnly? PaidOn, DateTimeOffset? PaidAtUtc, Guid CreatedByUserId, DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc,
    int Revision, string ConcurrencyToken);
public sealed record SchedulePreview(DateOnly FromDate, DateOnly ToDateExclusive, string TimeZone, string DateBasis,
    IReadOnlyList<DateOnly> Occurrences, string PreviewToken, string ConcurrencyToken);
public sealed record PaymentView(ReminderView Reminder, ExpenseView Expense);
public sealed record ScheduleFilter(int Page = 1, int PageSize = 20, DateOnly? FromDate = null, DateOnly? ToDateExclusive = null,
    Guid? ScheduleId = null, string? Status = null);
