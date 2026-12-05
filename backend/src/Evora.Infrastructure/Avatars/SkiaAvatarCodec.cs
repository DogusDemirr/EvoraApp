using Evora.Application.Avatars;
using SkiaSharp;
namespace Evora.Infrastructure.Avatars;
public sealed class SkiaAvatarCodec : IAvatarCodec
{
    public byte[] Sanitize(byte[] content, string extension, string mime)
    {
        extension = extension.ToLowerInvariant();
        var png = extension == "png" && mime == "image/png" && content.AsSpan().StartsWith(new byte[] {137,80,78,71,13,10,26,10});
        var jpeg = (extension is "jpg" or "jpeg") && mime == "image/jpeg" && content.AsSpan().StartsWith(new byte[] {255,216,255});
        if (!png && !jpeg) throw new AvatarException(415, "avatar.unsupported_image");
        using var data = SKData.CreateCopy(content); using var codec = SKCodec.Create(data);
        if (codec is null || codec.EncodedFormat != (png ? SKEncodedImageFormat.Png : SKEncodedImageFormat.Jpeg) || codec.FrameCount > 1) throw new AvatarException(400, "avatar.invalid_image");
        var info = codec.Info;
        if (info.Width is < 1 or > 4096 || info.Height is < 1 or > 4096 || (long)info.Width * info.Height > 16_000_000) throw new AvatarException(400, "avatar.dimensions");
        using var bitmap = new SKBitmap(new SKImageInfo(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul));
        if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success) throw new AvatarException(400, "avatar.invalid_image");
        // New pixels discard original metadata, EXIF/GPS and appended content.
        using var output = new SKBitmap(new SKImageInfo(256,256,SKColorType.Rgba8888,SKAlphaType.Premul));
        using (var canvas = new SKCanvas(output)) {
            canvas.Clear(SKColors.Transparent);
            var swap = codec.EncodedOrigin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
            var w = swap ? info.Height : info.Width; var h = swap ? info.Width : info.Height;
            var scale = 256f / Math.Min(w,h); canvas.Translate((256-w*scale)/2,(256-h*scale)/2); canvas.Scale(scale);
            switch (codec.EncodedOrigin) {
                case SKEncodedOrigin.TopRight: canvas.Translate(w,0); canvas.Scale(-1,1); break;
                case SKEncodedOrigin.BottomRight: canvas.Translate(w,h); canvas.RotateDegrees(180); break;
                case SKEncodedOrigin.BottomLeft: canvas.Translate(0,h); canvas.Scale(1,-1); break;
                case SKEncodedOrigin.LeftTop: canvas.RotateDegrees(90); canvas.Scale(1,-1); break;
                case SKEncodedOrigin.RightTop: canvas.Translate(w,0); canvas.RotateDegrees(90); break;
                case SKEncodedOrigin.RightBottom: canvas.Translate(w,h); canvas.RotateDegrees(90); canvas.Scale(-1,1); break;
                case SKEncodedOrigin.LeftBottom: canvas.Translate(0,h); canvas.RotateDegrees(-90); break;
            }
            canvas.DrawBitmap(bitmap,0,0,new SKSamplingOptions(SKFilterMode.Linear,SKMipmapMode.None));
        }
        using var image = SKImage.FromBitmap(output); using var encoded = image.Encode(SKEncodedImageFormat.Png,100); return encoded.ToArray();
    }
}
