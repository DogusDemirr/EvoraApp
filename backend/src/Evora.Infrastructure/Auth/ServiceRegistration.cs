using Evora.Application.Auth;
using Evora.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace Evora.Infrastructure.Auth;

public static class ServiceRegistration
{
    public static IServiceCollection AddAuthServices(this IServiceCollection services)
    {
        services.AddSingleton(provider => AuthOptions.Load(provider.GetRequiredService<IConfiguration>()));
        services.AddSingleton(provider => provider.GetRequiredService<AuthOptions>().Policy);
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IPasswordService, IdentityPasswordService>();
        services.AddSingleton<ITokenService, JwtTokenService>();
        services.AddSingleton<DevelopmentResetInbox>();
        services.AddSingleton<IPasswordResetDelivery>(provider => provider.GetRequiredService<IHostEnvironment>().IsDevelopment() && provider.GetRequiredService<AuthOptions>().DevelopmentResetKey.Length >= 32
            ? provider.GetRequiredService<DevelopmentResetInbox>() : new UnavailableResetDelivery());
        services.AddScoped<IAuthAuditLogger, SecurityAuditLogger>();
        services.AddScoped<IAuthStore, SqlAuthStore>(); services.AddScoped<AuthService>();
        return services;
    }
}
