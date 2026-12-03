using Evora.Domain.Tasks;

namespace Evora.Application.Tasks;

public static class TaskRules
{
    public static bool Title(string? value) => value is not null && value.Trim().Length is >= 1 and <= 150 && !value.Any(char.IsControl);
    public static bool Description(string? value) => value is null || value.Length <= 2000 && !value.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t'));
    public static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    public static bool Parse<T>(string? value, out T result) where T : struct, Enum =>
        Enum.TryParse(value, false, out result) && Enum.IsDefined(result) && Enum.GetName(result) == value;
    public static bool Date(DateTimeOffset? date) => date is null || date.Value.Offset == TimeSpan.Zero && date.Value.Year is >= 2000 and <= 9998;
    public static bool Schedule(DateTimeOffset? due, TaskRecurrence recurrence, int interval) =>
        Date(due) && interval is >= 1 and <= 366 && (recurrence != TaskRecurrence.None ? due is not null : interval == 1);
    public static bool Version(string? value, out byte[] bytes)
    {
        bytes = new byte[8]; return value is { Length: 12 } && Convert.TryFromBase64String(value, bytes, out var count) && count == 8;
    }
    public static DateTimeOffset Next(DateTimeOffset anchor, TaskRecurrence recurrence, int interval, int step)
    {
        if (anchor.Offset != TimeSpan.Zero || interval is < 1 or > 366 || step < 1) throw new ArgumentOutOfRangeException(nameof(interval));
        var count = checked(interval * step);
        return recurrence switch
        {
            TaskRecurrence.Daily => anchor.AddDays(count),
            TaskRecurrence.Weekly => anchor.AddDays(checked(count * 7)),
            TaskRecurrence.Monthly => anchor.AddMonths(count),
            _ => throw new ArgumentOutOfRangeException(nameof(recurrence)),
        };
    }
}
