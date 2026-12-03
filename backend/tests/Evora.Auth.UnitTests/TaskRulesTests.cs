using Evora.Application.Tasks;
using Evora.Domain.Tasks;
using Xunit;

namespace Evora.Auth.UnitTests;

public sealed class TaskRulesTests
{
    [Theory]
    [InlineData(null, false)] [InlineData("", false)] [InlineData("   ", false)]
    [InlineData("Temizlik", true)] [InlineData("  Çöpü çıkar  ", true)] [InlineData("a\nb", false)]
    public void TitleRequiresBoundedNonControlText(string? value, bool valid) => Assert.Equal(valid, TaskRules.Title(value));
    [Fact]
    public void LengthLimitsAndDescriptionControlsAreEnforced()
    {
        Assert.True(TaskRules.Title(new string('a', 150))); Assert.False(TaskRules.Title(new string('a', 151)));
        Assert.True(TaskRules.Description(new string('a', 2000))); Assert.False(TaskRules.Description(new string('a', 2001)));
        Assert.True(TaskRules.Description("Satır\nNot\t")); Assert.False(TaskRules.Description("\0"));
    }
    [Theory]
    [InlineData("Daily", 1, true)] [InlineData("Weekly", 2, true)] [InlineData("Monthly", 366, true)]
    [InlineData("Daily", 0, false)] [InlineData("Monthly", -1, false)] [InlineData("Weekly", 367, false)]
    [InlineData("None", 2, false)] [InlineData("None", 1, true)]
    public void IntervalRules(string recurrence, int interval, bool expected) => Assert.Equal(expected,
        TaskRules.Schedule(DateTimeOffset.Parse("2026-01-31T10:00:00Z"), Enum.Parse<TaskRecurrence>(recurrence), interval));
    [Fact]
    public void DatesMustBeUtcAndRecurringTasksNeedAnAnchor()
    {
        Assert.True(TaskRules.Schedule(null, TaskRecurrence.None, 1));
        Assert.False(TaskRules.Schedule(null, TaskRecurrence.Daily, 1));
        Assert.False(TaskRules.Date(DateTimeOffset.Parse("2026-01-01T10:00:00+03:00")));
        Assert.False(TaskRules.Date(DateTimeOffset.Parse("1999-12-31T00:00:00Z")));
        Assert.False(TaskRules.Date(DateTimeOffset.Parse("9999-01-01T00:00:00Z")));
    }
    [Theory]
    [InlineData("Daily", 2, "2026-02-02T10:00:00Z")]
    [InlineData("Weekly", 2, "2026-02-14T10:00:00Z")]
    [InlineData("Monthly", 1, "2026-02-28T10:00:00Z")]
    [InlineData("Monthly", 2, "2026-03-31T10:00:00Z")]
    public void RecurrenceUsesOriginalUtcAnchor(string type, int step, string expected) =>
        Assert.Equal(DateTimeOffset.Parse(expected), TaskRules.Next(DateTimeOffset.Parse("2026-01-31T10:00:00Z"), Enum.Parse<TaskRecurrence>(type), 1, step));
    [Theory]
    [InlineData("2024-01-29", "2024-02-29")]
    [InlineData("2024-01-30", "2024-02-29")]
    [InlineData("2024-01-31", "2024-02-29")]
    [InlineData("2026-01-29", "2026-02-28")]
    [InlineData("2026-01-30", "2026-02-28")]
    [InlineData("2026-01-31", "2026-02-28")]
    public void MonthEndIsDeterministic(string start, string expected) => Assert.Equal(DateTimeOffset.Parse(expected + "T00:00:00Z"),
        TaskRules.Next(DateTimeOffset.Parse(start + "T00:00:00Z"), TaskRecurrence.Monthly, 1, 1));
    [Fact]
    public void DailyUtcScheduleDoesNotPromiseStableLocalWallTimeAcrossDst()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById("America/New_York");
        var before = DateTimeOffset.Parse("2026-03-07T14:00:00Z"); var after = TaskRules.Next(before, TaskRecurrence.Daily, 1, 1);
        Assert.Equal(9, TimeZoneInfo.ConvertTime(before, zone).Hour); Assert.Equal(10, TimeZoneInfo.ConvertTime(after, zone).Hour);
        Assert.Equal(TimeSpan.Zero, after.Offset);
        var fall = DateTimeOffset.Parse("2026-10-31T13:00:00Z");
        Assert.Equal(9, TimeZoneInfo.ConvertTime(fall, zone).Hour);
        Assert.Equal(8, TimeZoneInfo.ConvertTime(TaskRules.Next(fall, TaskRecurrence.Daily, 1, 1), zone).Hour);
    }
    [Theory]
    [InlineData("Pending", true)] [InlineData("Completed", true)] [InlineData("0", false)] [InlineData("pending", false)] [InlineData("Unknown", false)]
    public void EnumInputRejectsNumbersAndUnknownNames(string input, bool expected) => Assert.Equal(expected, TaskRules.Parse<HouseholdTaskStatus>(input, out _));
    [Theory]
    [InlineData(null)] [InlineData("")] [InlineData("bad")] [InlineData("AAAAAAAAAAA=")]
    public void VersionIsExactlyEightBytes(string? value) => Assert.Equal(value == "AAAAAAAAAAA=", TaskRules.Version(value, out _));
    [Fact]
    public void ScheduleOverflowIsExplicit() => Assert.Throws<ArgumentOutOfRangeException>(() => TaskRules.Next(DateTimeOffset.Parse("9998-12-31T00:00:00Z"), TaskRecurrence.Monthly, 366, 1));
}
