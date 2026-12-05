using System.Security.Claims;
using System.Threading.RateLimiting;
using Evora.Application.Avatars;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.RateLimiting;
namespace Evora.API.Avatars;
public static class AvatarEndpoints
{
    public static IServiceCollection AddAvatarLimits(this IServiceCollection services)
    {
        services.AddOptions<RateLimiterOptions>().Configure(options => {
            options.AddPolicy("avatar-write",c => RateLimitPartition.GetFixedWindowLimiter(c.User.FindFirstValue("sub") ?? "anonymous",_ => new FixedWindowRateLimiterOptions { PermitLimit=5,Window=TimeSpan.FromMinutes(1),QueueLimit=0 }));
            options.AddPolicy("avatar-read",c => RateLimitPartition.GetFixedWindowLimiter(c.User.FindFirstValue("sub") ?? "anonymous",_ => new FixedWindowRateLimiterOptions { PermitLimit=60,Window=TimeSpan.FromMinutes(1),QueueLimit=0 }));
        }); return services;
    }
    public static void MapAvatars(this WebApplication app)
    {
        var group=app.MapGroup("/api/users/me/avatar").RequireAuthorization().WithTags("Profile photo");
        group.MapPost("", async (HttpContext c,AvatarService service,CancellationToken ct) => await Respond(async () => {
            var limit=c.Features.Get<IHttpMaxRequestBodySizeFeature>(); if (limit is {IsReadOnly:false}) limit.MaxRequestBodySize=AvatarPolicy.MaxBytes;
            if (c.Request.ContentLength > AvatarPolicy.MaxBytes) throw new AvatarException(413,"avatar.too_large");
            using var content=new MemoryStream(); var buffer=new byte[65536]; int count;
            while ((count=await c.Request.Body.ReadAsync(buffer,ct))>0) { if(content.Length+count>AvatarPolicy.MaxBytes) throw new AvatarException(413,"avatar.too_large"); await content.WriteAsync(buffer.AsMemory(0,count),ct); }
            await service.UploadAsync(Guid.Parse(c.User.FindFirstValue("sub")!),content.ToArray(),c.Request.Headers["X-Avatar-Extension"].ToString(),c.Request.ContentType ?? "",ct); return Results.NoContent();
        })).RequireRateLimiting("avatar-write").Accepts<byte[]>("image/jpeg","image/png").Produces(204).ProducesProblem(400).ProducesProblem(413).ProducesProblem(415);
        group.MapGet("", async (HttpContext c,AvatarService service,CancellationToken ct) => await Respond(async () => Results.Bytes(await service.ReadAsync(Guid.Parse(c.User.FindFirstValue("sub")!),ct),"image/png"))).RequireRateLimiting("avatar-read").Produces(200,contentType:"image/png");
        group.MapDelete("", async (HttpContext c,AvatarService service,CancellationToken ct) => await Respond(async () => { await service.RemoveAsync(Guid.Parse(c.User.FindFirstValue("sub")!),ct); return Results.NoContent(); })).RequireRateLimiting("avatar-write").Produces(204);
    }
    private static async Task<IResult> Respond(Func<Task<IResult>> action)
    {
        try { return await action(); }
        catch (AvatarException e) { return Results.Problem(statusCode:e.Status,title:"Profile photo operation failed.",extensions:new Dictionary<string,object?> { ["code"]=e.Code }); }
        catch (BadHttpRequestException e) when (e.StatusCode==413) { return Results.Problem(statusCode:413,title:"Profile photo exceeds 5 MB."); }
    }
}
