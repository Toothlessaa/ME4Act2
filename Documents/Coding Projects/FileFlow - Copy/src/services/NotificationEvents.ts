type UnreadCountListener = (unreadCount: number) => void;

const unreadCountListeners = new Set<UnreadCountListener>();

function normalizeUnreadCount(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.floor(value));
}

export function emitUnreadNotificationCount(unreadCount: number): void {
  const normalized = normalizeUnreadCount(unreadCount);
  unreadCountListeners.forEach((listener) => {
    listener(normalized);
  });
}

export function subscribeUnreadNotificationCount(listener: UnreadCountListener): () => void {
  unreadCountListeners.add(listener);

  return () => {
    unreadCountListeners.delete(listener);
  };
}
