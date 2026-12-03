using System.Net.Mail;

namespace Evora.Application.Auth;

public static class AuthValidation
{
    public static string NormalizeEmail(string email) => email.Trim().ToUpperInvariant();
    public static bool Email(string? email) => email is { Length: <= 254 } &&
        MailAddress.TryCreate(email.Trim(), out var address) && address.Address == email.Trim() &&
        !email.Contains('\r') && !email.Contains('\n');
    public static bool Password(string? password) => password is { Length: >= 12 and <= 128 } && password.Distinct().Count() >= 4;
    public static bool Token(string? token) => token is { Length: 86 } && token.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');
}
