import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borderRadius, shadow, spacing, useTheme } from '../theme';
import LoadingSkeleton from '../components/LoadingSkeleton';
import { useToast } from '../components/Toast';
import {
  getAdminDashboardData,
  type AdminDashboardData,
  type AdminUserOwnedFile,
  type AdminUser,
  type AdminUserInsight,
} from '../api/adminApi';
import { formatFileSize, getAnyItemDetails } from '../api/filesApi';
import type { RootStackParamList } from '@/types/navigation';

type AdminUserDetailsRoute = RouteProp<RootStackParamList, 'AdminUserDetails'>;

type DetailsTabKey = 'overview' | 'files' | 'uploads' | 'activity';

type DetailsTab = {
  key: DetailsTabKey;
  label: string;
  badge?: number;
};

type FileCategoryKey = 'all' | 'pdf' | 'image' | 'word' | 'other';
type ConcreteFileCategory = Exclude<FileCategoryKey, 'all'>;
type ActivityActionFilter = 'all' | 'uploaded' | 'shared' | 'created' | 'deleted' | 'other';
type ConcreteActivityActionFilter = Exclude<ActivityActionFilter, 'all'>;

type CategorizedActivityEntry = AdminUserInsight['recentActivity'][number] & {
  fileCategory: ConcreteFileCategory;
  actionCategory: ConcreteActivityActionFilter;
};

function resolveFileCategory(name: string): ConcreteFileCategory {
  const extension = name.trim().split('.').pop()?.toLowerCase() || '';

  if (extension === 'pdf') {
    return 'pdf';
  }

  if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg', 'heic'].includes(extension)) {
    return 'image';
  }

  if (['doc', 'docx', 'odt', 'rtf'].includes(extension)) {
    return 'word';
  }

  return 'other';
}

function getFileCategoryLabel(category: ConcreteFileCategory): string {
  if (category === 'pdf') {
    return 'PDF';
  }

  if (category === 'image') {
    return 'Picture';
  }

  if (category === 'word') {
    return 'Word';
  }

  return 'Other';
}

function resolveActivityActionCategory(action: string): ConcreteActivityActionFilter {
  if (action === 'uploaded' || action === 'shared' || action === 'created' || action === 'deleted') {
    return action;
  }

  return 'other';
}

function getActivityActionLabel(category: ActivityActionFilter): string {
  if (category === 'all') {
    return 'All Actions';
  }

  if (category === 'uploaded') {
    return 'Uploaded';
  }

  if (category === 'shared') {
    return 'Shared';
  }

  if (category === 'created') {
    return 'Created';
  }

  if (category === 'deleted') {
    return 'Deleted';
  }

  return 'Other';
}

function getActivityActionIconName(category: ConcreteActivityActionFilter): keyof typeof Ionicons.glyphMap {
  if (category === 'uploaded') {
    return 'cloud-upload-outline';
  }

  if (category === 'shared') {
    return 'share-social-outline';
  }

  if (category === 'created') {
    return 'add-circle-outline';
  }

  if (category === 'deleted') {
    return 'trash-outline';
  }

  return 'sparkles-outline';
}

function formatRelativeTime(value?: string): string {
  if (!value) {
    return 'Unknown';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown';
  }

  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60 * 1000) {
    return 'Just now';
  }

  const minutes = Math.floor(diffMs / (60 * 1000));
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(diffMs / (60 * 60 * 1000));
  if (hours < 24) {
    return `${hours}h ago`;
  }

  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days < 7) {
    return `${days}d ago`;
  }

  return date.toLocaleDateString();
}

