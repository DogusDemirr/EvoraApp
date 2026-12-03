using Evora.Application.Finance;
using Evora.Domain.Finance;
using Xunit;

namespace Evora.Auth.UnitTests;

public sealed class FinanceRulesTests
{
    [Theory]
    [InlineData("0.10", "TRY", "0.10")]
    [InlineData("1234.50", "EUR", "1234.50")]
    [InlineData("1234", "JPY", "1234")]
    [InlineData("1.234", "KWD", "1.234")]
    [InlineData("1.234", "BHD", "1.234")]
    [InlineData("1.2345", "CLF", "1.2345")]
    [InlineData("999999999999.99", "USD", "999999999999.99")]
    [InlineData("1.2300", "GBP", "1.23")]
    public void ExactInvariantDecimalUsesCurrencyMinorUnits(string value, string currency, string expected)
    {
        Assert.True(FinanceRules.Money(value, currency, false, out var amount)); Assert.Equal(expected, FinanceRules.Amount(amount, currency));
    }
    [Theory]
    [InlineData("0", "TRY")][InlineData("-1", "TRY")][InlineData("+1", "TRY")][InlineData("01.0", "TRY")]
    [InlineData("1,25", "TRY")][InlineData("1e2", "TRY")][InlineData("NaN", "TRY")][InlineData(" 1", "TRY")]
    [InlineData("1.001", "TRY")][InlineData("1.00001", "CLF")][InlineData("1.1", "JPY")][InlineData("1000000000000", "EUR")]
    [InlineData("1", "XYZ")][InlineData("1", "try")][InlineData(null, "EUR")][InlineData("1", null)]
    public void InvalidAmountsNeverReachSqlRounding(string? value, string? currency) => Assert.False(FinanceRules.Money(value, currency, false, out _));
    [Fact] public void BudgetMayBeZeroButExpenseMayNot() { Assert.True(FinanceRules.Money("0", "TRY", true, out _)); Assert.False(FinanceRules.Money("0", "TRY", false, out _)); }
    [Fact] public void DecimalAdditionIsExact() { Assert.True(FinanceRules.Money("0.1", "TRY", false, out var a)); Assert.True(FinanceRules.Money("0.2", "TRY", false, out var b)); Assert.Equal("0.30", FinanceRules.Amount(a + b, "TRY")); }
    [Theory]
    [InlineData(2026, 1, 1, 2026, 2, 1, true)][InlineData(2024, 2, 1, 2024, 3, 1, true)]
    [InlineData(2026, 1, 2, 2026, 2, 1, false)][InlineData(2026, 1, 1, 2026, 3, 1, false)]
    public void MonthlyBudgetIsHalfOpen(int y, int m, int d, int ey, int em, int ed, bool valid) => Assert.Equal(valid, FinanceRules.Period(new(y, m, d), new(ey, em, ed)));
    [Theory][InlineData("UTC", true)][InlineData("Europe/Istanbul", true)][InlineData("America/New_York", true)][InlineData("Turkey Standard Time", false)][InlineData("invalid/zone", false)][InlineData(null, false)]
    public void ExplicitIanaZoneRequired(string? zone, bool valid) => Assert.Equal(valid, FinanceRules.TimeZone(zone));
    [Fact] public void PagingAndDateRangesAreBounded()
    {
        Assert.True(FinanceRules.Filter(new(1, 100, new(2026, 1, 1), new(2026, 2, 1))));
        Assert.False(FinanceRules.Filter(new(0))); Assert.False(FinanceRules.Filter(new(PageSize: 101)));
        Assert.False(FinanceRules.Filter(new(FromDate: new(2026, 2, 1), ToDateExclusive: new(2026, 2, 1))));
        Assert.False(FinanceRules.Filter(new(Status: (FinanceState)99)));
        Assert.False(FinanceRules.Date(new(1999, 12, 31))); Assert.True(FinanceRules.Date(new(2000, 1, 1)));
    }
    [Fact] public void StrongCanonicalVersionAndCodeValidation()
    {
        Assert.True(FinanceRules.Version(Convert.ToBase64String(new byte[8]), out _));
        Assert.False(FinanceRules.Version("*", out _)); Assert.False(FinanceRules.Version("invalid", out _));
        Assert.True(FinanceRules.Code("GROCERIES")); Assert.False(FinanceRules.Code("market")); Assert.False(FinanceRules.Code("A\nB"));
        Assert.False(FinanceRules.Text("bad\0value", 160));
    }
}
