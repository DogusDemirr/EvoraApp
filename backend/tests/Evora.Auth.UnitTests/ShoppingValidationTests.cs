using System.Globalization;
using Evora.Application.Shopping;
using Xunit;

namespace Evora.Auth.UnitTests;
public sealed class ShoppingValidationTests
{
    [Theory]
    [InlineData("0.001", true)]
    [InlineData("999999999.999", true)]
    [InlineData("0", false)]
    [InlineData("-0.1", false)]
    [InlineData("0.0001", false)]
    [InlineData("1000000000", false)]
    public void QuantityBoundariesAvoidSqlRounding(string value, bool valid) => Assert.Equal(valid, ShoppingValidation.Item("Türk kahvesi", decimal.Parse(value, CultureInfo.InvariantCulture), "kg", null));
    [Fact]
    public void NameTextAndVersionBoundariesAreValidated()
    {
        Assert.True(ShoppingValidation.Name("Çay")); Assert.False(ShoppingValidation.Name("\tÇay")); Assert.False(ShoppingValidation.Name(new string('a', 101)));
        Assert.True(ShoppingValidation.Text("Not\nİkinci satır", 500)); Assert.False(ShoppingValidation.Text("bad\tunit", 20, false));
        Assert.True(ShoppingValidation.Version("AAAAAAAAAAE=", out var bytes)); Assert.Equal(8, bytes.Length);
        Assert.False(ShoppingValidation.Version("*", out _)); Assert.False(ShoppingValidation.Version(null, out _));
    }
}
