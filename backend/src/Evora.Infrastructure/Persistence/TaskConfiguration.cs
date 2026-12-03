using Evora.Domain.Auth;
using Evora.Domain.Households;
using Evora.Domain.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Evora.Infrastructure.Persistence;

public sealed class HouseholdTaskConfiguration : IEntityTypeConfiguration<HouseholdTask>
{
    public void Configure(EntityTypeBuilder<HouseholdTask> e)
    {
        e.ToTable("HouseholdTasks", t =>
        {
            t.HasCheckConstraint("CK_HouseholdTasks_Title", "LEN(LTRIM(RTRIM([Title]))) BETWEEN 1 AND 150");
            t.HasCheckConstraint("CK_HouseholdTasks_Schedule", "[RecurrenceType] BETWEEN 0 AND 3 AND [RecurrenceInterval] BETWEEN 1 AND 366 AND ([RecurrenceType] <> 0 OR [RecurrenceInterval] = 1) AND ([RecurrenceType] = 0 OR ([DueAtUtc] IS NOT NULL AND [RecurrenceAnchorUtc] IS NOT NULL)) AND [RecurrenceStep] >= 0 AND [OccurrenceNumber] >= 0");
            t.HasCheckConstraint("CK_HouseholdTasks_State", "[Priority] BETWEEN 0 AND 2 AND (([Status]=0 AND [CompletedAtUtc] IS NULL AND [CompletedByUserId] IS NULL) OR ([Status]=1 AND [RecurrenceType]=0 AND [CompletedAtUtc] IS NOT NULL AND [CompletedByUserId] IS NOT NULL))");
            t.HasCheckConstraint("CK_HouseholdTasks_Utc", "([DueAtUtc] IS NULL OR DATEPART(TZOFFSET,[DueAtUtc])=0) AND ([RecurrenceAnchorUtc] IS NULL OR DATEPART(TZOFFSET,[RecurrenceAnchorUtc])=0)");
        });
        e.HasKey(x => x.Id); e.Property(x => x.Title).HasMaxLength(150).IsRequired(); e.Property(x => x.Description).HasMaxLength(2000);
        e.Property(x => x.CreateFingerprint).HasMaxLength(64).IsFixedLength().IsRequired(); e.Property(x => x.Version).IsRowVersion();
        e.HasIndex(x => new { x.HouseholdId, x.CreatedByUserId, x.ClientRequestId }).IsUnique();
        e.HasIndex(x => new { x.HouseholdId, x.IsDeleted, x.Status, x.DueAtUtc, x.Id });
        e.HasIndex(x => new { x.HouseholdId, x.AssignedToUserId, x.IsDeleted });
        e.HasOne<Household>().WithMany().HasForeignKey(x => x.HouseholdId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.AssignedToUserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CompletedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
public sealed class TaskCompletionHistoryConfiguration : IEntityTypeConfiguration<TaskCompletionHistory>
{
    public void Configure(EntityTypeBuilder<TaskCompletionHistory> e)
    {
        e.ToTable("TaskCompletionHistory", t =>
        {
            t.HasCheckConstraint("CK_TaskCompletionHistory_Occurrence", "[OccurrenceNumber]>=0");
            t.HasCheckConstraint("CK_TaskCompletionHistory_Revert", "([RevertedAtUtc] IS NULL AND [RevertedByUserId] IS NULL) OR ([RevertedAtUtc] IS NOT NULL AND [RevertedByUserId] IS NOT NULL)");
        });
        e.HasKey(x => x.Id); e.HasIndex(x => new { x.TaskId, x.OccurrenceNumber }).IsUnique();
        e.HasOne<HouseholdTask>().WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CompletedByUserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.RevertedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
