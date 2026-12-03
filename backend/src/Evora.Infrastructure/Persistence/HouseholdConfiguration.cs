using Evora.Domain.Auth;
using Evora.Domain.Households;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Evora.Infrastructure.Persistence;

public sealed class HouseholdConfiguration : IEntityTypeConfiguration<Household>
{
    public void Configure(EntityTypeBuilder<Household> entity)
    {
        entity.ToTable("Households", table => table.HasCheckConstraint("CK_Households_Name", "LEN(LTRIM(RTRIM([Name]))) BETWEEN 2 AND 100"));
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Name).HasMaxLength(100).IsRequired();
        entity.Property(x => x.Description).HasMaxLength(500);
        entity.Property(x => x.Version).IsRowVersion();
        entity.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
public sealed class HouseholdMemberConfiguration : IEntityTypeConfiguration<HouseholdMember>
{
    public void Configure(EntityTypeBuilder<HouseholdMember> entity)
    {
        entity.ToTable("HouseholdMembers", table => table.HasCheckConstraint("CK_HouseholdMembers_Role", "[Role] IN ('Owner','Member')"));
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Role).HasConversion<string>().HasMaxLength(10).IsUnicode(false);
        entity.HasIndex(x => new { x.HouseholdId, x.UserId }).IsUnique();
        entity.HasIndex(x => x.HouseholdId).IsUnique().HasFilter("[Role] = 'Owner'").HasDatabaseName("IX_HouseholdMembers_OneOwner");
        entity.HasIndex(x => x.UserId);
        entity.HasOne<Household>().WithMany().HasForeignKey(x => x.HouseholdId).OnDelete(DeleteBehavior.Cascade);
        entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}
public sealed class HouseholdInvitationConfiguration : IEntityTypeConfiguration<HouseholdInvitation>
{
    public void Configure(EntityTypeBuilder<HouseholdInvitation> entity)
    {
        entity.ToTable("HouseholdInvitations", table =>
        {
            table.HasCheckConstraint("CK_HouseholdInvitations_Uses", "[MaxUses] BETWEEN 1 AND 20 AND [UsedCount] BETWEEN 0 AND [MaxUses]");
            table.HasCheckConstraint("CK_HouseholdInvitations_Expiry", "[ExpiresAtUtc] > [CreatedAtUtc]");
        });
        entity.HasKey(x => x.Id);
        entity.Property(x => x.TokenHash).HasMaxLength(64).IsFixedLength().IsUnicode(false).IsRequired();
        entity.HasIndex(x => x.TokenHash).IsUnique();
        entity.HasIndex(x => new { x.HouseholdId, x.ExpiresAtUtc });
        entity.HasOne<Household>().WithMany().HasForeignKey(x => x.HouseholdId).OnDelete(DeleteBehavior.Cascade);
        entity.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
