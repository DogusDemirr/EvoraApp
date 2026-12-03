namespace Evora.Domain.Finance;

public enum FinanceState { Draft, Posted, Voided }
public enum ExpenseKind { Purchase, Refund }
public interface IFinanceRow
{
    Guid Id { get; set; }
    Guid SpaceId { get; set; }
    Guid CreatedByUserId { get; set; }
    DateTimeOffset CreatedAtUtc { get; set; }
    DateTimeOffset UpdatedAtUtc { get; set; }
    byte[] Version { get; set; }
    int Revision { get; set; }
}
public interface IFinanceRequestRow : IFinanceRow
{
    Guid ClientRequestId { get; set; }
    string CreateFingerprint { get; set; }
}
public sealed class FinanceSpace
{
    public Guid Id { get; set; }
    public Guid? HouseholdId { get; set; }
    public Guid? UserId { get; set; }
    public string CurrencyCode { get; set; } = "";
    public string ReportTimeZone { get; set; } = "";
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public int Revision { get; set; } = 1;
}
public sealed class ExpenseCategory : IFinanceRow
{
    public Guid Id { get; set; }
    public Guid SpaceId { get; set; }
    public string Code { get; set; } = "";
    public string? Name { get; set; }
    public bool IsArchived { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public int Revision { get; set; } = 1;
}
public sealed class Expense : IFinanceRequestRow
{
    public Guid Id { get; set; }
    public Guid SpaceId { get; set; }
    public Guid CategoryId { get; set; }
    public decimal Amount { get; set; }
    public string CurrencyCode { get; set; } = "";
    public DateOnly OccurredOn { get; set; }
    public ExpenseKind Kind { get; set; }
    public Guid? RefundOfExpenseId { get; set; }
    public FinanceState Status { get; set; }
    public string? Description { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public int Revision { get; set; } = 1;
    public Guid ClientRequestId { get; set; }
    public string CreateFingerprint { get; set; } = "";
}
public sealed class Income : IFinanceRequestRow
{
    public Guid Id { get; set; }
    public Guid SpaceId { get; set; }
    public decimal Amount { get; set; }
    public string CurrencyCode { get; set; } = "";
    public DateOnly ReceivedOn { get; set; }
    public FinanceState Status { get; set; }
    public string? SourceLabel { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public int Revision { get; set; } = 1;
    public Guid ClientRequestId { get; set; }
    public string CreateFingerprint { get; set; } = "";
}
public sealed class Budget : IFinanceRequestRow
{
    public Guid Id { get; set; }
    public Guid SpaceId { get; set; }
    public Guid? CategoryId { get; set; }
    public decimal Amount { get; set; }
    public string CurrencyCode { get; set; } = "";
    public DateOnly PeriodStart { get; set; }
    public DateOnly PeriodEndExclusive { get; set; }
    public bool IsActive { get; set; } = true;
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public int Revision { get; set; } = 1;
    public Guid ClientRequestId { get; set; }
    public string CreateFingerprint { get; set; } = "";
}
public sealed class FinanceChange
{
    public Guid Id { get; set; }
    public Guid SpaceId { get; set; }
    public string EntityType { get; set; } = "";
    public Guid EntityId { get; set; }
    public int Revision { get; set; }
    public Guid ActorUserId { get; set; }
    public string Action { get; set; } = "";
    public DateTimeOffset AtUtc { get; set; }
    public Guid CorrelationId { get; set; }
    public string? BeforeJson { get; set; }
    public string AfterJson { get; set; } = "";
}
