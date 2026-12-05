using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Evora.Application.Avatars;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;
using Xunit;

namespace Evora.Auth.IntegrationTests;
public sealed class AvatarSqlTests
{
    private const string Path = "/api/users/me/avatar";
    private static byte[] Photo()
    {
        using var bitmap = new SKBitmap(24,32); bitmap.Erase(SKColors.Teal);
        using var image = SKImage.FromBitmap(bitmap); using var data = image.Encode(SKEncodedImageFormat.Png,100); return data.ToArray();
    }
    private static async Task<HttpClient> Actor(SqlAuthApp app)
    {
        var client=app.Client(); var user=await app.RegisterAsync(client); var tokens=await SqlAuthApp.LoginAsync(client,user.Email,user.Password);
        client.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",tokens.AccessToken); return client;
    }
    private static Task<HttpResponseMessage> Upload(HttpClient client, byte[] bytes,string extension="png",string mime="image/png")
    {
        var content=new ByteArrayContent(bytes); content.Headers.ContentType=new MediaTypeHeaderValue(mime); content.Headers.Add("X-Avatar-Extension",extension);
        return client.PostAsync(Path,content,SqlAuthApp.CT);
    }
    [Fact]
    public async Task UploadReplaceReadDeletePersistMetadataOnlyAndRetireOldFiles()
    {
        await using var app=new SqlAuthApp(); await app.ProveSqlAsync(); using var client=await Actor(app);
        Assert.Equal(HttpStatusCode.NotFound,(await client.GetAsync(Path,SqlAuthApp.CT)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,(await Upload(client,Photo())).StatusCode);
        var ownerId=Guid.Parse((await client.GetFromJsonAsync<Me>("/api/auth/me",SqlAuthApp.CT))!.Id);
        await using var db=app.Db(); var first=await db.Users.AsNoTracking().SingleAsync(u=>u.Id==ownerId,SqlAuthApp.CT);
        Assert.NotNull(first.AvatarKey); Assert.True(first.AvatarBytes>0); Assert.NotNull(first.AvatarUpdatedAt);
        Assert.True(File.Exists(System.IO.Path.Combine(app.AvatarRoot,first.AvatarKey)));
        using var read=await client.GetAsync(Path,SqlAuthApp.CT); Assert.Equal(HttpStatusCode.OK,read.StatusCode); Assert.Equal("image/png",read.Content.Headers.ContentType!.MediaType);
        Assert.True(read.Headers.CacheControl!.NoStore); Assert.Contains("nosniff",read.Headers.GetValues("X-Content-Type-Options"));
        using var decoded=SKBitmap.Decode(await read.Content.ReadAsByteArrayAsync(SqlAuthApp.CT)); Assert.Equal(256,decoded.Width); Assert.Equal(256,decoded.Height);
        using var reopened=app.Client(); reopened.DefaultRequestHeaders.Authorization=client.DefaultRequestHeaders.Authorization;
        Assert.Equal(HttpStatusCode.OK,(await reopened.GetAsync(Path,SqlAuthApp.CT)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,(await Upload(client,Photo())).StatusCode);
        Assert.False(File.Exists(System.IO.Path.Combine(app.AvatarRoot,first.AvatarKey))); Assert.Single(Directory.GetFiles(app.AvatarRoot));
        Assert.Equal(HttpStatusCode.NoContent,(await client.DeleteAsync(Path,SqlAuthApp.CT)).StatusCode);
        Assert.Empty(Directory.GetFiles(app.AvatarRoot)); Assert.Equal(HttpStatusCode.NotFound,(await client.GetAsync(Path,SqlAuthApp.CT)).StatusCode);
        var removed=await db.Users.AsNoTracking().SingleAsync(u=>u.Id==first.Id,SqlAuthApp.CT); Assert.Null(removed.AvatarKey); Assert.Null(removed.AvatarBytes); Assert.Null(removed.AvatarUpdatedAt);
    }
    private sealed record Me(string Id);
    [Fact]
    public async Task OtherAccountCannotReadOrTargetAnOwnersPhoto()
    {
        await using var app=new SqlAuthApp(); using var owner=await Actor(app); using var other=await Actor(app);
        Assert.Equal(HttpStatusCode.NoContent,(await Upload(owner,Photo())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await other.GetAsync(Path,SqlAuthApp.CT)).StatusCode);
        var ownerId=(await owner.GetFromJsonAsync<Me>("/api/auth/me",SqlAuthApp.CT))!.Id;
        Assert.Equal(HttpStatusCode.NotFound,(await other.DeleteAsync($"/api/users/{ownerId}/avatar",SqlAuthApp.CT)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,(await other.DeleteAsync(Path,SqlAuthApp.CT)).StatusCode);
        Assert.Equal(HttpStatusCode.OK,(await owner.GetAsync(Path,SqlAuthApp.CT)).StatusCode);
    }
    [Theory]
    [InlineData("GET")][InlineData("POST")][InlineData("DELETE")]
    public async Task AnonymousAccessIsDenied(string method)
    {
        await using var app=new SqlAuthApp(); using var client=app.Client(); using var request=new HttpRequestMessage(new HttpMethod(method),Path);
        Assert.Equal(HttpStatusCode.Unauthorized,(await client.SendAsync(request,SqlAuthApp.CT)).StatusCode);
    }
    [Theory]
    [InlineData("exe","image/png",415)]
    [InlineData("png","image/jpeg",415)]
    [InlineData("png","image/png",400)]
    public async Task RejectsInvalidContentWithoutWritingMetadata(string extension,string mime,int expected)
    {
        await using var app=new SqlAuthApp(); using var client=await Actor(app);
        var bytes=expected==400?new byte[]{137,80,78,71,13,10,26,10}:Photo();
        Assert.Equal(expected,(int)(await Upload(client,bytes,extension,mime)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await client.GetAsync(Path,SqlAuthApp.CT)).StatusCode); Assert.False(Directory.Exists(app.AvatarRoot));
    }
    [Fact]
    public async Task EnforcesFiveMiBAndWriteRateLimit()
    {
        await using var app=new SqlAuthApp(); using var client=await Actor(app);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge,(await Upload(client,new byte[AvatarPolicy.MaxBytes+1])).StatusCode);
        var exact=new byte[AvatarPolicy.MaxBytes]; Photo().CopyTo(exact,0);
        Assert.Equal(HttpStatusCode.NoContent,(await Upload(client,exact)).StatusCode);
        for(var i=0;i<3;i++) Assert.Equal(HttpStatusCode.NoContent,(await client.DeleteAsync(Path,SqlAuthApp.CT)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests,(await client.DeleteAsync(Path,SqlAuthApp.CT)).StatusCode);
    }
    [Fact]
    public async Task ProductionIsExplicitlyUnavailable()
    {
        await using var app=new SqlAuthApp(production:true); using var client=await Actor(app);
        Assert.Equal(HttpStatusCode.ServiceUnavailable,(await client.GetAsync(Path,SqlAuthApp.CT)).StatusCode);
        Assert.Equal(HttpStatusCode.ServiceUnavailable,(await Upload(client,Photo())).StatusCode);
        Assert.Equal(HttpStatusCode.ServiceUnavailable,(await client.DeleteAsync(Path,SqlAuthApp.CT)).StatusCode);
        Assert.False(Directory.Exists(app.AvatarRoot));
    }
}
