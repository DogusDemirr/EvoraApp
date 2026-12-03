using System.Security.Cryptography;
using System.Text;
using Evora.Application.Households;

namespace Evora.Infrastructure.Households;

public sealed class InvitationTokens : IInvitationTokens
{
    public string Create() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
