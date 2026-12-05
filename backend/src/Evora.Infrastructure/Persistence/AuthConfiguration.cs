using Evora.Domain.Auth;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Evora.Infrastructure.Persistence;

public sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> entity)
    {
        entity.ToTable("Users"); entity.HasKey(x => x.Id);
        entity.Property(x => x.Email).HasMaxLength(254).IsRequired();
        entity.Property(x => x.NormalizedEmail).HasMaxLength(254).IsRequired();
        entity.HasIndex(x => x.NormalizedEmail).IsUnique();
        entity.Property(x => x.DisplayName).HasMaxLength(100).IsRequired();
        entity.Property(x => x.PasswordHash).HasMaxLength(512).IsRequired();
        entity.Property(x => x.AvatarKey).HasMaxLength(36).IsUnicode(false);
        entity.Property(x => x.Version).IsRowVersion();
    }
}
public sealed class RefreshConfiguration : IEntityTypeConfiguration<RefreshTokenSession>
{
    public void Configure(EntityTypeBuilder<RefreshTokenSession> entity)
    {
        entity.ToTable("RefreshTokenSessions"); entity.HasKey(x => x.Id);
        entity.Property(x => x.TokenHash).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
        entity.HasIndex(x => x.TokenHash).IsUnique();
        entity.HasIndex(x => new { x.UserId, x.FamilyId }); entity.HasIndex(x => x.ExpiresAt);
        entity.Property(x => x.RevocationReason).HasMaxLength(40);
        entity.Property(x => x.Version).IsRowVersion();
        entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
public sealed class ResetConfiguration : IEntityTypeConfiguration<PasswordResetToken>
{
    public void Configure(EntityTypeBuilder<PasswordResetToken> entity)
    {
        entity.ToTable("PasswordResetTokens"); entity.HasKey(x => x.Id);
        entity.Property(x => x.TokenHash).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
        entity.HasIndex(x => x.TokenHash).IsUnique(); entity.HasIndex(x => new { x.UserId, x.ExpiresAt });
        entity.Property(x => x.Version).IsRowVersion();
        entity.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
public sealed class AuditConfiguration : IEntityTypeConfiguration<AuthAuditEvent>
{
    public void Configure(EntityTypeBuilder<AuthAuditEvent> entity)
    {
        entity.ToTable("AuthAuditEvents"); entity.HasKey(x => x.Id);
        entity.Property(x => x.Kind).HasMaxLength(64).IsRequired();
        entity.HasIndex(x => new { x.UserId, x.OccurredAt }); entity.HasIndex(x => x.RequestId);
    }
}
