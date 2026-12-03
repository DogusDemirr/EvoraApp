namespace Evora.Application.Shopping;

public static class ShoppingValidation
{
    public const int MaxLists = 200, MaxItems = 500;
    public static bool Name(string? value) => value is not null && value.Trim().Length is >= 1 and <= 100 && !value.Any(char.IsControl);
    public static bool Text(string? value, int max, bool multiline = true) => value is null || value.Length <= max && !value.Any(c => char.IsControl(c) && !(multiline && c is '\r' or '\n' or '\t'));
    public static bool Item(string? name, decimal quantity, string? unit, string? note) =>
        Name(name) && quantity is > 0 and <= 999999999.999m && decimal.Round(quantity, 3) == quantity && Text(unit, 20, false) && Text(note, 500);
    public static bool Paging(int page, int size) => page is >= 1 and <= 10000 && size is >= 1 and <= 100;
    public static bool Version(string? value, out byte[] bytes)
    {
        bytes = new byte[8]; return value is { Length: 12 } && Convert.TryFromBase64String(value, bytes, out var count) && count == 8;
    }
    public static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
