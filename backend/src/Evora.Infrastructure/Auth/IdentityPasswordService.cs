using System.Security.Cryptography;
using Evora.Application.Auth;
using Evora.Domain.Auth;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Evora.Infrastructure.Auth;

public sealed class IdentityPasswordService : IPasswordService
{
    private readonly PasswordHasher<User> hasher;
    private readonly User dummy = new();
    private readonly string dummyHash;
    public IdentityPasswordService(AuthOptions options)
    {
        hasher = new(Options.Create(new PasswordHasherOptions { CompatibilityMode = PasswordHasherCompatibilityMode.IdentityV3, IterationCount = options.PasswordIterations }));
        dummyHash = hasher.HashPassword(dummy, Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)));
    }
    public string Hash(User user, string password) => hasher.HashPassword(user, password);
    public bool Verify(User user, string password, out bool rehash)
    {
        var result = hasher.VerifyHashedPassword(user, user.PasswordHash, password);
        rehash = result == PasswordVerificationResult.SuccessRehashNeeded;
        return result != PasswordVerificationResult.Failed;
    }
    public void VerifyDummy(string password) => _ = hasher.VerifyHashedPassword(dummy, dummyHash, password);
}
