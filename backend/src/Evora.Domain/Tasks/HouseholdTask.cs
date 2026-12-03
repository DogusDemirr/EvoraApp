namespace Evora.Domain.Tasks;

public enum HouseholdTaskStatus { Pending, Completed }
public enum TaskPriority { Low, Normal, High }
public enum TaskRecurrence { None, Daily, Weekly, Monthly }

public sealed class HouseholdTask
{
    public Guid Id { get; set; }
    public Guid HouseholdId { get; set; }
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public Guid? AssignedToUserId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTimeOffset? DueAtUtc { get; set; }
    public HouseholdTaskStatus Status { get; set; }
    public TaskPriority Priority { get; set; } = TaskPriority.Normal;
    public TaskRecurrence RecurrenceType { get; set; }
    public int RecurrenceInterval { get; set; } = 1;
    // UTC calendar anchor prevents monthly clamping from drifting Jan 31 -> Feb 28 -> Mar 28.
    public DateTimeOffset? RecurrenceAnchorUtc { get; set; }
    public int RecurrenceStep { get; set; }
    public int OccurrenceNumber { get; set; }
    public DateTimeOffset? CompletedAtUtc { get; set; }
    public Guid? CompletedByUserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public byte[] Version { get; set; } = [];
    public Guid ClientRequestId { get; set; }
    public string CreateFingerprint { get; set; } = "";
    // Tombstones retain retry identity; deleted task data is never returned by the API.
    public bool IsDeleted { get; set; }
}

public sealed class TaskCompletionHistory
{
    public Guid Id { get; set; }
    public Guid TaskId { get; set; }
    public Guid CompletedByUserId { get; set; }
    public DateTimeOffset CompletedAtUtc { get; set; }
    public DateTimeOffset? OccurrenceDueAtUtc { get; set; }
    public int OccurrenceNumber { get; set; }
    public DateTimeOffset? RevertedAtUtc { get; set; }
    public Guid? RevertedByUserId { get; set; }
}
