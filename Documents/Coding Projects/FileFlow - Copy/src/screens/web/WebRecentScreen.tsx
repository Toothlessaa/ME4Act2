import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, spacing, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../../theme';
import { useToast } from '../../components/Toast';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import FileIcon from '../../components/FileIcon';
import WebWorkspaceShell from '../../components/web/WebWorkspaceShell';
import type { ActivityLog } from '@/types/activity';
import type { Item } from '@/types/file';
import { isFileItem } from '@/types/file';
import type { RootStackParamList } from '@/types/navigation';
import { getAnyItemDetails, getRecentActivity } from '../../api/filesApi';
import { getCurrentUser } from '../../config/mockServer';

type RootNavigation = NativeStackNavigationProp<RootStackParamList>;
type ViewMode = 'list' | 'grid';
type ActivityFilterKey = 'project' | 'procurement' | 'year' | 'archive';
type ActivityFilterOption = {
  value: string;
  label: string;
  count: number;
};

const RECENT_GRID_MIN_CARD_WIDTH = 220;

const WEB_NO_SELECT =
  Platform.select({
    web: {
      userSelect: 'none' as any,
      WebkitUserSelect: 'none' as any,
    } as any,
    default: {},
  }) || {};

type ActivityRow = {
  id: string;
  log: ActivityLog;
  item: Item | null;
  ownerLabel: string;
  locationLabel: string;
  activityText: string;
  isSharedWithMe: boolean;
  projectLabel: string;
  procurementLabel: string;
  yearLabel: string;
  archiveLabel: string;
};

function formatActivityMessage(log: ActivityLog): string {
  if (log.details?.trim()) {
    return log.details.trim();
  }

  const actionLabel = log.action.replaceAll('_', ' ');
  return `${log.actor} ${actionLabel}`;
}

