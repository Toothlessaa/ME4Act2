using System.Text.Json;
using FileFlow.Api.Models;

namespace FileFlow.Api.DTOs.Notifications;

public class NotificationResponse
{
    public string Id { get; set; } = string.Empty;
    public string RecipientEmail { get; set; } = string.Empty;
    public string? ActorEmail { get; set; }
    public string Type { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public bool Read { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string? ItemId { get; set; }
    public string? ItemName { get; set; }
    public Dictionary<string, object?>? Metadata { get; set; }

    public static NotificationResponse FromModel(Notification notification)
    {
        return new NotificationResponse
        {
            Id = notification.Id,
            RecipientEmail = notification.RecipientEmail,
            ActorEmail = notification.ActorEmail,
            Type = notification.Type,
            Title = notification.Title,
            Message = notification.Message,
            Read = notification.Read,
            CreatedAt = notification.CreatedAt,
            ItemId = notification.ItemId,
            ItemName = notification.ItemName,
            Metadata = ParseMetadata(notification.MetadataJson)
        };
    }

    private static Dictionary<string, object?>? ParseMetadata(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<Dictionary<string, object?>>(json);
        }
        catch
        {
            return null;
        }
    }
}
