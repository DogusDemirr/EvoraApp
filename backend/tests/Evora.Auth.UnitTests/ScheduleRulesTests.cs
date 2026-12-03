using Evora.Application.Finance;
using Evora.Domain.Finance;
using Xunit;

namespace Evora.Auth.UnitTests;

public sealed class ScheduleRulesTests
{
    [Theory]
    [InlineData(0, 1, 0, "2024-01-31")][InlineData(0, 2, 2, "2024-02-04")]
    [InlineData(1, 1, 1, "2024-02-07")][InlineData(1, 2, 2, "2024-02-28")]
    [InlineData(2, 1, 1, "2024-02-29")][InlineData(2, 1, 2, "2024-03-31")]
    [InlineData(2, 12, 1, "2025-01-31")][InlineData(2, 1, 13, "2025-02-28")]
    public void AnchorBasedCalendar(int f, int interval, int index, string expected) =>
        Assert.Equal(DateOnly.Parse(expected), ScheduleRules.At(new(2024, 1, 31), (FinanceFrequency)f, interval, index));

    [Theory]
    [InlineData("2024-03-30", "2024-03-30")][InlineData("2024-03-31", "2024-03-31")]
    [InlineData("2024-10-27", "2024-10-27")][InlineData("2024-12-31", "2024-12-31")]
    public void DstAndYearBoundariesRemainCalendarDates(string from, string expected)
    {
        // No conversion of a financial calendar day to an ambiguous/nonexistent wall-clock instant.
        Assert.Equal(DateOnly.Parse(expected), ScheduleRules.Next(new(2024, 1, 1), FinanceFrequency.Daily, 1, DateOnly.Parse(from), null));
    }
    [Theory]
    [InlineData(0)][InlineData(-1)][InlineData(1201)][InlineData(int.MaxValue)]
    public void IntervalIsBounded(int interval) => Assert.False(ScheduleRules.Definition(new(2024, 1, 1), FinanceFrequency.Monthly, interval, null));
    [Theory]
    [InlineData("2024-01-01", "2024-01-31")][InlineData("2024-02-01", "2024-02-29")]
    [InlineData("2024-03-01", "2024-03-31")][InlineData("2024-04-01", "2024-04-30")]
    public void NextUsesOriginalMonthAnchor(string from, string expected) =>
        Assert.Equal(DateOnly.Parse(expected), ScheduleRules.Next(new(2024, 1, 31), FinanceFrequency.Monthly, 1, DateOnly.Parse(from), null));
    [Fact]
    public void LeapDayAnnualDoesNotDrift() => Assert.Equal(new DateOnly(2028, 2, 29), ScheduleRules.At(new(2024, 2, 29), FinanceFrequency.Monthly, 12, 4));
    [Fact]
    public void InvalidAndOverflowDatesAreRejected()
    {
        Assert.Null(ScheduleRules.At(new(9998, 12, 31), FinanceFrequency.Daily, 1, 1));
        Assert.Null(ScheduleRules.At(new(2024, 1, 1), FinanceFrequency.Weekly, 1200, int.MaxValue));
        Assert.Null(ScheduleRules.At(default, FinanceFrequency.Monthly, 1, 0));
        Assert.False(ScheduleRules.Definition(new(2024, 2, 1), FinanceFrequency.Daily, 1, new(2024, 1, 1)));
        Assert.False(ScheduleRules.Definition(new(2024, 1, 1), (FinanceFrequency)3, 1, null));
    }
    [Fact]
    public void EndInclusiveAndHalfOpenRange()
    {
        var s = new RecurringExpense { AnchorDate = new(2024, 1, 31), ActiveFrom = new(2024, 1, 31), Frequency = FinanceFrequency.Monthly, Interval = 1, EndDate = new(2024, 3, 31) };
        Assert.Equal([new DateOnly(2024, 1, 31), new(2024, 2, 29)], ScheduleRules.Dates(s, new(2024, 1, 1), new(2024, 3, 31)));
        Assert.Null(ScheduleRules.Next(s.AnchorDate, s.Frequency, 1, new(2024, 4, 1), s.EndDate));
    }
    [Fact]
    public void ResumeSkipsGapAndCatchUpNeverSilentlyTruncates()
    {
        var s = new RecurringExpense { AnchorDate = new(2024, 1, 1), ActiveFrom = new(2024, 3, 1), Frequency = FinanceFrequency.Daily, Interval = 1 };
        Assert.Equal([new DateOnly(2024, 3, 1)], ScheduleRules.Dates(s, new(2024, 1, 1), new(2024, 3, 2)));
        Assert.Null(ScheduleRules.Dates(s, new(2024, 3, 1), new(2024, 12, 1)));
        Assert.Null(ScheduleRules.Dates(s, new(2024, 1, 1), new(2025, 1, 2)));
        Assert.Null(ScheduleRules.Dates(s, new(2024, 1, 1), new(2024, 1, 1)));
    }
}
