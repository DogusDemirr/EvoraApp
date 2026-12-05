using Evora.Application.Avatars;
using Evora.Domain.Auth;
using Evora.Infrastructure.Avatars;
using SkiaSharp;
using Xunit;

namespace Evora.Auth.UnitTests;
public sealed class AvatarTests
{
    private static byte[] Image(SKEncodedImageFormat format, int width = 20, int height = 10)
    {
        using var bitmap = new SKBitmap(width,height); bitmap.Erase(SKColors.Coral);
        using var image = SKImage.FromBitmap(bitmap); using var data = image.Encode(format,90); return data.ToArray();
    }
    [Theory]
    [InlineData(SKEncodedImageFormat.Png,"png","image/png")]
    [InlineData(SKEncodedImageFormat.Jpeg,"jpg","image/jpeg")]
    public void ReencodesRealPixelsToSquarePngAndDiscardsAppendedMetadata(SKEncodedImageFormat format,string extension,string mime)
    {
        var original = Image(format).Concat("PRIVATE-GPS-MARKER"u8.ToArray()).ToArray();
        var output = new SkiaAvatarCodec().Sanitize(original,extension,mime);
        using var decoded = SKBitmap.Decode(output); Assert.NotNull(decoded); Assert.Equal(256,decoded.Width); Assert.Equal(256,decoded.Height);
        Assert.DoesNotContain("PRIVATE-GPS-MARKER",System.Text.Encoding.UTF8.GetString(output));
        Assert.Equal(new byte[]{137,80,78,71,13,10,26,10},output[..8]);
    }
    [Theory]
    [InlineData("exe","image/png")]
    [InlineData("../png","image/png")]
    [InlineData("png","image/jpeg")]
    [InlineData("jpg","image/jpeg")]
    public void RejectsExtensionMimeOrSignatureMismatch(string extension,string mime)
    { Assert.Equal(415,Assert.Throws<AvatarException>(()=>new SkiaAvatarCodec().Sanitize(Image(SKEncodedImageFormat.Png),extension,mime)).Status); }
    [Fact]
    public void RejectsSignatureWithoutDecodableImage()
    { Assert.Equal(400,Assert.Throws<AvatarException>(()=>new SkiaAvatarCodec().Sanitize([137,80,78,71,13,10,26,10],"png","image/png")).Status); }
    [Fact]
    public void RejectsExcessiveDimensionsBeforePixelAllocation()
    { Assert.Equal("avatar.dimensions",Assert.Throws<AvatarException>(()=>new SkiaAvatarCodec().Sanitize(Image(SKEncodedImageFormat.Png,4097,1),"png","image/png")).Code); }
    [Fact]
    public async Task SizeLimitIsCheckedBeforeCodecOrStorage()
    {
        var files = new Files(); var service = Service(files);
        var error = await Assert.ThrowsAsync<AvatarException>(()=>service.UploadAsync(Guid.NewGuid(),new byte[AvatarPolicy.MaxBytes+1],"png","image/png",TestContext.Current.CancellationToken));
        Assert.Equal(413,error.Status); Assert.Empty(files.Written);
    }
    [Fact]
    public async Task ReplacementCommitsReferenceBeforeRetiringOldFile()
    {
        var files = new Files(); var store = new Store(); var service = Service(files,store);
        await service.UploadAsync(store.User.Id,Image(SKEncodedImageFormat.Png),"png","image/png",TestContext.Current.CancellationToken);
        Assert.True(store.Committed); Assert.Contains("old.png",files.Retired); Assert.Equal(files.Written.Single(),store.User.AvatarKey);
    }
    [Fact]
    public async Task UnknownCommitOutcomeNeverDeletesPossiblyCommittedPhoto()
    {
        var files = new Files(); var store = new Store { FailCommit=true }; var service = Service(files,store);
        await Assert.ThrowsAsync<IOException>(()=>service.UploadAsync(store.User.Id,Image(SKEncodedImageFormat.Png),"png","image/png",TestContext.Current.CancellationToken));
        Assert.Single(files.Written); Assert.Empty(files.Retired);
    }
    [Fact]
    public async Task FailedWriteDoesNotChangeExistingReference()
    {
        var files = new Files { FailWrite=true }; var store = new Store();
        await Assert.ThrowsAsync<IOException>(()=>Service(files,store).UploadAsync(store.User.Id,Image(SKEncodedImageFormat.Png),"png","image/png",TestContext.Current.CancellationToken));
        Assert.Equal("old.png",store.User.AvatarKey); Assert.False(store.Committed); Assert.Empty(files.Retired);
    }
    [Fact]
    public async Task NonDevelopmentPolicyBlocksAllOperations()
    {
        var service = new AvatarService(new Store(),new SkiaAvatarCodec(),new Files(),new AvatarPolicy(false),TimeProvider.System);
        Assert.Equal(503,(await Assert.ThrowsAsync<AvatarException>(()=>service.ReadAsync(Guid.NewGuid(),TestContext.Current.CancellationToken))).Status);
        Assert.Equal(503,(await Assert.ThrowsAsync<AvatarException>(()=>service.RemoveAsync(Guid.NewGuid(),TestContext.Current.CancellationToken))).Status);
        Assert.Equal(503,(await Assert.ThrowsAsync<AvatarException>(()=>service.UploadAsync(Guid.NewGuid(),[],"png","image/png",TestContext.Current.CancellationToken))).Status);
    }
    private static AvatarService Service(Files files, Store? store=null) => new(store??new Store(),new SkiaAvatarCodec(),files,new AvatarPolicy(true),TimeProvider.System);
    private sealed class Store : IAvatarStore,IAvatarLease
    {
        public User User { get; } = new() { Id=Guid.NewGuid(),AvatarKey="old.png",Email="unit@example.test",NormalizedEmail="UNIT@EXAMPLE.TEST",PasswordHash="unit-only",DisplayName="Unit" };
        public bool FailCommit {get;init;} public bool Committed {get;private set;}
        public Task<IAvatarLease> LockAsync(Guid id,CancellationToken ct)=>Task.FromResult<IAvatarLease>(this);
        public Task CommitAsync(CancellationToken ct) { if(FailCommit) throw new IOException(); Committed=true; return Task.CompletedTask; }
        public ValueTask DisposeAsync()=>ValueTask.CompletedTask;
    }
    private sealed class Files : IAvatarFiles
    {
        public List<string> Written {get;}=[]; public List<string> Retired {get;}=[]; public bool FailWrite {get;init;}
        public Task WriteAsync(string key,byte[] data,CancellationToken ct) { if(FailWrite) throw new IOException(); Written.Add(key); return Task.CompletedTask; }
        public Task<byte[]> ReadAsync(string key,CancellationToken ct)=>Task.FromResult(Array.Empty<byte>());
        public void Retire(string key)=>Retired.Add(key);
    }
}
