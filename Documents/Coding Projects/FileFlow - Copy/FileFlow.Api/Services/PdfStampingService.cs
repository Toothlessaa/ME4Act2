using PdfSharpCore.Drawing;
using PdfSharpCore.Pdf.IO;
using SixLabors.ImageSharp;

namespace FileFlow.Api.Services;

public class PdfStampingService : IPdfStampingService
{
    private const double MinStampScale = 0.5;
    private const double MaxStampScale = 2;

    public async Task StampLastPageAsync(
        string inputPdfPath,
        string signaturePngPath,
        string outputPdfPath,
        double rightOffset,
        double bottomOffset,
        double? normalizedLeft = null,
        double? normalizedTop = null,
        double? sizeScale = null,
        CancellationToken cancellationToken = default)
    {
        await using var pdfInput = File.OpenRead(inputPdfPath);
        using var document = PdfReader.Open(pdfInput, PdfDocumentOpenMode.Modify);
        if (document.PageCount == 0)
        {
            throw new InvalidOperationException("Uploaded PDF has no pages to stamp.");
        }

        var page = document.Pages[document.PageCount - 1];
        var pageWidth = page.Width.Point;
        var pageHeight = page.Height.Point;

        var signatureBytes = await File.ReadAllBytesAsync(signaturePngPath, cancellationToken);
        var imageInfo = Image.Identify(signatureBytes) ?? throw new InvalidOperationException("Unable to read signature image.");
        using var graphics = XGraphics.FromPdfPage(page, XGraphicsPdfPageOptions.Append);
        using var image = XImage.FromStream(() => new MemoryStream(signatureBytes, writable: false));

        var baseWidthForPage = Clamp(pageWidth * 0.28, 96, 180);
        var normalizedScale = sizeScale.HasValue && double.IsFinite(sizeScale.Value)
            ? Clamp(sizeScale.Value, MinStampScale, MaxStampScale)
            : 1;
        var maxDrawWidth = Math.Max(pageWidth - 4, 24);
        var minDrawWidth = Math.Min(48, maxDrawWidth);
        var drawWidth = Clamp(baseWidthForPage * normalizedScale, minDrawWidth, maxDrawWidth);
        var drawHeight = imageInfo.Width == 0 ? drawWidth : imageInfo.Height * (drawWidth / imageInfo.Width);

        var maxX = Math.Max(pageWidth - drawWidth, 0);
        var maxY = Math.Max(pageHeight - drawHeight, 0);
        var hasCustomPlacement = normalizedLeft.HasValue && normalizedTop.HasValue;

        var x = hasCustomPlacement
            ? Clamp(normalizedLeft!.Value, 0, 1) * maxX
            : Clamp(pageWidth - rightOffset - drawWidth, 0, maxX);
        var y = hasCustomPlacement
            ? (1 - Clamp(normalizedTop!.Value, 0, 1)) * maxY
            : Clamp(bottomOffset, 0, maxY);

        graphics.DrawImage(image, x, y, drawWidth, drawHeight);

        await using var output = File.Create(outputPdfPath);
        document.Save(output, false);
    }

    private static double Clamp(double value, double min, double max)
    {
        return Math.Max(min, Math.Min(max, value));
    }
}