function getActivityDateBucket(value?: string): 'today' | 'yesterday' | 'earlier' {
  if (!value) {
    return 'earlier';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'earlier';
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
  const target = date.getTime();

  if (target >= todayStart) {
    return 'today';
  }

  if (target >= yesterdayStart) {
    return 'yesterday';
  }

  return 'earlier';
}

function normalizeDepartmentValue(value?: string): string {
  return value?.trim().toLowerCase() || '';
}

function toDepartmentLabel(value?: string): string {
  const trimmed = value?.trim();
  return trimmed || 'Unassigned';
}

function formatDateTime(value?: string): string {
  if (!value) {
    return 'Unknown';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown';
  }

  return parsed.toLocaleString();
}

function getRoleLabel(user: AdminUser): string {
  return (user.orgRole || user.role).replace('_', ' ');
}

export const AdminUserDetailsScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const route = useRoute<AdminUserDetailsRoute>();
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);
  const [openingActivityId, setOpeningActivityId] = useState<string | null>(null);
  const [locatingActivityId, setLocatingActivityId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailsTabKey>('overview');
  const [fileCategoryFilter, setFileCategoryFilter] = useState<FileCategoryKey>('all');
  const [activityCategoryFilter, setActivityCategoryFilter] = useState<FileCategoryKey>('all');
  const [activityActionFilter, setActivityActionFilter] = useState<ActivityActionFilter>('all');
  const [activitySearchQuery, setActivitySearchQuery] = useState('');

  const loadDashboard = useCallback(
    async (isPullRefresh: boolean) => {
      if (isPullRefresh) {
        setRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const payload = await getAdminDashboardData();
        setDashboard(payload);
      } catch (error: any) {
        showToast(error?.message || 'Unable to load user details.', 'error');
      } finally {
        setIsLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useFocusEffect(
    useCallback(() => {
      loadDashboard(false);
    }, [loadDashboard])
  );

  const selectedUser = useMemo(() => {
    if (!dashboard) {
      return null;
    }

    return dashboard.users.find((candidate) => candidate.id === route.params.userId) || null;
  }, [dashboard, route.params.userId]);

  const selectedUserInsight = useMemo<AdminUserInsight | null>(() => {
    if (!dashboard || !selectedUser) {
      return null;
    }

    return dashboard.userInsights[selectedUser.id] || null;
  }, [dashboard, selectedUser]);

  const userActivity = selectedUserInsight?.recentActivity || [];
  const uploadActivity = useMemo(
    () => userActivity.filter((entry) => entry.action === 'uploaded'),
    [userActivity]
  );
  const ownedFiles = selectedUserInsight?.ownedFiles || [];

  const ownedFilesWithCategory = useMemo<Array<AdminUserOwnedFile & { fileCategory: ConcreteFileCategory }>>(
    () =>
      ownedFiles.map((file) => ({
        ...file,
        fileCategory: resolveFileCategory(file.name),
      })),
    [ownedFiles]
  );

  const fileCategoryCounts = useMemo(
    () =>
      ownedFilesWithCategory.reduce(
        (acc, file) => {
          acc[file.fileCategory] += 1;
          return acc;
        },
        {
          pdf: 0,
          image: 0,
          word: 0,
          other: 0,
        } as Record<ConcreteFileCategory, number>
      ),
    [ownedFilesWithCategory]
  );

  const fileCategoryOptions = useMemo(
    () => [
      { key: 'all' as const, label: 'All', count: ownedFiles.length },
      { key: 'pdf' as const, label: 'PDF', count: fileCategoryCounts.pdf },
      { key: 'image' as const, label: 'Picture', count: fileCategoryCounts.image },
      { key: 'word' as const, label: 'Word', count: fileCategoryCounts.word },
      { key: 'other' as const, label: 'Other', count: fileCategoryCounts.other },
    ],
    [fileCategoryCounts.image, fileCategoryCounts.other, fileCategoryCounts.pdf, fileCategoryCounts.word, ownedFiles.length]
  );

  const filteredOwnedFiles = useMemo(() => {
    if (fileCategoryFilter === 'all') {
      return ownedFilesWithCategory;
    }

    return ownedFilesWithCategory.filter((file) => file.fileCategory === fileCategoryFilter);
  }, [fileCategoryFilter, ownedFilesWithCategory]);

  const userActivityWithCategory = useMemo<CategorizedActivityEntry[]>(
    () =>
      userActivity.map((entry) => ({
        ...entry,
        fileCategory: resolveFileCategory(entry.itemName),
        actionCategory: resolveActivityActionCategory(entry.action),
      })),
    [userActivity]
  );

  const activityCategoryCounts = useMemo(
    () =>
      userActivityWithCategory.reduce(
        (acc, entry) => {
          acc[entry.fileCategory] += 1;
          return acc;
        },
        {
          pdf: 0,
          image: 0,
          word: 0,
          other: 0,
        } as Record<ConcreteFileCategory, number>
      ),
    [userActivityWithCategory]
  );

  const activityCategoryOptions = useMemo(
    () => [
      { key: 'all' as const, label: 'All', count: userActivity.length },
      { key: 'pdf' as const, label: 'PDF', count: activityCategoryCounts.pdf },
      { key: 'image' as const, label: 'Picture', count: activityCategoryCounts.image },
      { key: 'word' as const, label: 'Word', count: activityCategoryCounts.word },
      { key: 'other' as const, label: 'Other', count: activityCategoryCounts.other },
    ],
    [
      activityCategoryCounts.image,
      activityCategoryCounts.other,
      activityCategoryCounts.pdf,
      activityCategoryCounts.word,
      userActivity.length,
    ]
  );

  const activityActionCounts = useMemo(
    () =>
      userActivityWithCategory.reduce(
        (acc, entry) => {
          acc[entry.actionCategory] += 1;
          return acc;
        },
        {
          uploaded: 0,
          shared: 0,
          created: 0,
          deleted: 0,
          other: 0,
        } as Record<ConcreteActivityActionFilter, number>
      ),
    [userActivityWithCategory]
  );

  const activityActionOptions = useMemo(
    () => [
      { key: 'all' as const, label: 'All Actions', count: userActivity.length },
      { key: 'uploaded' as const, label: 'Uploaded', count: activityActionCounts.uploaded },
      { key: 'shared' as const, label: 'Shared', count: activityActionCounts.shared },
      { key: 'created' as const, label: 'Created', count: activityActionCounts.created },
      { key: 'deleted' as const, label: 'Deleted', count: activityActionCounts.deleted },
      { key: 'other' as const, label: 'Other', count: activityActionCounts.other },
    ],
    [
      activityActionCounts.created,
      activityActionCounts.deleted,
      activityActionCounts.other,
      activityActionCounts.shared,
      activityActionCounts.uploaded,
      userActivity.length,
    ]
  );

  const filteredUserActivity = useMemo(() => {
    const normalizedQuery = activitySearchQuery.trim().toLowerCase();

    return userActivityWithCategory.filter((entry) => {
      if (activityCategoryFilter !== 'all' && entry.fileCategory !== activityCategoryFilter) {
        return false;
      }

      if (activityActionFilter !== 'all' && entry.actionCategory !== activityActionFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      const haystack = `${entry.itemName} ${entry.details || ''} ${entry.action}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [activityActionFilter, activityCategoryFilter, activitySearchQuery, userActivityWithCategory]);

  const groupedActivitySections = useMemo(
    () => [
      {
        key: 'today' as const,
        title: 'Today',
        entries: filteredUserActivity.filter((entry) => getActivityDateBucket(entry.timestamp) === 'today'),
      },
      {
        key: 'yesterday' as const,
        title: 'Yesterday',
        entries: filteredUserActivity.filter((entry) => getActivityDateBucket(entry.timestamp) === 'yesterday'),
      },
      {
        key: 'earlier' as const,
        title: 'Earlier',
        entries: filteredUserActivity.filter((entry) => getActivityDateBucket(entry.timestamp) === 'earlier'),
      },
    ].filter((section) => section.entries.length > 0),
    [filteredUserActivity]
  );

  const ownedFilesById = useMemo(
    () => new Map(ownedFilesWithCategory.map((file) => [file.id, file])),
    [ownedFilesWithCategory]
  );

  const normalizedActivityQuery = activitySearchQuery.trim();
  const isAnyActivityFilterApplied =
    activityCategoryFilter !== 'all' ||
    activityActionFilter !== 'all' ||
    normalizedActivityQuery.length > 0;

  const personalStorageBytes = ownedFiles
    .filter((file) => file.source === 'personal')
    .reduce((sum, file) => sum + file.size, 0);
  const totalStorageBytes = selectedUserInsight?.totalOwnedBytes || 0;

  const usersByEmail = useMemo(() => {
    if (!dashboard) {
      return new Map<string, AdminUser>();
    }

    return new Map(dashboard.users.map((candidate) => [candidate.email.trim().toLowerCase(), candidate]));
  }, [dashboard]);

  const detailTabs = useMemo<DetailsTab[]>(
    () => [
      { key: 'overview', label: 'Overview' },
      { key: 'files', label: 'Files', badge: ownedFiles.length },
      { key: 'uploads', label: 'Uploads', badge: uploadActivity.length },
      { key: 'activity', label: 'Activity', badge: userActivity.length },
    ],
    [ownedFiles.length, uploadActivity.length, userActivity.length]
  );

  const tabContentMaxHeight = useMemo(
    () => Math.max(300, height - (insets.top + insets.bottom + 430)),
    [height, insets.bottom, insets.top]
  );

  const fileCategoryPalette = useMemo(
    () => ({
      pdf: {
        background: theme.colors.infoLight,
        text: theme.colors.info,
      },
      image: {
        background: theme.colors.successLight,
        text: theme.colors.success,
      },
      word: {
        background: theme.colors.warningLight,
        text: theme.colors.warning,
      },
      other: {
        background: theme.colors.surface,
        text: theme.colors.textSecondary,
      },
    }),
    [
      theme.colors.infoLight,
      theme.colors.info,
      theme.colors.successLight,
      theme.colors.success,
      theme.colors.warningLight,
      theme.colors.warning,
      theme.colors.surface,
      theme.colors.textSecondary,
    ]
  );

  const handleOpenOwnedFile = useCallback(
    async (fileId: string) => {
      const normalizedId = fileId.trim();
      if (!normalizedId) {
        return;
      }

      setOpeningFileId(normalizedId);
      try {
        const item = await getAnyItemDetails(normalizedId);
        navigation.navigate('FilePreview', { item });
      } catch {
        showToast('Unable to open this file preview.', 'warning');
      } finally {
        setOpeningFileId((current) => (current === normalizedId ? null : current));
      }
    },
    [navigation, showToast]
  );

  const openLinkedActivityItem = useCallback(
    async (input: {
      activityId: string;
      itemId: string;
      missingMessage: string;
      failureMessage: string;
    }) => {
      const normalizedItemId = String(input.itemId || '').trim();
      if (!normalizedItemId) {
        showToast(input.missingMessage, 'info');
        return;
      }

      setOpeningActivityId(input.activityId);
      try {
        const item = await getAnyItemDetails(normalizedItemId);
        navigation.navigate('FilePreview', { item });
      } catch {
        showToast(input.failureMessage, 'warning');
      } finally {
        setOpeningActivityId((current) => (current === input.activityId ? null : current));
      }
    },
    [navigation, showToast]
  );

  const handleOpenActivityItem = useCallback(
    async (entry: CategorizedActivityEntry) => {
      await openLinkedActivityItem({
        activityId: entry.id,
        itemId: entry.itemId,
        missingMessage: 'No linked file found for this activity.',
        failureMessage: 'Unable to open linked file.',
      });
    },
    [openLinkedActivityItem]
  );

  const handleOpenUploadItem = useCallback(
    async (entry: AdminUserInsight['recentActivity'][number]) => {
      await openLinkedActivityItem({
        activityId: entry.id,
        itemId: entry.itemId,
        missingMessage: 'No linked file found for this upload.',
        failureMessage: 'Unable to open this uploaded file.',
      });
    },
    [openLinkedActivityItem]
  );

  const handleViewActivityLocation = useCallback(
    (entry: CategorizedActivityEntry) => {
      setLocatingActivityId(entry.id);

      const resetLoading = () => {
        setTimeout(() => {
          setLocatingActivityId((current) => (current === entry.id ? null : current));
        }, 180);
      };

      const itemId = String(entry.itemId || '').trim();
      const matchedOwnedFile = itemId ? ownedFilesById.get(itemId) : undefined;

      if (matchedOwnedFile?.source === 'personal') {
        navigation.navigate('Main', {
          screen: 'Drive',
          params: {
            screen: 'DriveHome',
            params: { view: 'drive' },
          },
        });
        showToast('Opened personal Drive tab.', 'info');
        resetLoading();
        return;
      }

      if (entry.actionCategory === 'created') {
        navigation.navigate('Main', {
          screen: 'Drive',
          params: {
            screen: 'DriveHome',
            params: { view: 'drive' },
          },
        });
        showToast('Opened the document archive.', 'info');
        resetLoading();
        return;
      }

      showToast('Location is unavailable for this activity item.', 'info');
      resetLoading();
    },
    [navigation, ownedFilesById, showToast]
  );

  const handleClearActivityFilters = useCallback(() => {
    setActivityCategoryFilter('all');
    setActivityActionFilter('all');
    setActivitySearchQuery('');
  }, []);

  if (isLoading && !dashboard) {
    return (
      <View style={[styles.centeredState, { backgroundColor: theme.colors.background }]}> 
        <LoadingSkeleton variant="panel" count={5} style={styles.detailSkeleton} />
      </View>
    );
  }

  if (!selectedUser || !selectedUserInsight) {
    return (
      <View style={[styles.centeredState, { backgroundColor: theme.colors.background }]}> 
        <Ionicons name="person-circle-outline" size={28} color={theme.colors.textTertiary} />
        <Text style={[styles.stateTitle, { color: theme.colors.text }]}>User not available</Text>
        <Text style={[styles.stateText, { color: theme.colors.textSecondary }]}>This account is outside your current visibility scope.</Text>
        <Pressable
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [
            styles.backToUsersButton,
            { backgroundColor: theme.colors.primary },
            pressed && { opacity: 0.84 },
          ]}
        >
          <Text style={[styles.backToUsersText, { color: theme.colors.textInverse }]}>Back to users</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}> 
      <ScrollView
        scrollEnabled={!isDesktopWeb}
        showsVerticalScrollIndicator={!isDesktopWeb}
        contentContainerStyle={{
          paddingTop: insets.top + spacing.md,
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.lg,
          alignItems: 'center',
          ...(isDesktopWeb ? { minHeight: height } : null),
        }}
        refreshControl={!isDesktopWeb ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadDashboard(true)}
            tintColor={theme.colors.primary}
          />
        ) : undefined}
      >
        <View style={styles.contentWrap}> 
          <View style={[styles.headerCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
            <View style={styles.headerActions}> 
              <Pressable
                onPress={() => navigation.goBack()}
                style={({ pressed }) => [
                  styles.iconAction,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
                  pressed && { opacity: 0.82 },
                ]}
              >
                <Ionicons name="arrow-back" size={16} color={theme.colors.textSecondary} />
              </Pressable>

              <Pressable
                onPress={() => loadDashboard(true)}
                style={({ pressed }) => [
                  styles.iconAction,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
                  pressed && { opacity: 0.82 },
                ]}
              >
                <Ionicons name="refresh" size={16} color={theme.colors.primary} />
              </Pressable>
            </View>

            <View style={styles.headerIdentity}> 
              <View style={[styles.avatarBadge, { backgroundColor: theme.colors.primary + '20' }]}> 
                <Text style={[styles.avatarText, { color: theme.colors.primary }]}> 
                  {selectedUser.name.trim().charAt(0).toUpperCase() || 'U'}
                </Text>
              </View>

              <View style={styles.headerMeta}> 
                <Text style={[styles.headerName, { color: theme.colors.text }]}>{selectedUser.name}</Text>
                <Text style={[styles.headerEmail, { color: theme.colors.textSecondary }]}>{selectedUser.email}</Text>
                <View style={styles.headerTags}> 
                  <View style={[styles.tag, { backgroundColor: theme.colors.infoLight }]}> 
                    <Text style={[styles.tagText, { color: theme.colors.info }]}>{getRoleLabel(selectedUser).toUpperCase()}</Text>
                  </View>
                  <View style={[styles.tag, { backgroundColor: theme.colors.successLight }]}> 
                    <Text style={[styles.tagText, { color: theme.colors.success }]}> 
                      {toDepartmentLabel(selectedUser.department)}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.statsGrid}> 
            <View style={[styles.statCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
              <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>Recent uploads</Text>
              <Text style={[styles.statValue, { color: theme.colors.primary }]}>{uploadActivity.length}</Text>
            </View>
            <View style={[styles.statCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
              <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>Recent activity</Text>
              <Text style={[styles.statValue, { color: theme.colors.info }]}>{userActivity.length}</Text>
            </View>
            <View style={[styles.statCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
              <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>Files owned</Text>
              <Text style={[styles.statValue, { color: theme.colors.warning }]}> 
                {selectedUserInsight.filesOwnedCount}
              </Text>
            </View>
            <View style={[styles.statCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
              <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>Own storage</Text>
              <Text style={[styles.statValue, { color: theme.colors.success }]}>{formatFileSize(totalStorageBytes)}</Text>
            </View>
          </View>

          <View style={[styles.tabbedCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
            <View style={[styles.tabBarWrap, { borderBottomColor: theme.colors.border }]}> 
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabList}> 
                {detailTabs.map((tab) => {
                  const isActive = activeTab === tab.key;

                  return (
                    <Pressable
                      key={tab.key}
                      onPress={() => setActiveTab(tab.key)}
                      style={({ pressed, hovered }: any) => [
                        styles.tabChip,
                        {
                          borderColor: isActive ? theme.colors.primary : theme.colors.border,
                          backgroundColor: isActive
                            ? theme.colors.primary + '14'
                            : theme.colors.surfaceElevated,
                        },
                        hovered && !isActive && { backgroundColor: theme.colors.cardHover },
                        pressed && { opacity: 0.84 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabChipLabel,
                          { color: isActive ? theme.colors.primary : theme.colors.textSecondary },
                        ]}
                      >
                        {tab.label}
                      </Text>
                      {typeof tab.badge === 'number' ? (
                        <View
                          style={[
                            styles.tabChipBadge,
                            {
                              backgroundColor: isActive
                                ? theme.colors.primary + '26'
                                : theme.colors.surface,
                              borderColor: isActive ? theme.colors.primary + '4D' : theme.colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.tabChipBadgeText,
                              {
                                color: isActive ? theme.colors.primary : theme.colors.textSecondary,
                              },
                            ]}
                          >
                            {tab.badge}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.tabBody}> 
              <ScrollView
                style={[styles.tabBodyScroll, isDesktopWeb ? { maxHeight: tabContentMaxHeight } : null]}
                contentContainerStyle={[
                  styles.tabBodyScrollContent,
                  isDesktopWeb ? styles.tabBodyScrollContentDesktop : null,
                ]}
                nestedScrollEnabled
                showsVerticalScrollIndicator={isDesktopWeb}
              >
              {activeTab === 'overview' ? (
                <View style={styles.tabStack}> 
                  <View style={[styles.overviewPanel, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                    <Text style={[styles.tabSectionTitle, { color: theme.colors.text }]}>Own storage</Text>
                    <View style={styles.storageRow}> 
                      <Text style={[styles.storageLabel, { color: theme.colors.textSecondary }]}>Personal files</Text>
                      <Text style={[styles.storageValue, { color: theme.colors.text }]}>{formatFileSize(personalStorageBytes)}</Text>
                    </View>
                    <View
                      style={[
                        styles.storageRow,
                        styles.storageRowTotal,
                        { borderTopColor: theme.colors.border, borderTopWidth: 1 },
                      ]}
                    >
                      <Text style={[styles.storageLabel, { color: theme.colors.text }]}>Total owned</Text>
                      <Text style={[styles.storageTotalValue, { color: theme.colors.primary }]}>
                        {formatFileSize(totalStorageBytes)}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.overviewPanel, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                    <Text style={[styles.tabSectionTitle, { color: theme.colors.text }]}>Archive summary</Text>
                    <View style={styles.storageRow}> 
                      <Text style={[styles.storageLabel, { color: theme.colors.textSecondary }]}>Department</Text>
                      <Text style={[styles.storageValue, { color: theme.colors.text }]}> 
                        {toDepartmentLabel(selectedUser.department)}
                      </Text>
                    </View>
                    <View style={styles.storageRow}> 
                      <Text style={[styles.storageLabel, { color: theme.colors.textSecondary }]}>Files owned</Text>
                      <Text style={[styles.storageValue, { color: theme.colors.text }]}>{ownedFiles.length}</Text>
                    </View>
                    <View style={styles.storageRow}> 
                      <Text style={[styles.storageLabel, { color: theme.colors.textSecondary }]}>Folders owned</Text>
                      <Text style={[styles.storageValue, { color: theme.colors.text }]}>{selectedUserInsight?.foldersOwnedCount ?? 0}</Text>
                    </View>
                    <View style={styles.storageRow}> 
                      <Text style={[styles.storageLabel, { color: theme.colors.textSecondary }]}>Recent activity</Text>
                      <Text style={[styles.storageValue, { color: theme.colors.text }]}>{userActivity.length}</Text>
                    </View>
                  </View>
                </View>
              ) : null}

              {activeTab === 'files' ? (
                <View style={styles.tabStack}> 
                  <Text style={[styles.tabSectionTitle, { color: theme.colors.text }]}>Files owned</Text>
                  <View style={styles.fileCategoryFilterRow}> 
                    {fileCategoryOptions.map((option) => {
                      const active = fileCategoryFilter === option.key;

                      return (
                        <Pressable
                          key={option.key}
                          onPress={() => setFileCategoryFilter(option.key)}
                          style={({ pressed, hovered }: any) => [
                            styles.fileCategoryFilterChip,
                            {
                              backgroundColor: active
                                ? theme.colors.primary + '14'
                                : theme.colors.surfaceElevated,
                              borderColor: active ? theme.colors.primary : theme.colors.border,
                            },
                            hovered && !active && { backgroundColor: theme.colors.cardHover },
                            pressed && { opacity: 0.84 },
                          ]}
                        >
                          <Text
                            style={[
                              styles.fileCategoryFilterLabel,
                              {
                                color: active ? theme.colors.primary : theme.colors.textSecondary,
                              },
                            ]}
                          >
                            {option.label}
                          </Text>
                          <View
                            style={[
                              styles.fileCategoryFilterCount,
                              {
                                backgroundColor: active
                                  ? theme.colors.primary + '26'
                                  : theme.colors.surface,
                                borderColor: active ? theme.colors.primary + '66' : theme.colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.fileCategoryFilterCountText,
                                {
                                  color: active ? theme.colors.primary : theme.colors.textSecondary,
                                },
                              ]}
                            >
                              {option.count}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>

                  {filteredOwnedFiles.length === 0 ? (
                    <Text style={[styles.emptySectionText, { color: theme.colors.textSecondary }]}> 
                      {ownedFilesWithCategory.length === 0 ? 'No owned files found.' : 'No files in this category.'}
                    </Text>
                  ) : (
                    filteredOwnedFiles.map((file) => (
                      <Pressable
                        key={file.id}
                        onPress={() => handleOpenOwnedFile(file.id)}
                        disabled={openingFileId === file.id}
                        style={({ pressed }) => [
                          styles.fileRow,
                          {
                            backgroundColor: theme.colors.surfaceElevated,
                            borderColor: theme.colors.border,
                          },
                          pressed && { opacity: 0.86 },
                          openingFileId === file.id && { opacity: 0.6 },
                        ]}
                      >
                        <View style={styles.fileMeta}> 
                          <View style={styles.fileNameRow}> 
                            <Text style={[styles.fileName, { color: theme.colors.text }]} numberOfLines={1}>{file.name}</Text>
                            <View
                              style={[
                                styles.fileTypeBadge,
                                {
                                  backgroundColor: fileCategoryPalette[file.fileCategory].background,
                                  borderColor: theme.colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.fileTypeBadgeText,
                                  { color: fileCategoryPalette[file.fileCategory].text },
                                ]}
                              >
                                {getFileCategoryLabel(file.fileCategory)}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.fileDetail, { color: theme.colors.textSecondary }]}> 
                            Personal archive
                          </Text>
                          <Text style={[styles.fileDetail, { color: theme.colors.textTertiary }]}> 
                            {formatFileSize(file.size)} • {formatDateTime(file.modifiedAt)}
                          </Text>
                        </View>
                        {openingFileId === file.id ? (
                          <ActivityIndicator size="small" color={theme.colors.primary} />
                        ) : (
                          <Ionicons name="open-outline" size={16} color={theme.colors.primary} />
                        )}
                      </Pressable>
                    ))
                  )}
                </View>
              ) : null}

              {activeTab === 'uploads' ? (
                <View style={styles.tabStack}> 
                  <Text style={[styles.tabSectionTitle, { color: theme.colors.text }]}>User uploads</Text>
                  {uploadActivity.length === 0 ? (
                    <Text style={[styles.emptySectionText, { color: theme.colors.textSecondary }]}>No recent uploads recorded.</Text>
                  ) : (
                    uploadActivity.map((entry) => (
                      <Pressable
                        key={entry.id}
                        onPress={() => handleOpenUploadItem(entry)}
                        disabled={openingActivityId === entry.id}
                        style={({ pressed, hovered }: any) => [
                          styles.activityRow,
                          {
                            backgroundColor: theme.colors.surfaceElevated,
                            borderColor: theme.colors.border,
                          },
                          hovered && { backgroundColor: theme.colors.cardHover },
                          pressed && { opacity: 0.86 },
                          openingActivityId === entry.id && { opacity: 0.6 },
                        ]}
                      >
                        <View style={styles.activityMeta}> 
                          <Text style={[styles.activityName, { color: theme.colors.text }]} numberOfLines={1}>{entry.itemName}</Text>
                          <Text style={[styles.activityDetail, { color: theme.colors.textSecondary }]}> 
                            {entry.details || 'Uploaded file'}
                          </Text>
                        </View>
                        <View style={styles.uploadRowRight}> 
                          <Text style={[styles.activityTime, { color: theme.colors.textTertiary }]}> 
                            {formatDateTime(entry.timestamp)}
                          </Text>
                          <View
                            style={[
                              styles.activityActionButton,
                              {
                                backgroundColor: theme.colors.surface,
                                borderColor: theme.colors.border,
                              },
                            ]}
                          >
                            {openingActivityId === entry.id ? (
                              <ActivityIndicator size="small" color={theme.colors.primary} />
                            ) : (
                              <Ionicons name="open-outline" size={13} color={theme.colors.primary} />
                            )}
                            <Text style={[styles.activityActionButtonText, { color: theme.colors.primary }]}> 
                              Preview
                            </Text>
                          </View>
                        </View>
                      </Pressable>
                    ))
                  )}
                </View>
              ) : null}

              {activeTab === 'activity' ? (
                <View style={styles.tabStack}> 
                  <Text style={[styles.tabSectionTitle, { color: theme.colors.text }]}>User activity</Text>
                  <View
                    style={[
                      styles.activityControlsCard,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.border,
                      },
                      isDesktopWeb ? styles.activityControlsSticky : null,
                    ]}
                  >
                    <TextInput
                      value={activitySearchQuery}
                      onChangeText={setActivitySearchQuery}
                      placeholder="Search activity by file name or details"
                      placeholderTextColor={theme.colors.textTertiary}
                      style={[
                        styles.activitySearchInput,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderColor: theme.colors.border,
                          color: theme.colors.text,
                        },
                      ]}
                    />

                    <View style={styles.activityFilterGroup}> 
                      <Text style={[styles.activityFilterLabel, { color: theme.colors.textSecondary }]}>File type</Text>
                      <View style={styles.fileCategoryFilterRow}> 
                        {activityCategoryOptions.map((option) => {
                          const active = activityCategoryFilter === option.key;

                          return (
                            <Pressable
                              key={option.key}
                              onPress={() => setActivityCategoryFilter(option.key)}
                              style={({ pressed, hovered }: any) => [
                                styles.fileCategoryFilterChip,
                                {
                                  backgroundColor: active
                                    ? theme.colors.primary + '14'
                                    : theme.colors.surfaceElevated,
                                  borderColor: active ? theme.colors.primary : theme.colors.border,
                                },
                                hovered && !active && { backgroundColor: theme.colors.cardHover },
                                pressed && { opacity: 0.84 },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.fileCategoryFilterLabel,
                                  {
                                    color: active ? theme.colors.primary : theme.colors.textSecondary,
                                  },
                                ]}
                              >
                                {option.label}
                              </Text>
                              <View
                                style={[
                                  styles.fileCategoryFilterCount,
                                  {
                                    backgroundColor: active
                                      ? theme.colors.primary + '26'
                                      : theme.colors.surface,
                                    borderColor: active ? theme.colors.primary + '66' : theme.colors.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.fileCategoryFilterCountText,
                                    {
                                      color: active ? theme.colors.primary : theme.colors.textSecondary,
                                    },
                                  ]}
                                >
                                  {option.count}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View style={styles.activityFilterGroup}> 
                      <Text style={[styles.activityFilterLabel, { color: theme.colors.textSecondary }]}>Action</Text>
                      <View style={styles.fileCategoryFilterRow}> 
                        {activityActionOptions.map((option) => {
                          const active = activityActionFilter === option.key;

                          return (
                            <Pressable
                              key={option.key}
                              onPress={() => setActivityActionFilter(option.key)}
                              style={({ pressed, hovered }: any) => [
                                styles.fileCategoryFilterChip,
                                {
                                  backgroundColor: active
                                    ? theme.colors.primary + '14'
                                    : theme.colors.surfaceElevated,
                                  borderColor: active ? theme.colors.primary : theme.colors.border,
                                },
                                hovered && !active && { backgroundColor: theme.colors.cardHover },
                                pressed && { opacity: 0.84 },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.fileCategoryFilterLabel,
                                  {
                                    color: active ? theme.colors.primary : theme.colors.textSecondary,
                                  },
                                ]}
                              >
                                {option.label}
                              </Text>
                              <View
                                style={[
                                  styles.fileCategoryFilterCount,
                                  {
                                    backgroundColor: active
                                      ? theme.colors.primary + '26'
                                      : theme.colors.surface,
                                    borderColor: active ? theme.colors.primary + '66' : theme.colors.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.fileCategoryFilterCountText,
                                    {
                                      color: active ? theme.colors.primary : theme.colors.textSecondary,
                                    },
                                  ]}
                                >
                                  {option.count}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View style={styles.activityResultRow}> 
                      <Text style={[styles.activityResultText, { color: theme.colors.textSecondary }]}> 
                        Showing {filteredUserActivity.length} of {userActivityWithCategory.length} activities
                      </Text>
                      <Pressable
                        onPress={handleClearActivityFilters}
                        disabled={!isAnyActivityFilterApplied}
                        style={({ pressed }) => [
                          styles.activityClearButton,
                          {
                            backgroundColor: theme.colors.surfaceElevated,
                            borderColor: theme.colors.border,
                          },
                          pressed && { opacity: 0.84 },
                          !isAnyActivityFilterApplied && { opacity: 0.45 },
                        ]}
                      >
                        <Text style={[styles.activityClearButtonText, { color: theme.colors.textSecondary }]}> 
                          Clear filters
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {filteredUserActivity.length === 0 ? (
                    <Text style={[styles.emptySectionText, { color: theme.colors.textSecondary }]}> 
                      {userActivityWithCategory.length === 0
                        ? 'No recent activity recorded.'
                        : 'No matching activity for selected filters.'}
                    </Text>
                  ) : (
                    groupedActivitySections.map((section) => (
                      <View key={section.key} style={styles.activitySectionWrap}> 
                        <Text style={[styles.activitySectionTitle, { color: theme.colors.textSecondary }]}>
                          {section.title}
                        </Text>

                        {section.entries.map((entry) => (
                          <View
                            key={entry.id}
                            style={[
                              styles.activityRow,
                              {
                                backgroundColor: theme.colors.surfaceElevated,
                                borderColor: theme.colors.border,
                              },
                            ]}
                          >
                            <View style={styles.activityMeta}> 
                              <View style={styles.activityTitleRow}> 
                                <Ionicons
                                  name={getActivityActionIconName(entry.actionCategory)}
                                  size={14}
                                  color={theme.colors.primary}
                                />
                                <Text style={[styles.activityName, { color: theme.colors.text }]} numberOfLines={1}>
                                  {entry.itemName}
                                </Text>
                              </View>
                              <Text style={[styles.activityDetail, { color: theme.colors.textSecondary }]}> 
                                {entry.action.replace('_', ' ')}
                                {entry.details ? ` - ${entry.details}` : ''}
                              </Text>
                              <View style={styles.activityTagRow}> 
                                <View
                                  style={[
                                    styles.fileTypeBadge,
                                    {
                                      backgroundColor: fileCategoryPalette[entry.fileCategory].background,
                                      borderColor: theme.colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.fileTypeBadgeText,
                                      { color: fileCategoryPalette[entry.fileCategory].text },
                                    ]}
                                  >
                                    {getFileCategoryLabel(entry.fileCategory)}
                                  </Text>
                                </View>
                                <View
                                  style={[
                                    styles.activityActionBadge,
                                    {
                                      backgroundColor: theme.colors.surface,
                                      borderColor: theme.colors.border,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.activityActionBadgeText, { color: theme.colors.textSecondary }]}> 
                                    {getActivityActionLabel(entry.actionCategory)}
                                  </Text>
                                </View>
                              </View>
                            </View>

                            <View style={styles.activityRightRail}> 
                              <Text style={[styles.activityRelativeTime, { color: theme.colors.text }]}> 
                                {formatRelativeTime(entry.timestamp)}
                              </Text>
                              <Text style={[styles.activityExactTime, { color: theme.colors.textTertiary }]}> 
                                {formatDateTime(entry.timestamp)}
                              </Text>
                              <View style={styles.activityActionRow}> 
                                <Pressable
                                  onPress={() => handleOpenActivityItem(entry)}
                                  disabled={openingActivityId === entry.id}
                                  style={({ pressed }) => [
                                    styles.activityActionButton,
                                    {
                                      backgroundColor: theme.colors.surface,
                                      borderColor: theme.colors.border,
                                    },
                                    pressed && { opacity: 0.84 },
                                    openingActivityId === entry.id && { opacity: 0.55 },
                                  ]}
                                >
                                  {openingActivityId === entry.id ? (
                                    <ActivityIndicator size="small" color={theme.colors.primary} />
                                  ) : (
                                    <Ionicons name="open-outline" size={13} color={theme.colors.primary} />
                                  )}
                                  <Text style={[styles.activityActionButtonText, { color: theme.colors.primary }]}> 
                                    Open file
                                  </Text>
                                </Pressable>

                                <Pressable
                                  onPress={() => handleViewActivityLocation(entry)}
                                  disabled={locatingActivityId === entry.id}
                                  style={({ pressed }) => [
                                    styles.activityActionButton,
                                    {
                                      backgroundColor: theme.colors.surface,
                                      borderColor: theme.colors.border,
                                    },
                                    pressed && { opacity: 0.84 },
                                    locatingActivityId === entry.id && { opacity: 0.55 },
                                  ]}
                                >
                                  {locatingActivityId === entry.id ? (
                                    <ActivityIndicator size="small" color={theme.colors.info} />
                                  ) : (
                                    <Ionicons name="locate-outline" size={13} color={theme.colors.info} />
                                  )}
                                  <Text style={[styles.activityActionButtonText, { color: theme.colors.info }]}> 
                                    Location
                                  </Text>
                                </Pressable>
                              </View>
                            </View>
                          </View>
                        ))}
                      </View>
                    ))
                  )}
                </View>
              ) : null}
              </ScrollView>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentWrap: {
    width: '100%',
    maxWidth: 1120,
    gap: spacing.lg,
  },
  centeredState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  detailSkeleton: {
    width: '100%',
    maxWidth: 960,
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
  },
  backToUsersButton: {
    marginTop: spacing.md,
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.sm,
  },
  backToUsersText: {
    fontSize: 13,
    fontWeight: '700',
  },
  headerCard: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadow.sm,
  },
  headerActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  iconAction: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIdentity: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
  },
  avatarBadge: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '800',
  },
  headerMeta: {
    flex: 1,
    gap: 2,
  },
  headerName: {
    fontSize: 22,
    fontWeight: '800',
  },
  headerEmail: {
    fontSize: 13,
  },
  headerTags: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  tag: {
    minHeight: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  statCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    minWidth: 190,
    flexGrow: 1,
    gap: spacing.xs,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
  },
  tabbedCard: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
    ...shadow.sm,
  },
  tabBarWrap: {
    borderBottomWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  tabList: {
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  tabChip: {
    minHeight: 36,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  tabChipLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  tabChipBadge: {
    minWidth: 24,
    height: 20,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  tabChipBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  tabBody: {
    padding: spacing.lg,
  },
  tabBodyScroll: {
    width: '100%',
  },
  tabBodyScrollContent: {
    gap: spacing.md,
  },
  tabBodyScrollContentDesktop: {
    paddingRight: spacing.xs,
  },
  tabStack: {
    gap: spacing.md,
  },
  tabSectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  overviewPanel: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sectionCard: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  emptySectionText: {
    fontSize: 13,
  },
  storageRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  storageRowTotal: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
  },
  storageLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  storageValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  storageTotalValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  driveSection: {
    gap: spacing.sm,
  },
  driveSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  driveCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  driveName: {
    fontSize: 14,
    fontWeight: '700',
  },
  driveMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  driveMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  membershipBadge: {
    alignSelf: 'flex-start',
    minHeight: 22,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
  },
  membershipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fileCategoryFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  fileCategoryFilterChip: {
    minHeight: 32,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  fileCategoryFilterLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  fileCategoryFilterCount: {
    minWidth: 22,
    height: 20,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  fileCategoryFilterCountText: {
    fontSize: 10,
    fontWeight: '700',
  },
  fileRow: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  fileMeta: {
    flex: 1,
    gap: 2,
  },
  fileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  fileName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  fileTypeBadge: {
    alignSelf: 'flex-start',
    minHeight: 20,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileTypeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  fileDetail: {
    fontSize: 12,
  },
  activityControlsCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  activityControlsSticky: {
    ...Platform.select({
      web: {
        position: 'sticky' as any,
        top: 0,
        zIndex: 8,
      },
    }),
  },
  activitySearchInput: {
    minHeight: 38,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: 13,
  },
  activityFilterGroup: {
    gap: spacing.xs,
  },
  activityFilterLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  activityResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  activityResultText: {
    fontSize: 12,
    fontWeight: '600',
  },
  activityClearButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  activityClearButtonText: {
    fontSize: 11,
    fontWeight: '700',
  },
  activitySectionWrap: {
    gap: spacing.sm,
  },
  activitySectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.35,
  },
  activityRow: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  activityMeta: {
    flex: 1,
    minWidth: 260,
    gap: 4,
  },
  activityTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  activityName: {
    fontSize: 14,
    fontWeight: '700',
  },
  activityDetail: {
    fontSize: 12,
  },
  activityTime: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'right',
    maxWidth: 180,
  },
  activityTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  activityActionBadge: {
    minHeight: 20,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityActionBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  uploadRowRight: {
    minWidth: 190,
    alignItems: 'flex-end',
    gap: spacing.xs,
    marginLeft: 'auto',
  },
  activityRightRail: {
    minWidth: 210,
    alignItems: 'flex-end',
    gap: 4,
    marginLeft: 'auto',
  },
  activityRelativeTime: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'right',
  },
  activityExactTime: {
    fontSize: 11,
    textAlign: 'right',
    maxWidth: 240,
  },
  activityActionRow: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  activityActionButton: {
    minHeight: 28,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  activityActionButtonText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

export default AdminUserDetailsScreen;
