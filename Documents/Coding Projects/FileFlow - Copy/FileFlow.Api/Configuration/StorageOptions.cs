namespace FileFlow.Api.Configuration;

public class StorageOptions
{
    public string RootPath { get; set; } = "storage";
    public string UploadsFolder { get; set; } = "uploads";
    public string SignaturesFolder { get; set; } = "signatures";
    public string SignedPdfsFolder { get; set; } = "signed-pdfs";
    public string SignatureIndexFileName { get; set; } = "signatures.index.json";
    public string ProcessedPdfIndexFileName { get; set; } = "processed-pdfs.index.json";
}
