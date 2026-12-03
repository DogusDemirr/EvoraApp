using Evora.Application.Households;
using Evora.Infrastructure.Households;
using Xunit;

namespace Evora.Auth.UnitTests;

public sealed class HouseholdPrimitiveTests
{
    [Theory]
    [InlineData("Ev", null, true)]
    [InlineData("  Doğuş'un evi  ", "Açıklama\nİkinci satır", true)]
    [InlineData(null, null, false)]
    [InlineData(" ", null, false)]
    [InlineData("A", null, false)]
    [InlineData("Bad\tname", null, false)]
    public void ValidatesHouseholdTextWithoutLosingTurkishCharacters(string? name, string? description, bool valid) =>
        Assert.Equal(valid, HouseholdService.ValidText(name, description));
    [Fact]
    public void InvitationUses512RandomBitsAndStableSha256Hash()
    {
        var service = new InvitationTokens(); var a = service.Create(); var b = service.Create();
        Assert.True(HouseholdService.ValidToken(a)); Assert.False(a == b);
        Assert.Equal(64, Convert.FromBase64String(a.Replace('-', '+').Replace('_', '/') + "==").Length);
        Assert.Equal(64, service.Hash(a).Length); Assert.True(service.Hash(a) == service.Hash(a)); Assert.False(service.Hash(a) == service.Hash(b));
    }
}