function buildActivityFilterOptions(
  rows: ActivityRow[],
  selector: (row: ActivityRow) => string,
  defaultLabel: string
): ActivityFilterOption[] {
  const counts = new Map<string, number>();

  rows.forEach((row) => {
    const value = selector(row).trim();
    if (!value) {
      return;
    }

    counts.set(value, (counts.get(value) || 0) + 1);
  });

  const options = Array.from(counts.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((left, right) => {
      const leftYear = Number(left.value);
      const rightYear = Number(right.value);
      if (!Number.isNaN(leftYear) && !Number.isNaN(rightYear)) {
        return rightYear - leftYear;
      }

      return left.label.localeCompare(right.label, undefined, { sensitivity: 'base' });
    });

  return [
    {
      value: 'all',
      label: defaultLabel,
      count: rows.length,
    },
    ...options,
  ];
}

export const WebRecentScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const navigation = useNavigation<RootNavigation>();
  const { width: viewportWidth } = useWindowDimensions();

  const currentUserEmail = getCurrentUser().trim().toLowerCase();

  const [searchQuery, setSearchQuery] = useState('');
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [gridListWidth, setGridListWidth] = useState(0);
  const [projectFilter, setProjectFilter] = useState('all');
  const [procurementFilter, setProcurementFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [archiveFilter, setArchiveFilter] = useState('all');
  const [openFilterKey, setOpenFilterKey] = useState<ActivityFilterKey | null>(null);
  const [isFiltersModalOpen, setIsFiltersModalOpen] = useState(false);

  const loadActivity = useCallback(async () => {
    try {
      const logs = await getRecentActivity();
      const itemCache = new Map<string, Item | null>();

      const resolveItem = async (itemId: string): Promise<Item | null> => {
        if (itemCache.has(itemId)) {
          return itemCache.get(itemId) || null;
        }

        try {
          const item = await getAnyItemDetails(itemId);
          itemCache.set(itemId, item);
          return item;
        } catch {
          itemCache.set(itemId, null);
          return null;
        }
      };

      const resolvedRows = await Promise.all(
        logs.map(async (log) => {
          const item = log.itemId ? await resolveItem(log.itemId) : null;
          const ownerEmail = item?.owner?.trim().toLowerCase() || '';
          const ownerLabel = ownerEmail
            ? ownerEmail === currentUserEmail
              ? 'me'
              : item?.owner || log.actor
            : log.actor;

          const isSharedWithMe = Boolean(
            item &&
              ownerEmail !== currentUserEmail &&
              item.sharedWith.some(
                (entry) => entry.email.trim().toLowerCase() === currentUserEmail
              )
          );

          let locationLabel = 'My Drive';
          if (isSharedWithMe) {
            locationLabel = 'Shared with me';
          } else if (item?.parentId) {
            const parent = await resolveItem(item.parentId);
            if (parent) {
              locationLabel = parent.name;
            }
          }

          const projectLabel = item?.projectName?.trim() || '';
          const procurementLabel = item?.procurementType?.trim() || '';
          const yearLabel = item?.documentYear ? String(item.documentYear) : '';
          const archiveLabel = item?.archiveRoot?.trim() || '';

          return {
            id: log.id,
            log,
            item,
            ownerLabel,
            locationLabel,
            activityText: formatActivityMessage(log),
            isSharedWithMe,
            projectLabel,
            procurementLabel,
            yearLabel,
            archiveLabel,
          } satisfies ActivityRow;
        })
      );

      setRows(resolvedRows);
    } catch {
      showToast('Failed to load recent activity', 'error');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [currentUserEmail, showToast]);

  useFocusEffect(
    useCallback(() => {
      loadActivity();
    }, [loadActivity])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadActivity();
  };

  const clearFilters = useCallback(() => {
    setProjectFilter('all');
    setProcurementFilter('all');
    setYearFilter('all');
    setArchiveFilter('all');
    setOpenFilterKey(null);
  }, []);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((entry) => {
      const matchesQuery =
        !query ||
        entry.log.itemName.toLowerCase().includes(query) ||
        entry.activityText.toLowerCase().includes(query) ||
        entry.ownerLabel.toLowerCase().includes(query) ||
        entry.locationLabel.toLowerCase().includes(query) ||
        entry.projectLabel.toLowerCase().includes(query) ||
        entry.procurementLabel.toLowerCase().includes(query) ||
        entry.yearLabel.toLowerCase().includes(query) ||
        entry.archiveLabel.toLowerCase().includes(query);

      const matchesProject = projectFilter === 'all' || entry.projectLabel === projectFilter;
      const matchesProcurement =
        procurementFilter === 'all' || entry.procurementLabel === procurementFilter;
      const matchesYear = yearFilter === 'all' || entry.yearLabel === yearFilter;
      const matchesArchive = archiveFilter === 'all' || entry.archiveLabel === archiveFilter;

      return (
        matchesQuery && matchesProject && matchesProcurement && matchesYear && matchesArchive
      );
    });
  }, [archiveFilter, procurementFilter, projectFilter, rows, searchQuery, yearFilter]);

  const projectOptions = useMemo(
    () => buildActivityFilterOptions(rows, (entry) => entry.projectLabel, 'All projects'),
    [rows]
  );
  const procurementOptions = useMemo(
    () =>
      buildActivityFilterOptions(
        rows,
        (entry) => entry.procurementLabel,
        'All procurement types'
      ),
    [rows]
  );
  const yearOptions = useMemo(
    () => buildActivityFilterOptions(rows, (entry) => entry.yearLabel, 'All years'),
    [rows]
  );
  const archiveOptions = useMemo(
    () => buildActivityFilterOptions(rows, (entry) => entry.archiveLabel, 'All archives'),
    [rows]
  );
  const activeFiltersCount = useMemo(
    () => [projectFilter, procurementFilter, yearFilter, archiveFilter].filter((value) => value !== 'all').length,
    [archiveFilter, procurementFilter, projectFilter, yearFilter]
  );

  const gridColumnCount = useMemo(() => {
    if (viewportWidth >= 1700) {
      return 5;
    }

    if (viewportWidth >= 1300) {
      return 4;
    }

    if (viewportWidth >= 980) {
      return 3;
    }

    return 2;
  }, [viewportWidth]);

  const gridCardWidth = useMemo(() => {
    if (viewMode !== 'grid' || gridColumnCount <= 0 || gridListWidth <= 0) {
      return RECENT_GRID_MIN_CARD_WIDTH;
    }

    const totalGap = spacing.md * Math.max(0, gridColumnCount - 1);
    return Math.max(180, Math.floor((gridListWidth - totalGap) / gridColumnCount));
  }, [gridColumnCount, gridListWidth, viewMode]);

  const handleOpenActivity = async (entry: ActivityRow) => {
    const sourceItem = entry.item;
    if (sourceItem) {
      navigation.navigate('FilePreview', { item: sourceItem });
      return;
    }

    if (!entry.log.itemId) {
      showToast('No linked file found for this activity', 'warning');
      return;
    }

    try {
      const item = await getAnyItemDetails(entry.log.itemId);
      navigation.navigate('FilePreview', { item });
    } catch {
      showToast('Linked file is no longer available', 'warning');
    }
  };

  const renderFilterDropdown = (
    key: ActivityFilterKey,
    label: string,
    value: string,
    options: ActivityFilterOption[],
    onChange: (nextValue: string) => void
  ) => {
    const selectedOption = options.find((option) => option.value === value) || options[0];
    const isOpen = openFilterKey === key;

    return (
      <View style={styles.filterDropdownWrap}>
        <Pressable
          onPress={() => setOpenFilterKey((current) => (current === key ? null : key))}
          style={[styles.filterTrigger, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}
        >
          <View style={styles.filterTriggerMeta}>
            <Text style={[styles.filterTriggerLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
            <Text style={[styles.filterTriggerValue, { color: theme.colors.text }]} numberOfLines={1}>
              {selectedOption?.label || label}
            </Text>
          </View>
          <Ionicons
            name={isOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
            size={16}
            color={theme.colors.textSecondary}
          />
        </Pressable>

        {isOpen ? (
          <View style={[styles.filterDropdownMenu, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
            {options.map((option) => {
              const active = option.value === value;
              return (
                <Pressable
                  key={`${key}-${option.value}`}
                  onPress={() => {
                    onChange(option.value);
                    setOpenFilterKey(null);
                  }}
                  style={({ hovered, pressed }: any) => [
                    styles.filterOption,
                    active && { backgroundColor: theme.colors.successLight },
                    hovered && !active && { backgroundColor: theme.colors.cardHover },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Text style={[styles.filterOptionText, { color: active ? theme.colors.primary : theme.colors.text }]} numberOfLines={1}>
                    {option.label}
                  </Text>
                  <Text style={[styles.filterOptionCount, { color: theme.colors.textSecondary }]}> 
                    {option.count}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };

  const controls = (
    <View style={styles.controlsRow}> 
      <Pressable
        onPress={onRefresh}
        style={[
          styles.refreshButton,
          {
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
          },
        ]}
      >
        <Ionicons name="refresh" size={18} color={theme.colors.primary} />
        <Text style={[styles.refreshButtonText, { color: theme.colors.primary }]}>Refresh</Text>
      </Pressable>

      <View style={styles.controlsRight}> 
        <Pressable
          onPress={() => {
            setOpenFilterKey(null);
            setIsFiltersModalOpen(true);
          }}
          style={[
            styles.filtersButton,
            {
              borderColor: activeFiltersCount > 0 ? theme.colors.primary : theme.colors.border,
              backgroundColor: activeFiltersCount > 0 ? theme.colors.successLight : theme.colors.surface,
            },
          ]}
        >
          <Ionicons name="options-outline" size={16} color={theme.colors.primary} />
          <Text style={[styles.filtersButtonText, { color: theme.colors.primary }]}>Filters</Text>
          {activeFiltersCount > 0 ? (
            <View style={[styles.filtersBadge, { backgroundColor: theme.colors.primary }]}>
              <Text style={[styles.filtersBadgeText, { color: theme.colors.textInverse }]}>
                {activeFiltersCount}
              </Text>
            </View>
          ) : null}
        </Pressable>

        <View style={[styles.viewSwitcher, { borderColor: theme.colors.border }]}> 
          <Pressable
            onPress={() => setViewMode('list')}
            style={[
              styles.viewSwitcherButton,
              { backgroundColor: viewMode === 'list' ? theme.colors.successLight : 'transparent' },
            ]}
          >
            <Ionicons
              name="list"
              size={16}
              color={viewMode === 'list' ? theme.colors.primary : theme.colors.textSecondary}
            />
          </Pressable>
          <Pressable
            onPress={() => setViewMode('grid')}
            style={[
              styles.viewSwitcherButton,
              { backgroundColor: viewMode === 'grid' ? theme.colors.successLight : 'transparent' },
            ]}
          >
            <Ionicons
              name="grid"
              size={16}
              color={viewMode === 'grid' ? theme.colors.primary : theme.colors.textSecondary}
            />
          </Pressable>
        </View>

        <Pressable style={styles.infoButton}>
          <Ionicons name="information-circle-outline" size={18} color={theme.colors.textSecondary} />
        </Pressable>
      </View>
    </View>
  );

  const renderGridCard = ({ item: entry }: { item: ActivityRow }) => {
    const sourceItem = entry.item;

    return (
      <Pressable
        onPress={() => handleOpenActivity(entry)}
        style={({ hovered, pressed }: any) => [
          styles.gridCard,
          {
            width: gridCardWidth,
            flexGrow: 0,
            flexShrink: 0,
          },
          {
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
          },
          hovered && { backgroundColor: theme.colors.cardHover },
          pressed && { opacity: 0.84 },
        ]}
      >
        {sourceItem ? (
          <FileIcon
            extension={isFileItem(sourceItem) ? sourceItem.extension : ''}
            isFolder={sourceItem.type === 'folder'}
            size={20}
          />
        ) : (
          <Ionicons name="document-outline" size={20} color={theme.colors.textSecondary} />
        )}
        <Text style={[styles.gridName, { color: theme.colors.text }]} numberOfLines={1}>
          {entry.log.itemName}
        </Text>
        <Text style={[styles.gridMeta, { color: theme.colors.textSecondary }]} numberOfLines={2}>
          {entry.activityText}
        </Text>
        <Text style={[styles.gridMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {entry.ownerLabel} • {entry.locationLabel}
        </Text>
      </Pressable>
    );
  };

  return (
    <WebWorkspaceShell
      title="Activity"
      subtitle="Recent activity in your workspace"
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search in Drive"
      controls={controls}
      showRightRail
    >
      <View style={styles.noSelectContent}>
        {isLoading ? (
          <LoadingSkeleton variant={viewMode === 'grid' ? 'drive-grid' : 'drive-list'} count={viewMode === 'grid' ? Math.max(gridColumnCount, 3) * 2 : 8} />
        ) : viewMode === 'grid' ? (
          <FlatList
            data={filteredRows}
            keyExtractor={(item) => item.id}
            renderItem={renderGridCard}
            numColumns={gridColumnCount}
            key={`activity-grid-${gridColumnCount}`}
            onLayout={(event) => {
              if (viewMode !== 'grid') {
                return;
              }

              const measuredWidth = event.nativeEvent.layout.width;
              if (measuredWidth > 0 && Math.abs(measuredWidth - gridListWidth) > 1) {
                setGridListWidth(measuredWidth);
              }
            }}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={[
              styles.gridContent,
              filteredRows.length === 0 && styles.emptyContent,
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.colors.primary}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}> 
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No activity found</Text>
                <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Try another search term</Text>
              </View>
            }
          />
        ) : (
          <FlatList
            data={filteredRows}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[
              styles.listContent,
              filteredRows.length === 0 && styles.emptyContent,
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.colors.primary}
              />
            }
            ListHeaderComponent={
              <>
                <View style={[styles.headerRow, { borderBottomColor: theme.colors.divider }]}> 
                  <Text style={[styles.headerName, { color: theme.colors.textSecondary }]}>Name</Text>
                  <Text style={[styles.headerActivity, { color: theme.colors.textSecondary }]}>Activity</Text>
                  <Text style={[styles.headerOwner, { color: theme.colors.textSecondary }]}>Owner</Text>
                  <Text style={[styles.headerLocation, { color: theme.colors.textSecondary }]}>Location</Text>
                  <View style={styles.headerOpenSpace} />
                  <View style={styles.headerMenuSpace} />
                </View>

                <View style={styles.sectionRow}> 
                  <Ionicons name="people-outline" size={16} color={theme.colors.textSecondary} />
                  <Text style={[styles.sectionLabel, { color: theme.colors.text }]}>Shared with me</Text>
                </View>
              </>
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}> 
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No activity found</Text>
                <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Try another search term</Text>
              </View>
            }
            renderItem={({ item: entry }) => {
              const sourceItem = entry.item;

              return (
                <Pressable
                  onPress={() => handleOpenActivity(entry)}
                  style={({ hovered, pressed }: any) => [
                    styles.row,
                    { borderBottomColor: theme.colors.divider },
                    hovered && { backgroundColor: theme.colors.cardHover },
                    pressed && { opacity: 0.84 },
                  ]}
                >
                  <View style={styles.nameCol}> 
                    {sourceItem ? (
                      <FileIcon
                        extension={isFileItem(sourceItem) ? sourceItem.extension : ''}
                        isFolder={sourceItem.type === 'folder'}
                        size={20}
                      />
                    ) : (
                      <Ionicons name="document-outline" size={20} color={theme.colors.textSecondary} />
                    )}
                    <Text style={[styles.nameText, { color: theme.colors.text }]} numberOfLines={1}>
                      {entry.log.itemName}
                    </Text>
                    {entry.isSharedWithMe ? (
                      <Ionicons name="people" size={14} color={theme.colors.textSecondary} />
                    ) : null}
                  </View>

                  <Text style={[styles.activityCol, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {entry.activityText}
                  </Text>

                  <View style={styles.ownerCol}> 
                    <View style={[styles.ownerAvatar, { backgroundColor: theme.colors.surfaceElevated }]}> 
                      <Text style={[styles.ownerAvatarText, { color: theme.colors.textSecondary }]}>
                        {entry.ownerLabel.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <Text style={[styles.ownerText, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                      {entry.ownerLabel}
                    </Text>
                  </View>

                  <View style={styles.locationCol}> 
                    <Ionicons
                      name={entry.locationLabel.toLowerCase().includes('shared') ? 'people-outline' : 'folder-outline'}
                      size={16}
                      color={theme.colors.textSecondary}
                    />
                    <Text style={[styles.locationText, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                      {entry.locationLabel}
                    </Text>
                  </View>

                  <Pressable
                    onPress={(event) => {
                      event.stopPropagation();
                      handleOpenActivity(entry);
                    }}
                    style={styles.openButton}
                  >
                    <Text style={[styles.openButtonText, { color: theme.colors.primary }]}>Open</Text>
                  </Pressable>

                  <Pressable
                    onPress={(event) => {
                      event.stopPropagation();
                      showToast('Activity quick actions are coming soon', 'info');
                    }}
                    style={styles.menuButton}
                  >
                    <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textSecondary} />
                  </Pressable>
                </Pressable>
              );
            }}
          />
        )}
      </View>

      <Modal
        visible={isFiltersModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setOpenFilterKey(null);
          setIsFiltersModalOpen(false);
        }}
      >
        <Pressable
          style={[styles.filtersModalOverlay, { backgroundColor: MODAL_BACKDROP_COLOR }]}
          onPress={() => {
            setOpenFilterKey(null);
            setIsFiltersModalOpen(false);
          }}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={[
              styles.filtersModalCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
              MODAL_SURFACE_SHADOW,
            ]}
          >
            <View style={styles.filtersModalHeader}>
              <View>
                <Text style={[styles.filtersModalTitle, { color: theme.colors.text }]}>Filters</Text>
                <Text style={[styles.filtersModalSubtitle, { color: theme.colors.textSecondary }]}>
                  Narrow recent activity without taking over the page.
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setOpenFilterKey(null);
                  setIsFiltersModalOpen(false);
                }}
                style={styles.filtersModalClose}
              >
                <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.filtersModalBody}>
              {renderFilterDropdown('project', 'Project', projectFilter, projectOptions, setProjectFilter)}
              {renderFilterDropdown(
                'procurement',
                'Procurement',
                procurementFilter,
                procurementOptions,
                setProcurementFilter
              )}
              {renderFilterDropdown('year', 'Year', yearFilter, yearOptions, setYearFilter)}
              {renderFilterDropdown('archive', 'BAC archive', archiveFilter, archiveOptions, setArchiveFilter)}
            </View>

            <View style={styles.filtersModalFooter}>
              <Pressable
                onPress={clearFilters}
                style={[styles.filtersFooterButton, { borderColor: theme.colors.border }]}
              >
                <Text style={[styles.filtersFooterButtonText, { color: theme.colors.textSecondary }]}>Clear all</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setOpenFilterKey(null);
                  setIsFiltersModalOpen(false);
                }}
                style={[
                  styles.filtersFooterButton,
                  styles.filtersFooterPrimaryButton,
                  { backgroundColor: theme.colors.primary },
                ]}
              >
                <Text style={[styles.filtersFooterButtonText, { color: theme.colors.textInverse }]}>Done</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </WebWorkspaceShell>
  );
};

const styles = StyleSheet.create({
  noSelectContent: {
    flex: 1,
    ...WEB_NO_SELECT,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  refreshButton: {
    height: 36,
    borderWidth: 1,
    borderRadius: borderRadius.round,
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
  refreshButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  controlsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  filtersButton: {
    minHeight: 36,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...Platform.select({ web: { cursor: 'pointer' as any } }),
  },
  filtersButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  filtersBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  filtersBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  filtersModalOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  filtersModalCard: {
    width: '100%',
    maxWidth: 560,
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  filtersModalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  filtersModalTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  filtersModalSubtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
    lineHeight: 18,
  },
  filtersModalClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filtersModalBody: {
    gap: spacing.sm,
  },
  filtersModalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  filtersFooterButton: {
    minHeight: 40,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({ web: { cursor: 'pointer' as any } }),
  },
  filtersFooterPrimaryButton: {
    borderColor: 'transparent',
  },
  filtersFooterButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterDropdownWrap: {
    position: 'relative',
    width: '100%',
    zIndex: 25,
  },
  filterTrigger: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    ...Platform.select({ web: { cursor: 'pointer' as any } }),
  },
  filterTriggerMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  filterTriggerLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  filterTriggerValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  filterDropdownMenu: {
    position: 'absolute',
    top: 58,
    left: 0,
    right: 0,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.xs,
    gap: spacing.xs,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  filterOption: {
    minHeight: 38,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    ...Platform.select({ web: { cursor: 'pointer' as any } }),
  },
  filterOptionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  filterOptionCount: {
    fontSize: 12,
  },
  viewSwitcher: {
    borderWidth: 1,
    borderRadius: borderRadius.round,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  viewSwitcherButton: {
    width: 42,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  infoButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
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
    minHeight: 44,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerName: {
    flex: 2,
    fontSize: 13,
    fontWeight: '600',
  },
  headerActivity: {
    width: 320,
    fontSize: 13,
    fontWeight: '600',
  },
  headerOwner: {
    width: 170,
    fontSize: 13,
    fontWeight: '600',
  },
  headerLocation: {
    width: 180,
    fontSize: 13,
    fontWeight: '600',
  },
  headerOpenSpace: {
    width: 70,
  },
  headerMenuSpace: {
    width: 34,
  },
  sectionRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  sectionLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  row: {
    minHeight: 54,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  nameCol: {
    flex: 2,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nameText: {
    flex: 1,
    fontSize: 14,
  },
  activityCol: {
    width: 320,
    fontSize: 14,
  },
  ownerCol: {
    width: 170,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ownerAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarText: {
    fontSize: 12,
    fontWeight: '600',
  },
  ownerText: {
    flex: 1,
    fontSize: 14,
  },
  locationCol: {
    width: 180,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  locationText: {
    flex: 1,
    fontSize: 14,
  },
  openButton: {
    width: 70,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  menuButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  gridContent: {
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  gridRow: {
    gap: spacing.md,
    marginBottom: spacing.md,
    justifyContent: 'flex-start',
  },
  gridCard: {
    minHeight: 140,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  gridName: {
    fontSize: 14,
    fontWeight: '600',
  },
  gridMeta: {
    fontSize: 12,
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

export default WebRecentScreen;
