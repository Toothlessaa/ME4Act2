namespace FileFlow.Api.Infrastructure;

public static class FileFlowIdGenerator
{
    public static string NewId() => $"ff-{Guid.NewGuid():N}"[..15];
}
