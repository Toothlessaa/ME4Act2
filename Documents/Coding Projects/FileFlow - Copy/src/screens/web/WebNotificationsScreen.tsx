import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, spacing } from '../../theme';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import { useToast } from '../../components/Toast';
import WebWorkspaceShell from '../../components/web/WebWorkspaceShell';
import type { InAppNotification } from '@/types/notification';
import type { RootStackParamList } from '@/types/navigation';
import {
  clearReadInAppNotifications,
  getAnyItemDetails,
  listMyInAppNotifications,
  markAllMyInAppNotificationsRead,
  markInAppNotificationRead,
} from '../../api/filesApi';
import {
  consumeDesktopSidebarTarget,
  subscribeDesktopSidebarTarget,
} from '../../services/DesktopWebEvents';
import { emitUnreadNotificationCount } from '../../services/NotificationEvents';

type FilterType = 'all' | 'unread' | 'spam';
type RootNavigation = NativeStackNavigationProp<RootStackParamList>;

function getNotificationIcon(type: InAppNotification['type']): keyof typeof Ionicons.glyphMap {
  if (type.startsWith('checklist_')) {
    if (type === 'checklist_revision_requested') {
      return 'alert-circle-outline';
    }

    if (type === 'checklist_bac_pending') {
      return 'shield-outline';
    }

    if (type === 'checklist_archived') {
      return 'archive-outline';
    }

    return 'clipboard-outline';
  }

  if (type.includes('share')) {
    return 'share-social-outline';
  }

  if (type.includes('storage')) {
    return 'sparkles-outline';
  }

  if (type.includes('qr')) {
    return 'qr-code-outline';
  }

  return 'notifications-outline';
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

export const WebNotificationsScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const navigation = useNavigation<RootNavigation>();

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const payload = await listMyInAppNotifications();
      setNotifications(payload);
    } catch {
      showToast('Failed to load notifications', 'error');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      loadNotifications();
    }, [loadNotifications])
  );

  useFocusEffect(
    useCallback(() => {
      const pendingTarget = consumeDesktopSidebarTarget();
      if (pendingTarget === 'spam') {
        setFilter('spam');
      }

      const unsubscribe = subscribeDesktopSidebarTarget((target) => {
        if (target === 'spam') {
          setFilter('spam');
          consumeDesktopSidebarTarget();
        }
      });

      return unsubscribe;
    }, [])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadNotifications();
  };

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  );

  const readCount = useMemo(
    () => notifications.filter((item) => item.read).length,
    [notifications]
  );

  useEffect(() => {
    if (isLoading) {
      return;
    }

    emitUnreadNotificationCount(unreadCount);
  }, [isLoading, unreadCount]);

  const filteredNotifications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return notifications.filter((entry) => {
      if (filter === 'unread' && entry.read) {
        return false;
      }

      if (filter === 'spam') {
        const payload = `${entry.title} ${entry.message} ${entry.type}`.toLowerCase();
        if (!payload.includes('spam') && !payload.includes('abuse') && !payload.includes('phish')) {
          return false;
        }
      }

      if (!query) {
        return true;
      }

      return (
        entry.title.toLowerCase().includes(query) ||
        entry.message.toLowerCase().includes(query) ||
        entry.type.toLowerCase().includes(query)
      );
    });
  }, [filter, notifications, searchQuery]);

  const handleOpen = async (entry: InAppNotification) => {
    if (!entry.read) {
      setNotifications((previous) =>
        previous.map((current) =>
          current.id === entry.id
            ? {
                ...current,
                read: true,
              }
            : current
        )
      );

      markInAppNotificationRead(entry.id).catch(() => undefined);
    }

    const checklistTarget = parseChecklistNotificationTarget(entry);
    if (checklistTarget) {
      try {
        const parent = navigation.getParent<any>();
        parent?.navigate('Main');
        navigation.getParent<any>()?.navigate(checklistTarget.routeName, checklistTarget.params);
      } catch {
        showToast('Unable to open checklist target', 'warning');
      }
      return;
    }

    if (!entry.itemId) {
      return;
    }

    try {
      const item = await getAnyItemDetails(entry.itemId);
      navigation.navigate('FilePreview', { item });
    } catch {
      showToast('Linked file is unavailable', 'warning');
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isBulkProcessing) {
      return;
    }

    setIsBulkProcessing(true);
    setNotifications((previous) => previous.map((entry) => ({ ...entry, read: true })));

    try {
      await markAllMyInAppNotificationsRead();
      showToast('All notifications marked as read', 'success');
    } catch {
      showToast('Failed to update notifications', 'error');
      loadNotifications();
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleClearRead = async () => {
    if (readCount === 0 || isBulkProcessing) {
      return;
    }

    setIsBulkProcessing(true);

    try {
      const removed = await clearReadInAppNotifications();
      if (removed > 0) {
        showToast(`${removed} read notification${removed === 1 ? '' : 's'} cleared`, 'success');
      } else {
        showToast('No read notifications to clear', 'info');
      }

      await loadNotifications();
    } catch {
      showToast('Failed to clear read notifications', 'error');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const controls = (
    <View style={styles.controls}> 
      <View style={styles.filterRow}> 
        {(['all', 'unread', 'spam'] as FilterType[]).map((value) => {
          const active = filter === value;

          return (
            <Pressable
              key={value}
              onPress={() => setFilter(value)}
              style={[
                styles.filterChip,
                {
                  borderColor: active ? theme.colors.primary : theme.colors.border,
                  backgroundColor: active ? theme.colors.primary + '18' : theme.colors.surface,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  {
                    color: active ? theme.colors.primary : theme.colors.textSecondary,
                  },
                ]}
              >
                {value === 'all'
                  ? 'All'
                  : value === 'unread'
                    ? `Unread (${unreadCount})`
                    : 'Spam'}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={handleMarkAllRead}
          disabled={unreadCount === 0 || isBulkProcessing}
          style={[
            styles.bulkActionChip,
            {
              borderColor: theme.colors.primary,
              backgroundColor: theme.colors.surface,
            },
            (unreadCount === 0 || isBulkProcessing) && { opacity: 0.6 },
          ]}
        >
          <Text style={[styles.bulkActionChipText, { color: theme.colors.primary }]}>Read all</Text>
        </Pressable>

        <Pressable
          onPress={handleClearRead}
          disabled={readCount === 0 || isBulkProcessing}
          style={[
            styles.bulkActionChip,
            {
              borderColor: theme.colors.warning,
              backgroundColor: theme.colors.surface,
            },
            (readCount === 0 || isBulkProcessing) && { opacity: 0.6 },
          ]}
        >
          <Text style={[styles.bulkActionChipText, { color: theme.colors.warning }]}>Clear read</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <WebWorkspaceShell
      title="Notifications"
      subtitle="Inbox for shared items, alerts, and system updates"
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search notifications"
      controls={controls}
    >
      {isLoading ? (
        <LoadingSkeleton variant="list" count={7} />
      ) : (
        <FlatList
          data={filteredNotifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            filteredNotifications.length === 0 && styles.emptyContent,
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          }
          ListHeaderComponent={
            <View style={[styles.headerRow, { borderBottomColor: theme.colors.divider }]}> 
              <Text style={[styles.headerInfo, { color: theme.colors.textSecondary }]}>Notification</Text>
              <Text style={[styles.headerType, { color: theme.colors.textSecondary }]}>Type</Text>
              <Text style={[styles.headerTime, { color: theme.colors.textSecondary }]}>Received</Text>
              <Text style={[styles.headerState, { color: theme.colors.textSecondary }]}>State</Text>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}> 
              <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No notifications found</Text>
              <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Try adjusting filters or search</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => handleOpen(item)}
              style={({ hovered, pressed }: any) => [
                styles.row,
                { borderBottomColor: theme.colors.divider },
                item.type === 'checklist_revision_requested' && !item.read
                  ? { backgroundColor: theme.colors.dangerLight, borderLeftWidth: 3, borderLeftColor: theme.colors.danger }
                  : null,
                hovered && { backgroundColor: theme.colors.cardHover },
                pressed && { opacity: 0.84 },
              ]}
            >
              <View style={styles.infoCell}> 
                <View style={[styles.iconWrap, { backgroundColor: theme.colors.surfaceElevated }]}> 
                  <Ionicons
                    name={getNotificationIcon(item.type)}
                    size={16}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.infoTextWrap}> 
                  <Text style={[styles.infoTitle, { color: theme.colors.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.infoMessage, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {item.message}
                  </Text>
                </View>
              </View>
              <Text style={[styles.typeCell, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                {item.type.replaceAll('_', ' ')}
              </Text>
              <Text style={[styles.timeCell, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                {new Date(item.createdAt).toLocaleString()}
              </Text>
              <Text
                style={[
                  styles.stateCell,
                  {
                    color: item.read ? theme.colors.textTertiary : theme.colors.primary,
                  },
                ]}
              >
                {item.read ? 'Read' : 'Unread'}
              </Text>
            </Pressable>
          )}
        />
      )}
    </WebWorkspaceShell>
  );
};

const styles = StyleSheet.create({
  controls: {
    width: '100%',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  filterChip: {
    height: 38,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  bulkActionChip: {
    height: 38,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  bulkActionChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  loadingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: spacing.sm,
    fontSize: 13,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  headerRow: {
    minHeight: 42,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerInfo: {
    flex: 2,
    fontSize: 12,
    fontWeight: '600',
  },
  headerType: {
    width: 220,
    fontSize: 12,
    fontWeight: '600',
  },
  headerTime: {
    width: 220,
    fontSize: 12,
    fontWeight: '600',
  },
  headerState: {
    width: 100,
    fontSize: 12,
    fontWeight: '600',
  },
  row: {
    minHeight: 64,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoCell: {
    flex: 2,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  infoMessage: {
    marginTop: 2,
    fontSize: 12,
  },
  typeCell: {
    width: 220,
    fontSize: 14,
    textTransform: 'capitalize',
  },
  timeCell: {
    width: 220,
    fontSize: 14,
  },
  stateCell: {
    width: 100,
    fontSize: 13,
    fontWeight: '600',
  },
  emptyContent: {
    flexGrow: 1,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  emptySubtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
  },
});

export default WebNotificationsScreen;
