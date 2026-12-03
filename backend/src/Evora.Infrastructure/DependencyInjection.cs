using Evora.Application.Abstractions;
using Evora.Application.Households;
using Evora.Application.Shopping;
using Evora.Application.Tasks;
using Evora.Application.Finance;
using Evora.Infrastructure.Households;
using Evora.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Evora.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddDbContext<EvoraDbContext>(options =>
        {
            var connection = configuration.GetConnectionString("Evora");
            if (string.IsNullOrWhiteSpace(connection))
                throw new InvalidOperationException("ConnectionStrings__Evora must be configured.");
            options.UseSqlServer(connection, sql => sql.CommandTimeout(5));
        });
        services.AddScoped<IDatabaseProbe, SqlServerDatabaseProbe>();
        services.AddScoped<IHouseholdStore, SqlHouseholdStore>();
        services.AddScoped<IShoppingStore, SqlShoppingStore>();
        services.AddScoped<ShoppingService>();
        services.AddScoped<ITaskStore, SqlTaskStore>();
        services.AddScoped<TaskService>();
        services.AddScoped<IFinanceStore, SqlFinanceStore>();
        services.AddScoped<IFinanceReports, SqlFinanceReports>();
        services.AddScoped<FinanceService>();
        services.AddScoped<HouseholdService>();
        services.AddSingleton<IInvitationTokens, InvitationTokens>();
        return services;
    }
}
