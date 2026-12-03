using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Evora.Application.Auth;
using Evora.Domain.Auth;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Evora.Infrastructure.Auth;

public sealed class JwtTokenService(AuthOptions options) : ITokenService
{
    public string CreateOpaqueToken() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(64));
    public string HashOpaqueToken(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    public string CreateAccessToken(User user, Guid familyId, DateTimeOffset now) => new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
    {
        Issuer = options.Issuer, Audience = options.Audience,
        Subject = new ClaimsIdentity([
            new Claim("sub", user.Id.ToString()), new Claim("sid", familyId.ToString()),
            new Claim("ver", user.SecurityStamp.ToString()), new Claim("jti", Guid.NewGuid().ToString()),
            new Claim("client_id", options.Audience),
        ]),
        IssuedAt = now.UtcDateTime, NotBefore = now.UtcDateTime, Expires = (now + options.Policy.AccessLifetime).UtcDateTime,
        SigningCredentials = new(new SymmetricSecurityKey(options.GetSigningKey()), SecurityAlgorithms.HmacSha256),
        TokenType = "at+jwt",
    });
}
