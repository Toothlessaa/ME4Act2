/**
 * In-app Notifications Inbox
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, shadow, spacing } from '../theme';
import { useToast } from '../components/Toast';
import {
  clearReadInAppNotifications,
  getAnyItemDetails,
  listMyInAppNotifications,
  markAllMyInAppNotificationsRead,
  markInAppNotificationRead,
} from '../api/filesApi';
import type { InAppNotification } from '@/types/notification';
import type { RootStackParamList } from '@/types/navigation';
import EmptyState from '../components/EmptyState';
import LoadingSkeleton from '../components/LoadingSkeleton';

type RootNavigation = NativeStackNavigationProp<RootStackParamList>;
type NotificationFilter = 'all' | 'unread';

function getNotificationIcon(type: InAppNotification['type']): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case 'checklist_submitted':
      return 'clipboard-outline';
    case 'checklist_revision_requested':
      return 'alert-circle-outline';
    case 'checklist_bac_pending':
      return 'shield-outline';
    case 'checklist_dept_head_approved':
      return 'checkmark-done-outline';
    case 'checklist_bac_approved':
      return 'checkmark-circle-outline';
    case 'checklist_archived':
      return 'archive-outline';
    case 'item_shared':
      return 'share-social-outline';
    case 'share_link_created':
      return 'link-outline';
    case 'share_link_revoked':
      return 'close-circle-outline';
    case 'share_link_accessed':
      return 'eye-outline';
    case 'storage_cleanup':
      return 'sparkles-outline';
    case 'qr_invite_created':
      return 'qr-code-outline';
    case 'qr_invite_applied':
      return 'checkmark-circle-outline';
    case 'qr_invite_redeemed':
      return 'scan-outline';
    default:
      return 'notifications-outline';
  }
}

function parseChecklistNotificationTarget(
  notification: InAppNotification
):
  | {
      routeName: 'Checklists' | 'DeptChecklists' | 'BacChecklists';
      params: { assignmentId: string };
    }
  | null {
  const assignmentId =
    typeof notification.metadata?.checklistAssignmentId === 'string'
      ? notification.metadata.checklistAssignmentId.trim()
      : '';
  if (!assignmentId) {
    return null;
  }

  const stageRaw =
    typeof notification.metadata?.stage === 'string'
      ? notification.metadata.stage.trim().toLowerCase()
      : '';
  const typeRaw = notification.type;

  if (
    stageRaw === 'dept_head' ||
    typeRaw === 'checklist_submitted' ||
    typeRaw === 'checklist_dept_head_approved'
  ) {
    return {
      routeName: 'DeptChecklists',
      params: { assignmentId },
    };
  }

  if (stageRaw === 'bac' || typeRaw === 'checklist_bac_pending' || typeRaw === 'checklist_bac_approved') {
    return {
      routeName: 'BacChecklists',
      params: { assignmentId },
    };
  }

  return {
    routeName: 'Checklists',
    params: { assignmentId },
  };
}

function formatNotificationTime(timestamp: string): string {
  const date = new Date(timestamp);
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / (1000 * 60));
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (minutes < 1) {
    return 'Just now';
  }

  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  if (hours < 24) {
    return `${hours}h ago`;
  }

  if (days < 7) {
    return `${days}d ago`;
  }

  return date.toLocaleDateString();
}

export const NotificationsScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<RootNavigation>();
  const rootNavigation = navigation.getParent<RootNavigation>() ?? navigation;
  const isTabPresentation = (navigation.getState() as { type?: string }).type === 'tab';
  const showBackButton = !isTabPresentation && navigation.canGoBack();

  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isBulkActionRunning, setIsBulkActionRunning] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await listMyInAppNotifications();
      setNotifications(data);
    } catch {
      showToast('Failed to load notifications', 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      loadNotifications();
    }, [loadNotifications])
  );

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.read).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (filter === 'unread') {
      return notifications.filter((notification) => !notification.read);
    }

    return notifications;
  }, [filter, notifications]);

  const onRefresh = () => {
    setIsRefreshing(true);
    loadNotifications();
  };

  const handleOpenNotification = async (notification: InAppNotification) => {
    if (!notification.read) {
      setNotifications((previous) =>
        previous.map((entry) =>
          entry.id === notification.id ? { ...entry, read: true } : entry
        )
      );

      markInAppNotificationRead(notification.id).catch(() => undefined);
    }

    const checklistTarget = parseChecklistNotificationTarget(notification);
    if (checklistTarget) {
      try {
        rootNavigation.navigate('Main' as never);
        const tabNavigation = navigation.getParent<any>();
        tabNavigation?.navigate(checklistTarget.routeName, checklistTarget.params);
      } catch {
        showToast('Unable to open linked checklist notification target', 'warning');
      }
      return;
    }

    if (!notification.itemId) {
      return;
    }

    try {
      const item = await getAnyItemDetails(notification.itemId);
      rootNavigation.navigate('FilePreview', { item });
    } catch {
      showToast('Unable to open linked file from notification', 'warning');
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isBulkActionRunning) {
      return;
    }

    setIsBulkActionRunning(true);
    setNotifications((previous) => previous.map((entry) => ({ ...entry, read: true })));

    try {
      await markAllMyInAppNotificationsRead();
      showToast('All notifications marked as read', 'success');
    } catch {
      showToast('Failed to update notifications', 'error');
      loadNotifications();
    } finally {
      setIsBulkActionRunning(false);
    }
  };

  const handleClearRead = async () => {
    if (isBulkActionRunning) {
      return;
    }

    setIsBulkActionRunning(true);
    try {
      const removed = await clearReadInAppNotifications();
      if (removed > 0) {
        showToast(`${removed} read notification${removed === 1 ? '' : 's'} cleared`, 'success');
      } else {
        showToast('No read notifications to clear', 'info');
      }
      loadNotifications();
    } catch {
      showToast('Failed to clear read notifications', 'error');
    } finally {
      setIsBulkActionRunning(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.md,
            backgroundColor: theme.colors.surface,
            borderBottomColor: theme.colors.divider,
          },
        ]}
      >
        {showBackButton ? (
          <Pressable onPress={() => navigation.goBack()} style={styles.headerButton}>
            <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
          </Pressable>
        ) : null}

        <View style={[styles.headerTitleWrap, showBackButton && styles.headerTitleWrapWithBack]}>
          <Text style={[styles.headerTitle, { color: theme.colors.text }]}>Notifications</Text>
          <Text style={[styles.headerSubtitle, { color: theme.colors.textSecondary }]}> 
            {unreadCount} unread
          </Text>
        </View>

        <Pressable
          onPress={handleMarkAllRead}
          disabled={isBulkActionRunning || unreadCount === 0}
          style={[styles.headerAction, { opacity: isBulkActionRunning || unreadCount === 0 ? 0.5 : 1 }]}
        >
          <Text style={[styles.headerActionText, { color: theme.colors.primary }]}>Read all</Text>
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        <Pressable
          onPress={() => setFilter('all')}
          style={[
            styles.filterChip,
            {
              backgroundColor: filter === 'all' ? theme.colors.primary : theme.colors.surface,
              borderColor: filter === 'all' ? theme.colors.primary : theme.colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.filterChipText,
              { color: filter === 'all' ? theme.colors.textInverse : theme.colors.text },
            ]}
          >
            All
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setFilter('unread')}
          style={[
            styles.filterChip,
            {
              backgroundColor: filter === 'unread' ? theme.colors.primary : theme.colors.surface,
              borderColor: filter === 'unread' ? theme.colors.primary : theme.colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.filterChipText,
              { color: filter === 'unread' ? theme.colors.textInverse : theme.colors.text },
            ]}
          >
            Unread
          </Text>
        </Pressable>

        <Pressable
          onPress={handleClearRead}
          disabled={isBulkActionRunning}
          style={[styles.clearButton, { opacity: isBulkActionRunning ? 0.5 : 1 }]}
        >
          {isBulkActionRunning ? (
            <ActivityIndicator size="small" color={theme.colors.textSecondary} />
          ) : (
            <Text style={[styles.clearButtonText, { color: theme.colors.textSecondary }]}>Clear read</Text>
          )}
        </Pressable>
      </View>

      {isLoading ? (
        <LoadingSkeleton count={6} />
      ) : filteredNotifications.length === 0 ? (
        <EmptyState
          icon="notifications-off-outline"
          title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          description={
            filter === 'unread'
              ? 'You are all caught up'
              : 'Activity alerts and updates will appear here'
          }
        />
      ) : (
        <FlatList
          data={filteredNotifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 24 }]}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => handleOpenNotification(item)}
              style={({ pressed }) => [
                styles.notificationCard,
                {
                  backgroundColor: item.read ? theme.colors.surface : theme.colors.primaryLight + '12',
                  borderColor: theme.colors.border,
                },
                item.type === 'checklist_revision_requested' && !item.read
                  ? {
                      borderColor: theme.colors.danger,
                      borderWidth: 1,
                      backgroundColor: theme.colors.dangerLight,
                    }
                  : null,
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={[styles.notificationIcon, { backgroundColor: theme.colors.surfaceElevated }]}> 
                <Ionicons name={getNotificationIcon(item.type)} size={18} color={theme.colors.primary} />
              </View>

              <View style={styles.notificationContent}>
                <View style={styles.notificationTitleRow}>
                  <Text style={[styles.notificationTitle, { color: theme.colors.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {!item.read && <View style={[styles.unreadDot, { backgroundColor: theme.colors.primary }]} />}
                </View>

                <Text style={[styles.notificationMessage, { color: theme.colors.textSecondary }]}>
                  {item.message}
                </Text>

                <Text style={[styles.notificationTime, { color: theme.colors.textTertiary }]}> 
                  {formatNotificationTime(item.createdAt)}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  headerButton: {
    padding: spacing.sm,
    marginLeft: -spacing.sm,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerTitleWrapWithBack: {
    marginLeft: spacing.md,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  headerAction: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  headerActionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  clearButton: {
    marginLeft: 'auto',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  clearButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  notificationCard: {
    flexDirection: 'row',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    ...shadow.sm,
  },
  notificationIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationContent: {
    flex: 1,
  },
  notificationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  notificationTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  notificationMessage: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },
  notificationTime: {
    fontSize: 11,
    marginTop: spacing.xs,
  },
});

export default NotificationsScreen;
