namespace Evora.Domain.Finance;

public enum FinanceFrequency { Daily, Weekly, Monthly }
public enum ScheduleState { Active, Paused, Cancelled }
public enum ReminderState { Pending, Paid, Cancelled }

// A calendar template, never an actual expense. Existing reminders are immutable snapshots.
public sealed class RecurringExpense : IFinanceRequestRow
{
    public Guid Id { get; set; }
    public Guid SpaceId { get; set; }
    public Guid CategoryId { get; set; }
    public decimal Amount { get; set; }
    public string CurrencyCode { get; set; } = "";
    public string? Description { get; set; }
    public DateOnly AnchorDate { get; set; }
    public FinanceFrequency Frequency { get; set; }
    public int Interval { get; set; }
    public DateOnly? EndDate { get; set; }
    public string TimeZone { get; set; } = "";
    public ScheduleState State { get; set; }
    public DateOnly ActiveFrom { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public int Revision { get; set; } = 1;
    public Guid ClientRequestId { get; set; }
    public string CreateFingerprint { get; set; } = "";
}

public sealed class PaymentReminder : IFinanceRow
{
    public Guid Id { get; set; }
    public Guid SpaceId { get; set; }
    public Guid ScheduleId { get; set; }
    public DateOnly OccurrenceDate { get; set; }
    public DateOnly DueOn { get; set; }
    public Guid CategoryId { get; set; }
    public decimal Amount { get; set; }
    public string CurrencyCode { get; set; } = "";
    public string? Description { get; set; }
    public ReminderState Status { get; set; }
    public Guid? SettledExpenseId { get; set; }
    public Guid? PaidByUserId { get; set; }
    public DateOnly? PaidOn { get; set; }
    public DateTimeOffset? PaidAtUtc { get; set; }
    public string? PaymentFingerprint { get; set; }
    public string? PaymentRequestVersion { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public int Revision { get; set; } = 1;
}
