using Evora.Domain.Finance;

namespace Evora.Application.Finance;

public static class ScheduleRules
{
    public const int MaximumOccurrences = 100;
    public static bool Definition(DateOnly anchor, FinanceFrequency frequency, int interval, DateOnly? end) =>
        FinanceRules.Date(anchor) && Enum.IsDefined(frequency) && interval is >= 1 and <= 1200 &&
        (end is null || FinanceRules.Date(end.Value) && end >= anchor);

    // Always compute from the original anchor, not from the previous clamped date.
    public static DateOnly? At(DateOnly anchor, FinanceFrequency frequency, int interval, int index)
    {
        if (!Definition(anchor, frequency, interval, null) || index < 0) return null;
        try
        {
            var step = checked(interval * index);
            var date = frequency switch
            {
                FinanceFrequency.Daily => anchor.AddDays(step),
                FinanceFrequency.Weekly => anchor.AddDays(checked(step * 7)),
                _ => anchor.AddMonths(step)
            };
            return FinanceRules.Date(date) ? date : null;
        }
        catch (ArgumentOutOfRangeException) { return null; }
        catch (OverflowException) { return null; }
    }

    public static DateOnly? Next(DateOnly anchor, FinanceFrequency frequency, int interval, DateOnly from, DateOnly? end)
    {
        if (!Definition(anchor, frequency, interval, end) || !FinanceRules.Date(from)) return null;
        var distance = frequency == FinanceFrequency.Monthly
            ? (from.Year - anchor.Year) * 12 + from.Month - anchor.Month
            : from.DayNumber - anchor.DayNumber;
        var divisor = frequency == FinanceFrequency.Weekly ? interval * 7 : interval;
        var index = Math.Max(0, distance / divisor);
        var date = At(anchor, frequency, interval, index);
        if (date < from) date = At(anchor, frequency, interval, index + 1);
        return date is { } d && (end is null || d <= end) ? d : null;
    }

    // Bounds reject, rather than silently truncate, a catch-up request.
    public static bool Range(DateOnly from, DateOnly to) => FinanceRules.Date(from) && FinanceRules.Date(to) && to > from && to.DayNumber - from.DayNumber <= 366;
    public static IReadOnlyList<DateOnly>? Dates(RecurringExpense s, DateOnly from, DateOnly to)
    {
        if (!Range(from, to)) return null;
        List<DateOnly> dates = [];
        var cursor = from < s.ActiveFrom ? s.ActiveFrom : from;
        while (Next(s.AnchorDate, s.Frequency, s.Interval, cursor, s.EndDate) is { } d && d < to)
        {
            dates.Add(d); if (dates.Count > MaximumOccurrences) return null;
            cursor = d.AddDays(1);
        }
        return dates;
    }
}
