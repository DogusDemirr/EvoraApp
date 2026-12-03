using Evora.Application.Finance;
using Xunit;

namespace Evora.Auth.UnitTests;

public sealed class ReportRulesTests
{
    [Theory]
    [InlineData("2024-01-01", "2027-01-01", true)][InlineData("2024-01-01", "2027-01-02", false)]
    [InlineData("2024-02-29", "2027-02-28", true)][InlineData("2024-03-31", "2024-04-01", true)]
    [InlineData("9998-12-01", "9998-12-31", true)][InlineData("1999-12-01", "2000-01-01", false)]
    [InlineData("2024-01-01", "2024-01-01", false)][InlineData("2024-02-01", "2024-01-01", false)]
    public void DateBoundsAndHalfOpenRange(string from, string to, bool valid) => Assert.Equal(valid, ReportRules.Filter(new(DateOnly.Parse(from), DateOnly.Parse(to))));
    [Theory]
    [InlineData(0, 20)][InlineData(1, 101)][InlineData(100001, 20)][InlineData(1, 0)]
    public void PaginationRejectsUnboundedRequests(int page, int size) => Assert.False(ReportRules.Filter(new(new(2024, 1, 1), new(2024, 2, 1), UpcomingPage: page, UpcomingPageSize: size)));
    [Theory]
    [InlineData("0", "0", false, null)][InlineData("10", "0", false, null)][InlineData("10", "100", true, null)]
    [InlineData("150", "100", false, "150.00")][InlineData("-10", "100", false, "-10.00")]
    public void ZeroAndPartialBudgetsHaveNoMisleadingRatio(string spent, string limit, bool partial, string? expected) =>
        Assert.Equal(expected, ReportRules.Percentage(decimal.Parse(spent, System.Globalization.CultureInfo.InvariantCulture), decimal.Parse(limit, System.Globalization.CultureInfo.InvariantCulture), partial));
}
