using Evora.Domain.Auth;
using Evora.Domain.Households;
using Evora.Domain.Shopping;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Evora.Infrastructure.Persistence;

public sealed class ShoppingListConfiguration : IEntityTypeConfiguration<ShoppingList>
{
    public void Configure(EntityTypeBuilder<ShoppingList> e)
    {
        e.ToTable("ShoppingLists", t => t.HasCheckConstraint("CK_ShoppingLists_Name", "LEN(LTRIM(RTRIM([Name]))) BETWEEN 1 AND 100"));
        e.HasKey(x => x.Id); e.Property(x => x.Name).HasMaxLength(100).IsRequired(); e.Property(x => x.Description).HasMaxLength(500);
        e.Property(x => x.Version).IsRowVersion();
        e.HasIndex(x => new { x.HouseholdId, x.IsArchived, x.CreatedAtUtc, x.Id });
        e.HasOne<Household>().WithMany().HasForeignKey(x => x.HouseholdId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
public sealed class ShoppingItemConfiguration : IEntityTypeConfiguration<ShoppingItem>
{
    public void Configure(EntityTypeBuilder<ShoppingItem> e)
    {
        e.ToTable("ShoppingItems", t =>
        {
            t.HasCheckConstraint("CK_ShoppingItems_Name", "LEN(LTRIM(RTRIM([Name]))) BETWEEN 1 AND 100");
            t.HasCheckConstraint("CK_ShoppingItems_Quantity", "[Quantity] > 0 AND [Quantity] <= 999999999.999");
            t.HasCheckConstraint("CK_ShoppingItems_Completion", "([IsCompleted]=0 AND [CompletedByUserId] IS NULL AND [CompletedAtUtc] IS NULL) OR ([IsCompleted]=1 AND [CompletedByUserId] IS NOT NULL AND [CompletedAtUtc] IS NOT NULL)");
        });
        e.HasKey(x => x.Id); e.Property(x => x.Name).HasMaxLength(100).IsRequired(); e.Property(x => x.Quantity).HasPrecision(12, 3);
        e.Property(x => x.Unit).HasMaxLength(20); e.Property(x => x.Note).HasMaxLength(500); e.Property(x => x.Version).IsRowVersion();
        e.HasIndex(x => new { x.ShoppingListId, x.CreatedAtUtc, x.Id });
        e.HasOne<ShoppingList>().WithMany().HasForeignKey(x => x.ShoppingListId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.CompletedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
