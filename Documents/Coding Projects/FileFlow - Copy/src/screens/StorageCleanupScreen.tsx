/**
 * Storage Cleanup Assistant Screen
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, shadow, spacing } from '../theme';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { canDeleteArchive } from '../services/rbac';
import {
  formatFileSize,
  getStorageCleanupInsights,
  moveDuplicateGroupToBin,
  moveStorageCleanupCandidateToBin,
  StorageCleanupCandidate,
  StorageCleanupDuplicateGroup,
  StorageCleanupInsights,
} from '../api/filesApi';
import type { RootStackParamList } from '@/types/navigation';
import EmptyState from '../components/EmptyState';
import LoadingSkeleton from '../components/LoadingSkeleton';

type RootNavigation = NativeStackNavigationProp<RootStackParamList>;

type DuplicateSort = 'largest_savings' | 'most_copies' | 'name';

const DUPLICATE_SORT_OPTIONS: Array<{
  value: DuplicateSort;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { value: 'largest_savings', label: 'Biggest savings', icon: 'trending-down-outline' },
  { value: 'most_copies', label: 'Most copies', icon: 'copy-outline' },
  { value: 'name', label: 'Name', icon: 'text-outline' },
];

function formatRelativeDate(dateValue: string): string {
  const date = new Date(dateValue);
  const diffDays = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 1) {
    return 'today';
  }

  if (diffDays === 1) {
    return '1 day ago';
  }

  if (diffDays < 30) {
    return `${diffDays} days ago`;
  }

  const months = Math.floor(diffDays / 30);
  if (months <= 1) {
    return 'about 1 month ago';
  }

  return `${months} months ago`;
}

function getLocationLabel(candidate: StorageCleanupCandidate): string {
  return 'My Drive';
}

export const StorageCleanupScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const navigation = useNavigation<RootNavigation>();
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;
  const canManageCleanup = canDeleteArchive(user);

  const [insights, setInsights] = useState<StorageCleanupInsights | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyCandidateKey, setBusyCandidateKey] = useState<string | null>(null);
  const [busyDuplicateGroupId, setBusyDuplicateGroupId] = useState<string | null>(null);
  const [duplicateSort, setDuplicateSort] = useState<DuplicateSort>('largest_savings');

  const loadInsights = useCallback(async () => {
    try {
      const data = await getStorageCleanupInsights();
      setInsights(data);
    } catch {
      showToast('Failed to load cleanup recommendations', 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      loadInsights();
    }, [loadInsights])
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    loadInsights();
  };

  const totalRecommendations = useMemo(() => {
    if (!insights) {
      return 0;
    }

    return insights.largestFiles.length + insights.oldFiles.length + insights.duplicateGroups.length;
  }, [insights]);

  const hasOldFiles = Boolean(insights && insights.oldFiles.length > 0);

  const summaryStats = useMemo(() => {
    if (!insights) {
      return [
        { key: 'largest', label: 'Largest files', value: 0, icon: 'folder-open-outline' as const },
        { key: 'duplicates', label: 'Duplicate groups', value: 0, icon: 'copy-outline' as const },
        { key: 'old', label: 'Old files', value: 0, icon: 'time-outline' as const },
      ];
    }

    return [
      {
        key: 'largest',
        label: 'Largest files',
        value: insights.largestFiles.length,
        icon: 'folder-open-outline' as const,
      },
      {
        key: 'duplicates',
        label: 'Duplicate groups',
        value: insights.duplicateGroups.length,
        icon: 'copy-outline' as const,
      },
      {
        key: 'old',
        label: 'Old files',
        value: insights.oldFiles.length,
        icon: 'time-outline' as const,
      },
    ];
  }, [insights]);

  const sortedDuplicateGroups = useMemo(() => {
    if (!insights) {
      return [] as StorageCleanupDuplicateGroup[];
    }

    const groups = [...insights.duplicateGroups];

    if (duplicateSort === 'most_copies') {
      groups.sort((left, right) => right.duplicateCount - left.duplicateCount);
      return groups;
    }

    if (duplicateSort === 'name') {
      groups.sort((left, right) => {
        const leftName = left.items[0]?.name || '';
        const rightName = right.items[0]?.name || '';
        return leftName.localeCompare(rightName);
      });
      return groups;
    }

    groups.sort((left, right) => {
      const leftBytes = left.items.slice(1).reduce((total, item) => total + item.size, 0);
      const rightBytes = right.items.slice(1).reduce((total, item) => total + item.size, 0);
      return rightBytes - leftBytes;
    });

    return groups;
  }, [duplicateSort, insights]);

  const handleMoveCandidateToBin = async (candidate: StorageCleanupCandidate) => {
    const key = `${candidate.locationType}:${candidate.id}`;
    setBusyCandidateKey(key);

    try {
      await moveStorageCleanupCandidateToBin(candidate);
      showToast(`Moved "${candidate.name}" to bin`, 'success');
      loadInsights();
    } catch {
      showToast('Failed to move file to bin', 'error');
    } finally {
      setBusyCandidateKey(null);
    }
  };

  const confirmMoveCandidateToBin = (candidate: StorageCleanupCandidate) => {
    const prompt = `Move "${candidate.name}" to bin?`;

    if (Platform.OS === 'web') {
      if (confirm(prompt)) {
        handleMoveCandidateToBin(candidate);
      }
      return;
    }

    Alert.alert('Move to Bin', prompt, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Move', style: 'destructive', onPress: () => handleMoveCandidateToBin(candidate) },
    ]);
  };

  const handleCleanDuplicateGroup = async (group: StorageCleanupDuplicateGroup) => {
    setBusyDuplicateGroupId(group.id);

    try {
      const result = await moveDuplicateGroupToBin(group);
      if (result.moved > 0 && result.failed === 0) {
        showToast(`${result.moved} duplicate file${result.moved === 1 ? '' : 's'} moved to bin`, 'success');
      } else if (result.moved > 0) {
        showToast(`${result.moved} moved, ${result.failed} failed`, 'warning');
      } else {
        showToast('No duplicate files were moved', 'warning');
      }
      loadInsights();
    } catch {
      showToast('Failed to clean duplicate files', 'error');
    } finally {
      setBusyDuplicateGroupId(null);
    }
  };

  const confirmCleanDuplicateGroup = (group: StorageCleanupDuplicateGroup) => {
    const removableCount = Math.max(group.items.length - 1, 0);
    const prompt = `Move ${removableCount} duplicate file${removableCount === 1 ? '' : 's'} from "${group.items[0]?.name || 'this group'}" to bin?`;

    if (Platform.OS === 'web') {
      if (confirm(prompt)) {
        handleCleanDuplicateGroup(group);
      }
      return;
    }

    Alert.alert('Clean Duplicates', prompt, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Move to Bin',
        style: 'destructive',
        onPress: () => handleCleanDuplicateGroup(group),
      },
    ]);
  };

  const renderCandidateRow = (candidate: StorageCleanupCandidate) => {
    const rowKey = `${candidate.locationType}:${candidate.id}`;
    const isBusy = busyCandidateKey === rowKey;
    const locationIcon = 'folder-outline';

    return (
      <View
        key={rowKey}
        style={[styles.candidateRow, { borderBottomColor: theme.colors.divider }]}
      >
        <View style={[styles.candidateIcon, { backgroundColor: theme.colors.surfaceElevated }]}> 
          <Ionicons name={locationIcon} size={16} color={theme.colors.textSecondary} />
        </View>

        <View style={styles.candidateInfo}>
          <Text style={[styles.candidateName, { color: theme.colors.text }]} numberOfLines={1}>
            {candidate.name}
          </Text>
          <Text style={[styles.candidateMeta, { color: theme.colors.textSecondary }]}> 
            {formatFileSize(candidate.size)} • {getLocationLabel(candidate)} • Modified {formatRelativeDate(candidate.modifiedAt)}
          </Text>
        </View>

        {canManageCleanup ? (
          <Pressable
            onPress={() => confirmMoveCandidateToBin(candidate)}
            disabled={isBusy}
            style={({ hovered, pressed }: any) => [
              styles.actionButton,
              {
                backgroundColor: theme.colors.dangerLight,
                borderColor: theme.colors.danger,
                opacity: isBusy ? 0.6 : 1,
              },
              hovered && !isBusy && { opacity: 0.92 },
              pressed && !isBusy && { opacity: 0.82 },
            ]}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color={theme.colors.danger} />
            ) : (
              <Text style={[styles.actionButtonText, { color: theme.colors.danger }]}>Move</Text>
            )}
          </Pressable>
        ) : null}
      </View>
    );
  };

  const renderSectionHeader = (
    icon: keyof typeof Ionicons.glyphMap,
    title: string,
    count: number,
    subtitle?: string
  ) => (
    <View style={styles.sectionHeaderRow}>
      <View style={styles.sectionHeaderTitleWrap}>
        <View style={styles.sectionHeaderTitleRow}>
          <Ionicons name={icon} size={16} color={theme.colors.primary} />
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>{title}</Text>
          <View style={[styles.sectionCountBadge, { backgroundColor: theme.colors.surfaceElevated }]}> 
            <Text style={[styles.sectionCountBadgeText, { color: theme.colors.textSecondary }]}>{count}</Text>
          </View>
        </View>
        {subtitle ? (
          <Text style={[styles.sectionSubtitle, { color: theme.colors.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
    </View>
  );

  const largestSection = (
    <View style={[styles.sectionCard, { backgroundColor: theme.colors.surface }]}> 
      {renderSectionHeader(
        'folder-open-outline',
        'Largest files',
        insights?.largestFiles.length || 0,
        'Quick wins to recover space first'
      )}
      {insights?.largestFiles.map(renderCandidateRow)}
    </View>
  );

  const duplicateSection = (
    <View style={[styles.sectionCard, { backgroundColor: theme.colors.surface }]}> 
      {renderSectionHeader(
        'copy-outline',
        'Duplicate files',
        sortedDuplicateGroups.length,
        'Keep the newest copy and move the rest'
      )}

      {!insights || sortedDuplicateGroups.length === 0 ? (
        <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No duplicate files found</Text>
      ) : (
        <>
          <View style={styles.duplicateSortRow}>
            {DUPLICATE_SORT_OPTIONS.map((option) => {
              const isActive = duplicateSort === option.value;

              return (
                <Pressable
                  key={option.value}
                  onPress={() => setDuplicateSort(option.value)}
                  style={({ hovered, pressed }: any) => [
                    styles.duplicateSortChip,
                    {
                      backgroundColor: isActive ? theme.colors.primary : theme.colors.surfaceElevated,
                      borderColor: isActive ? theme.colors.primary : theme.colors.border,
                    },
                    hovered && !isActive && { backgroundColor: theme.colors.cardHover },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={14}
                    color={isActive ? theme.colors.textInverse : theme.colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.duplicateSortChipText,
                      {
                        color: isActive ? theme.colors.textInverse : theme.colors.textSecondary,
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.duplicateGrid, isDesktopWeb && styles.duplicateGridDesktop]}>
            {sortedDuplicateGroups.map((group) => {
              const removableCount = Math.max(group.items.length - 1, 0);
              const removableBytes = group.items.slice(1).reduce((total, item) => total + item.size, 0);
              const previewItems = group.items.slice(1, isDesktopWeb ? 3 : 4);
              const hiddenCopyCount = Math.max(removableCount - previewItems.length, 0);
              const isBusy = busyDuplicateGroupId === group.id;

              return (
                <View
                  key={group.id}
                  style={[
                    styles.duplicateGroupCard,
                    { borderColor: theme.colors.border },
                    isDesktopWeb && styles.duplicateGroupCardDesktop,
                  ]}
                >
                  <View style={styles.duplicateCardHeader}>
                    <View
                      style={[
                        styles.duplicateCardIcon,
                        { backgroundColor: theme.colors.surfaceElevated },
                      ]}
                    >
                      <Ionicons name="copy-outline" size={16} color={theme.colors.primary} />
                    </View>

                    <View style={styles.duplicateCardHeaderTextWrap}>
                      <Text style={[styles.duplicateTitle, { color: theme.colors.text }]} numberOfLines={1}>
                        {group.items[0]?.name}
                      </Text>
                      <Text style={[styles.duplicateMeta, { color: theme.colors.textSecondary }]}> 
                        {group.duplicateCount} copies • {formatFileSize(group.totalBytes)} total
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.duplicateRecoverRow,
                      { backgroundColor: theme.colors.surfaceElevated },
                    ]}
                  >
                    <Ionicons name="sparkles-outline" size={14} color={theme.colors.primary} />
                    <Text style={[styles.duplicateRecoverText, { color: theme.colors.textSecondary }]}> 
                      Recover {formatFileSize(removableBytes)} by removing {removableCount}{' '}
                      {removableCount === 1 ? 'copy' : 'copies'}
                    </Text>
                  </View>

                  <View style={styles.duplicatePreviewList}>
                    <Text style={[styles.duplicatePreviewLabel, { color: theme.colors.textSecondary }]}> 
                      Copies to remove
                    </Text>

                    {previewItems.length === 0 ? (
                      <Text style={[styles.duplicatePreviewItem, { color: theme.colors.textTertiary }]}> 
                        No removable copies in this group.
                      </Text>
                    ) : (
                      previewItems.map((item) => (
                        <Text
                          key={`${group.id}-${item.id}`}
                          style={[styles.duplicatePreviewItem, { color: theme.colors.textSecondary }]}
                          numberOfLines={1}
                        >
                          {formatFileSize(item.size)} • {getLocationLabel(item)} • Modified{' '}
                          {formatRelativeDate(item.modifiedAt)}
                        </Text>
                      ))
                    )}

                    {hiddenCopyCount > 0 && (
                      <Text style={[styles.duplicatePreviewMore, { color: theme.colors.textTertiary }]}> 
                        +{hiddenCopyCount} more copies
                      </Text>
                    )}
                  </View>

                  {canManageCleanup ? (
                    <Pressable
                      onPress={() => confirmCleanDuplicateGroup(group)}
                      disabled={isBusy || removableCount === 0}
                      style={({ hovered, pressed }: any) => [
                        styles.duplicateAction,
                        isDesktopWeb && styles.duplicateActionDesktop,
                        {
                          backgroundColor: theme.colors.primary,
                          opacity: isBusy || removableCount === 0 ? 0.6 : 1,
                        },
                        hovered && !isBusy && removableCount > 0 && { opacity: 0.94 },
                        pressed && !isBusy && removableCount > 0 && { opacity: 0.82 },
                      ]}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color={theme.colors.textInverse} />
                      ) : (
                        <Text style={[styles.duplicateActionText, { color: theme.colors.textInverse }]}> 
                          Keep newest, move {removableCount}
                        </Text>
                      )}
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        </>
      )}
    </View>
  );

  const oldFilesSection = (
    <View style={[styles.sectionCard, { backgroundColor: theme.colors.surface }]}> 
      {renderSectionHeader(
        'time-outline',
        'Old files (90+ days)',
        insights?.oldFiles.length || 0,
        'Files that have not been modified recently'
      )}
      {!insights || insights.oldFiles.length === 0 ? (
        <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No stale files found</Text>
      ) : (
        insights.oldFiles.map(renderCandidateRow)
      )}
    </View>
  );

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
        <View style={[styles.headerRow, isDesktopWeb && styles.desktopHeaderRow]}>
          <View style={styles.headerLeftGroup}>
            <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
            </Pressable>

            <View style={styles.headerTextWrap}>
              <Text style={[styles.headerTitle, { color: theme.colors.text }]}>Storage Cleanup</Text>
              <Text style={[styles.headerSubtitle, { color: theme.colors.textSecondary }]}> 
                Smart cleanup recommendations for your files
              </Text>
            </View>
          </View>

          {isDesktopWeb && (
            <View style={styles.headerRightGroup}>
              <View style={[styles.headerRecommendationBadge, { backgroundColor: theme.colors.surfaceElevated }]}> 
                <Ionicons name="sparkles-outline" size={14} color={theme.colors.primary} />
                <Text style={[styles.headerRecommendationText, { color: theme.colors.textSecondary }]}> 
                  {totalRecommendations} recommendation{totalRecommendations === 1 ? '' : 's'}
                </Text>
              </View>

              <Pressable
                onPress={onRefresh}
                disabled={isRefreshing}
                style={({ hovered, pressed }: any) => [
                  styles.headerRefreshButton,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surfaceElevated,
                    opacity: isRefreshing ? 0.6 : 1,
                  },
                  hovered && !isRefreshing && { opacity: 0.94 },
                  pressed && !isRefreshing && { opacity: 0.82 },
                ]}
              >
                {isRefreshing ? (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                ) : (
                  <>
                    <Ionicons name="refresh-outline" size={16} color={theme.colors.primary} />
                    <Text style={[styles.headerRefreshText, { color: theme.colors.primary }]}>Refresh</Text>
                  </>
                )}
              </Pressable>
            </View>
          )}
        </View>
      </View>

      {isLoading ? (
        <LoadingSkeleton count={6} />
      ) : !insights || totalRecommendations === 0 ? (
        <EmptyState
          icon="sparkles-outline"
          title="No cleanup suggestions"
          description="Your storage is already well organized"
        />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            isDesktopWeb && styles.desktopScrollContent,
            { paddingBottom: insets.bottom + 24 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          }
        >
          <View style={[styles.summaryCard, { backgroundColor: theme.colors.surface }]}> 
            <View style={styles.summaryHeaderRow}>
              <View style={styles.summaryHeaderTextWrap}>
                <Text style={[styles.summaryTitle, { color: theme.colors.text }]}>Potential space to recover</Text>
                <Text style={[styles.summaryValue, { color: theme.colors.primary }]}> 
                  {formatFileSize(insights.recoverableBytes)}
                </Text>
                <Text style={[styles.summaryHint, { color: theme.colors.textSecondary }]}> 
                  Duplicates and stale files can be moved to bin safely.
                </Text>
              </View>

              {isDesktopWeb && (
                <View style={[styles.summaryPill, { backgroundColor: theme.colors.surfaceElevated }]}> 
                  <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.success} />
                  <Text style={[styles.summaryPillText, { color: theme.colors.textSecondary }]}> 
                    Safe suggestions only
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.summaryStatsRow}>
              {summaryStats.map((entry) => (
                <View
                  key={entry.key}
                  style={[styles.summaryStatCard, { backgroundColor: theme.colors.surfaceElevated }]}
                >
                  <View style={styles.summaryStatTopRow}>
                    <Ionicons name={entry.icon} size={14} color={theme.colors.primary} />
                    <Text style={[styles.summaryStatValue, { color: theme.colors.text }]}>{entry.value}</Text>
                  </View>
                  <Text style={[styles.summaryStatLabel, { color: theme.colors.textSecondary }]}>
                    {entry.label}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {isDesktopWeb ? (
            <>
              <View style={styles.desktopSplitRow}>
                <View style={styles.desktopSplitColumn}>{largestSection}</View>
                <View style={styles.desktopSplitColumn}>{duplicateSection}</View>
              </View>

              {hasOldFiles ? (
                <View style={styles.desktopOldFilesSection}>{oldFilesSection}</View>
              ) : null}
            </>
          ) : (
            <>
              {largestSection}
              {duplicateSection}
              {oldFilesSection}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    borderBottomWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  desktopHeaderRow: {
    minHeight: 52,
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  backButton: {
    padding: spacing.sm,
    marginLeft: -spacing.sm,
  },
  headerTextWrap: {
    flex: 1,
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
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerRecommendationBadge: {
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerRecommendationText: {
    fontSize: 12,
    fontWeight: '600',
  },
  headerRefreshButton: {
    borderWidth: 1,
    borderRadius: borderRadius.round,
    minHeight: 34,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  headerRefreshText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  desktopScrollContent: {
    width: '100%',
    maxWidth: 1320,
    alignSelf: 'center',
  },
  summaryCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    ...shadow.sm,
  },
  summaryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  summaryHeaderTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  summaryTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 28,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  summaryHint: {
    fontSize: 12,
    marginTop: spacing.sm,
  },
  summaryPill: {
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  summaryPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  summaryStatsRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  summaryStatCard: {
    flex: 1,
    minWidth: 160,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  summaryStatTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryStatValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  summaryStatLabel: {
    marginTop: spacing.xs,
    fontSize: 11,
  },
  desktopSplitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  desktopSplitColumn: {
    flex: 1,
  },
  desktopOldFilesSection: {
    width: '100%',
  },
  sectionCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    ...shadow.sm,
  },
  sectionHeaderRow: {
    marginBottom: spacing.sm,
  },
  sectionHeaderTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  sectionHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  sectionSubtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  sectionCountBadge: {
    marginLeft: spacing.xs,
    minWidth: 24,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCountBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: 1,
    paddingVertical: spacing.sm,
  },
  candidateIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  candidateInfo: {
    flex: 1,
    minWidth: 0,
  },
  candidateName: {
    fontSize: 13,
    fontWeight: '600',
  },
  candidateMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  actionButton: {
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
    fontStyle: 'italic',
    paddingVertical: spacing.sm,
  },
  duplicateSortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  duplicateSortChip: {
    borderWidth: 1,
    borderRadius: borderRadius.round,
    minHeight: 30,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  duplicateSortChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  duplicateGrid: {
    gap: spacing.sm,
  },
  duplicateGridDesktop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: spacing.md,
  },
  duplicateGroupCard: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  duplicateGroupCardDesktop: {
    marginBottom: 0,
    minHeight: 196,
    flexGrow: 1,
  },
  duplicateCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  duplicateCardIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  duplicateCardHeaderTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  duplicateTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  duplicateMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  duplicateRecoverRow: {
    marginTop: spacing.sm,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  duplicateRecoverText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  duplicatePreviewList: {
    marginTop: spacing.sm,
    gap: 3,
  },
  duplicatePreviewLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  duplicatePreviewItem: {
    fontSize: 12,
  },
  duplicatePreviewMore: {
    marginTop: 2,
    fontSize: 11,
  },
  duplicateAction: {
    marginTop: spacing.sm,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  duplicateActionDesktop: {
    marginTop: 'auto',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.lg,
    minWidth: 164,
  },
  duplicateActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
});

export default StorageCleanupScreen;
