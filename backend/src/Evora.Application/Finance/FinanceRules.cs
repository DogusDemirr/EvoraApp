using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Evora.Application.Finance;

public static partial class FinanceRules
{
    // Supported subset of ISO 4217 List One, SIX, verified 2026-12-02. Not an FX table.
    public static IReadOnlyDictionary<string, int> Currencies { get; } = new System.Collections.ObjectModel.ReadOnlyDictionary<string, int>(
        new Dictionary<string, int>(StringComparer.Ordinal) { ["TRY"] = 2, ["EUR"] = 2, ["USD"] = 2, ["GBP"] = 2, ["CHF"] = 2, ["JPY"] = 0, ["KWD"] = 3, ["BHD"] = 3, ["CLF"] = 4 });
    public static IReadOnlyList<string> DefaultCategories { get; } = Array.AsReadOnly(new[] { "BILLS", "GROCERIES", "RENT", "DUES", "INTERNET", "TRANSPORT", "FUEL", "OTHER" });
    public static bool Money(string? text, string? currency, bool zero, out decimal amount)
    {
        amount = 0;
        return currency is not null && Currencies.TryGetValue(currency, out var scale) && text is not null && AmountPattern().IsMatch(text) &&
            decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out amount) &&
            amount <= 999999999999.9999m && (zero ? amount >= 0 : amount > 0) && decimal.Round(amount, scale) == amount;
    }
    public static string Amount(decimal amount, string currency) => amount.ToString("F" + Currencies[currency], CultureInfo.InvariantCulture);
    public static bool Date(DateOnly value) => value.Year is >= 2000 and <= 9998;
    public static bool Period(DateOnly start, DateOnly end) => Date(start) && Date(end) && start.Day == 1 && start.AddMonths(1) == end;
    public static bool TimeZone(string? value) => value is { Length: >= 1 and <= 64 } &&
        (value == "UTC" || TimeZoneInfo.TryConvertIanaIdToWindowsId(value, out _)) && TimeZoneInfo.TryFindSystemTimeZoneById(value, out _);
    public static bool Text(string? value, int max, bool required = false) =>
        (!required || !string.IsNullOrWhiteSpace(value)) && (value is null || value.Length <= max && !value.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t')));
    public static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    public static bool Code(string? value) => value is not null && CodePattern().IsMatch(value);
    public static bool Parse<T>(string? value, out T result) where T : struct, Enum => Enum.TryParse(value, false, out result) && Enum.IsDefined(result) && Enum.GetName(result) == value;
    public static bool Version(string? value, out byte[] bytes)
    {
        bytes = new byte[8]; return value is { Length: 12 } && Convert.TryFromBase64String(value, bytes, out var n) && n == 8 && Convert.ToBase64String(bytes) == value;
    }
    public static bool Filter(FinanceFilter f) => f.Page is >= 1 and <= 100000 && f.PageSize is >= 1 and <= 100 &&
        (f.FromDate is null || Date(f.FromDate.Value)) && (f.ToDateExclusive is null || Date(f.ToDateExclusive.Value)) &&
        (f.FromDate is null || f.ToDateExclusive is null || f.FromDate < f.ToDateExclusive) && (f.Status is null || Enum.IsDefined(f.Status.Value)) && f.CategoryId != Guid.Empty;
    public static string Fingerprint(params object?[] values) => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(values)));
    public static string CanonicalAmount(decimal value) => value.ToString("0.0000", CultureInfo.InvariantCulture);
    [GeneratedRegex(@"^(0|[1-9][0-9]{0,11})(\.[0-9]{1,4})?$", RegexOptions.CultureInvariant)] private static partial Regex AmountPattern();
    [GeneratedRegex(@"^[A-Z][A-Z0-9_]{1,31}$", RegexOptions.CultureInvariant)] private static partial Regex CodePattern();
}
