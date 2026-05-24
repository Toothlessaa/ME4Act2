import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, spacing, MODAL_BACKDROP_COLOR } from '../../theme';
import ConfirmActionModal from '../../components/ConfirmActionModal';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../context/AuthContext';
import { canDeleteArchive } from '../../services/rbac';
import WebWorkspaceShell from '../../components/web/WebWorkspaceShell';
import FileIcon from '../../components/FileIcon';
import type { Item } from '@/types/file';
import { isFileItem } from '@/types/file';
import type { RootStackParamList } from '@/types/navigation';
import {
  formatFileSize,
  listTrash,
  permanentlyDelete,
  restoreItem,
} from '../../api/filesApi';

type BulkDeleteProgress = {
  total: number;
  completed: number;
  successful: number;
  failed: number;
  currentItemName: string;
};

type DeleteConfirmState =
  | {
      visible: false;
      mode: null;
      item: null;
    }
  | {
      visible: true;
      mode: 'single' | 'bulk';
      item: Item | null;
    };

type RootNavigation = NativeStackNavigationProp<RootStackParamList>;

export const WebTrashScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const navigation = useNavigation<RootNavigation>();
  const canManageTrash = canDeleteArchive(user);

  const [searchQuery, setSearchQuery] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [bulkDeleteProgress, setBulkDeleteProgress] = useState<BulkDeleteProgress | null>(null);
  const [isBulkDeleteCancelRequested, setIsBulkDeleteCancelRequested] = useState(false);
  const [deleteConfirmState, setDeleteConfirmState] = useState<DeleteConfirmState>({
    visible: false,
    mode: null,
    item: null,
  });
  const bulkDeleteCancelRequestedRef = useRef(false);
  const bulkDeletePulseAnim = useRef(new Animated.Value(1)).current;
  const bulkDeleteRotateAnim = useRef(new Animated.Value(0)).current;

  const loadItems = useCallback(async () => {
    try {
      const payload = await listTrash();
      setItems(payload);
    } catch {
      showToast('Failed to load bin items', 'error');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      loadItems();
    }, [loadItems])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadItems();
  };

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return items;
    }

    return items.filter((item) => item.name.toLowerCase().includes(query));
  }, [items, searchQuery]);

  const selectedCount = selectedItemIds.size;
  const areAllFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((item) => selectedItemIds.has(item.id));
  const bulkDeletePercent = bulkDeleteProgress
    ? Math.min(100, Math.round((bulkDeleteProgress.completed / Math.max(bulkDeleteProgress.total, 1)) * 100))
    : 0;
  const bulkDeleteIconRotate = bulkDeleteRotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  useEffect(() => {
    if (!isBulkDeleting || !bulkDeleteProgress) {
      bulkDeletePulseAnim.stopAnimation();
      bulkDeleteRotateAnim.stopAnimation();
      bulkDeletePulseAnim.setValue(1);
      bulkDeleteRotateAnim.setValue(0);
      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bulkDeletePulseAnim, {
          toValue: 1.08,
          duration: 460,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(bulkDeletePulseAnim, {
          toValue: 1,
          duration: 460,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    const rotateLoop = Animated.loop(
      Animated.timing(bulkDeleteRotateAnim, {
        toValue: 1,
        duration: 1300,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    pulseLoop.start();
    rotateLoop.start();

    return () => {
      pulseLoop.stop();
      rotateLoop.stop();
      bulkDeletePulseAnim.stopAnimation();
      bulkDeleteRotateAnim.stopAnimation();
      bulkDeletePulseAnim.setValue(1);
      bulkDeleteRotateAnim.setValue(0);
    };
  }, [
    bulkDeleteProgress,
    bulkDeletePulseAnim,
    bulkDeleteRotateAnim,
    isBulkDeleting,
  ]);

  useEffect(() => {
    setSelectedItemIds((previous) => {
      if (previous.size === 0) {
        return previous;
      }

      const validIds = new Set(filteredItems.map((item) => item.id));
      const next = new Set(Array.from(previous).filter((id) => validIds.has(id)));

      if (next.size === previous.size) {
        return previous;
      }

      return next;
    });
  }, [filteredItems]);

  const clearSelection = useCallback(() => {
    setSelectedItemIds(new Set());
  }, []);

  const toggleSelectItem = useCallback((itemId: string) => {
    setSelectedItemIds((previous) => {
      const next = new Set(previous);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  }, []);

  const toggleSelectAllFiltered = useCallback(() => {
    if (areAllFilteredSelected) {
      clearSelection();
      return;
    }

    setSelectedItemIds(new Set(filteredItems.map((item) => item.id)));
  }, [areAllFilteredSelected, clearSelection, filteredItems]);

  const handleRestore = async (item: Item) => {
    setProcessingId(item.id);
    try {
      await restoreItem(item.id);
      showToast('Item restored', 'success');
      loadItems();
    } catch {
      showToast('Failed to restore item', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const closeDeleteConfirm = useCallback(() => {
    setDeleteConfirmState({ visible: false, mode: null, item: null });
  }, []);

  const handleDeleteForever = async (item: Item) => {
    if (isBulkDeleting) {
      return;
    }

    setProcessingId(item.id);
    try {
      await permanentlyDelete(item.id);
      showToast('Item deleted forever', 'success');
      loadItems();
    } catch {
      showToast('Failed to permanently delete item', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handlePreviewItem = useCallback(
    (item: Item) => {
      navigation.navigate('FilePreview', { item });
    },
    [navigation]
  );

  const handleDeleteSelected = useCallback(async () => {
    if (selectedCount === 0 || isBulkDeleting) {
      return;
    }

    const ids = Array.from(selectedItemIds);
    const itemNameById = new Map(items.map((item) => [item.id, item.name]));

    bulkDeleteCancelRequestedRef.current = false;
    setIsBulkDeleteCancelRequested(false);
    setIsBulkDeleting(true);
    setBulkDeleteProgress({
      total: ids.length,
      completed: 0,
      successful: 0,
      failed: 0,
      currentItemName: itemNameById.get(ids[0]) || 'Preparing delete...',
    });

    let successCount = 0;
    let failedCount = 0;
    let completedCount = 0;
    let wasCancelled = false;

    for (const id of ids) {
      if (bulkDeleteCancelRequestedRef.current) {
        wasCancelled = true;
        break;
      }

      const currentItemName = itemNameById.get(id) || 'Selected item';
      setBulkDeleteProgress((previous) =>
        previous
          ? {
              ...previous,
              currentItemName,
            }
          : previous
      );

      try {
        await permanentlyDelete(id);
        successCount += 1;
      } catch {
        failedCount += 1;
      }

      completedCount += 1;
      setBulkDeleteProgress({
        total: ids.length,
        completed: completedCount,
        successful: successCount,
        failed: failedCount,
        currentItemName,
      });
    }

    setIsBulkDeleting(false);
    setBulkDeleteProgress(null);
    setIsBulkDeleteCancelRequested(false);
    bulkDeleteCancelRequestedRef.current = false;

    if (wasCancelled) {
      const skippedCount = Math.max(ids.length - completedCount, 0);
      showToast(
        `Delete canceled (${successCount} deleted, ${failedCount} failed, ${skippedCount} skipped).`,
        'info'
      );

      if (successCount > 0) {
        clearSelection();
        await loadItems();
      }
      return;
    }

    if (successCount === 0) {
      showToast('Failed to delete selected items', 'error');
      return;
    }

    showToast(
      successCount === ids.length
        ? `${successCount} item${successCount === 1 ? '' : 's'} deleted forever`
        : `${successCount} deleted, ${ids.length - successCount} failed`,
      successCount === ids.length ? 'success' : 'warning'
    );

    clearSelection();
    await loadItems();
  }, [
    clearSelection,
    isBulkDeleting,
    items,
    loadItems,
    selectedCount,
    selectedItemIds,
    showToast,
  ]);

  const requestCancelBulkDelete = useCallback(() => {
    if (!isBulkDeleting || bulkDeleteCancelRequestedRef.current) {
      return;
    }

    bulkDeleteCancelRequestedRef.current = true;
    setIsBulkDeleteCancelRequested(true);
    setBulkDeleteProgress((previous) =>
      previous
        ? {
            ...previous,
            currentItemName: 'Cancelling delete...',
          }
        : previous
    );
  }, [isBulkDeleting]);

  const promptDeleteForever = useCallback(
    (item: Item) => {
      if (isBulkDeleting) {
        return;
      }

      setDeleteConfirmState({ visible: true, mode: 'single', item });
    },
    [isBulkDeleting]
  );

  const promptDeleteSelected = useCallback(() => {
    if (selectedCount === 0 || isBulkDeleting || Boolean(processingId)) {
      return;
    }

    setDeleteConfirmState({ visible: true, mode: 'bulk', item: null });
  }, [isBulkDeleting, processingId, selectedCount]);

  const confirmDeleteAction = useCallback(async () => {
    if (!deleteConfirmState.visible) {
      return;
    }

    closeDeleteConfirm();

    if (deleteConfirmState.mode === 'single' && deleteConfirmState.item) {
      await handleDeleteForever(deleteConfirmState.item);
      return;
    }

    if (deleteConfirmState.mode === 'bulk') {
      await handleDeleteSelected();
    }
  }, [closeDeleteConfirm, deleteConfirmState, handleDeleteForever, handleDeleteSelected]);

  return (
    <WebWorkspaceShell
      title="Bin"
      subtitle="Items in bin will be auto-deleted after retention period"
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search in bin"
    >
      {isLoading ? (
        <LoadingSkeleton variant="drive-list" count={7} />
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            filteredItems.length === 0 && styles.emptyContent,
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
              {canManageTrash ? (
                <View
                  style={[
                    styles.bulkRow,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surface,
                    },
                  ]}
                >
                <View style={styles.bulkLeft}>
                  <Pressable
                    onPress={toggleSelectAllFiltered}
                    disabled={isBulkDeleting || Boolean(processingId)}
                    style={({ pressed, hovered }: any) => [
                      styles.bulkSelectButton,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                      },
                      hovered && !isBulkDeleting && !processingId && { opacity: 0.94 },
                      pressed && !isBulkDeleting && !processingId && { opacity: 0.84 },
                      (isBulkDeleting || Boolean(processingId)) && { opacity: 0.5 },
                    ]}
                  >
                    <Ionicons
                      name={areAllFilteredSelected ? 'checkbox' : 'square-outline'}
                      size={16}
                      color={areAllFilteredSelected ? theme.colors.primary : theme.colors.textSecondary}
                    />
                    <Text style={[styles.bulkSelectButtonText, { color: theme.colors.text }]}> 
                      {areAllFilteredSelected ? 'Unselect all' : 'Select all'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={clearSelection}
                    disabled={selectedCount === 0 || isBulkDeleting || Boolean(processingId)}
                    style={({ pressed, hovered }: any) => [
                      styles.bulkClearButton,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                      },
                      hovered && selectedCount > 0 && !isBulkDeleting && !processingId && { opacity: 0.94 },
                      pressed && selectedCount > 0 && !isBulkDeleting && !processingId && { opacity: 0.84 },
                      (selectedCount === 0 || isBulkDeleting || Boolean(processingId)) && { opacity: 0.45 },
                    ]}
                  >
                    <Text style={[styles.bulkClearText, { color: theme.colors.textSecondary }]}>Clear</Text>
                  </Pressable>
                </View>

                <View style={styles.bulkRight}>
                  {isBulkDeleting && bulkDeleteProgress ? (
                    <View style={styles.bulkProgressWrap}>
                      <Text style={[styles.bulkProgressTitle, { color: theme.colors.textSecondary }]}> 
                        Deleting {bulkDeletePercent}% • {bulkDeleteProgress.completed}/{bulkDeleteProgress.total}
                      </Text>
                      <View style={[styles.bulkProgressTrack, { backgroundColor: theme.colors.border }]}> 
                        <View
                          style={[
                            styles.bulkProgressFill,
                            {
                              width: `${bulkDeletePercent}%`,
                              backgroundColor: theme.colors.danger,
                            },
                          ]}
                        />
                      </View>
                      <Text style={[styles.bulkProgressItemText, { color: theme.colors.textTertiary }]} numberOfLines={1}>
                        {bulkDeleteProgress.currentItemName}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.bulkCountText, { color: theme.colors.textSecondary }]}> 
                      {selectedCount} selected
                    </Text>
                  )}

                  {isBulkDeleting ? (
                    <Pressable
                      onPress={requestCancelBulkDelete}
                      disabled={isBulkDeleteCancelRequested}
                      style={({ pressed, hovered }: any) => [
                        styles.bulkCancelButton,
                        {
                          borderColor: theme.colors.danger,
                          backgroundColor: theme.colors.dangerLight,
                        },
                        hovered && !isBulkDeleteCancelRequested && { opacity: 0.94 },
                        pressed && !isBulkDeleteCancelRequested && { opacity: 0.84 },
                        isBulkDeleteCancelRequested && { opacity: 0.6 },
                      ]}
                    >
                      <Text style={[styles.bulkCancelText, { color: theme.colors.danger }]}> 
                        {isBulkDeleteCancelRequested ? 'Cancelling...' : 'Cancel'}
                      </Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    onPress={promptDeleteSelected}
                    disabled={selectedCount === 0 || isBulkDeleting || Boolean(processingId)}
                    style={({ pressed, hovered }: any) => [
                      styles.bulkDeleteButton,
                      {
                        backgroundColor: theme.colors.danger,
                      },
                      hovered && selectedCount > 0 && !isBulkDeleting && { opacity: 0.94 },
                      pressed && selectedCount > 0 && !isBulkDeleting && { opacity: 0.84 },
                      (selectedCount === 0 || isBulkDeleting || Boolean(processingId)) && { opacity: 0.5 },
                    ]}
                    >
                    {isBulkDeleting ? (
                      <>
                        <ActivityIndicator size="small" color={theme.colors.textInverse} />
                        <Text style={[styles.bulkDeleteText, { color: theme.colors.textInverse }]}> 
                          Deleting {bulkDeletePercent}%
                        </Text>
                      </>
                    ) : (
                      <>
                        <Ionicons name="trash-outline" size={14} color={theme.colors.textInverse} />
                        <Text style={[styles.bulkDeleteText, { color: theme.colors.textInverse }]}>Delete selected</Text>
                      </>
                    )}
                  </Pressable>
                </View>
                </View>
              ) : null}

              <View style={[styles.headerRow, { borderBottomColor: theme.colors.divider }]}> 
                {canManageTrash ? (
                  <Pressable
                    onPress={toggleSelectAllFiltered}
                    disabled={isBulkDeleting || Boolean(processingId)}
                    style={[styles.headerSelectCell, (isBulkDeleting || Boolean(processingId)) && { opacity: 0.5 }]}
                  >
                    <Ionicons
                      name={areAllFilteredSelected ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={areAllFilteredSelected ? theme.colors.primary : theme.colors.textSecondary}
                    />
                  </Pressable>
                ) : null}
                <Text style={[styles.headerName, { color: theme.colors.textSecondary }]}>Name</Text>
                <Text style={[styles.headerDeleted, { color: theme.colors.textSecondary }]}>Deleted at</Text>
                <Text style={[styles.headerSize, { color: theme.colors.textSecondary }]}>File size</Text>
                {canManageTrash ? (
                  <Text style={[styles.headerActions, { color: theme.colors.textSecondary }]}>Actions</Text>
                ) : null}
              </View>
            </>
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}> 
              <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>Bin is empty</Text>
              <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Deleted files will appear here</Text>
            </View>
          }
          renderItem={({ item }) => {
            const pending = isBulkDeleting || processingId === item.id;
            const isSelected = selectedItemIds.has(item.id);

            return (
              <View
                style={[
                  styles.row,
                  { borderBottomColor: theme.colors.divider },
                  isSelected && { backgroundColor: theme.colors.primary + '12' },
                ]}
              > 
                {canManageTrash ? (
                  <Pressable
                    onPress={() => toggleSelectItem(item.id)}
                    disabled={pending}
                    style={[styles.rowSelectCell, pending && { opacity: 0.5 }]}
                  >
                    <Ionicons
                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={isSelected ? theme.colors.primary : theme.colors.textSecondary}
                    />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => handlePreviewItem(item)}
                  style={({ hovered, pressed }: any) => [
                    styles.nameCell,
                    hovered && { opacity: 0.94 },
                    pressed && { opacity: 0.82 },
                  ]}
                > 
                  <FileIcon
                    extension={isFileItem(item) ? item.extension : ''}
                    isFolder={item.type === 'folder'}
                    size={20}
                  />
                  <Text style={[styles.nameText, { color: theme.colors.text }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
                <Text style={[styles.deletedCell, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                  {item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '-'}
                </Text>
                <Text style={[styles.sizeCell, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                  {isFileItem(item) ? formatFileSize(item.size) : '-'}
                </Text>
                {canManageTrash ? <View style={styles.actionsCell}> 
                  {canManageTrash ? (
                    <>
                      <Pressable
                        onPress={() => handlePreviewItem(item)}
                        disabled={pending}
                        style={[
                          styles.actionButton,
                          {
                            borderColor: theme.colors.primary + '33',
                            backgroundColor: theme.colors.primary + '12',
                          },
                          pending && { opacity: 0.6 },
                        ]}
                      >
                        <Text style={[styles.actionButtonText, { color: theme.colors.primary }]}>Preview</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleRestore(item)}
                        disabled={pending}
                        style={[
                          styles.actionButton,
                          {
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surface,
                          },
                          pending && { opacity: 0.6 },
                        ]}
                      >
                        <Text style={[styles.actionButtonText, { color: theme.colors.text }]}>Restore</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => promptDeleteForever(item)}
                        disabled={pending}
                        style={[
                          styles.actionButton,
                          {
                            borderColor: theme.colors.danger + '33',
                            backgroundColor: theme.colors.dangerLight,
                          },
                          pending && { opacity: 0.6 },
                        ]}
                      >
                        <Text style={[styles.actionButtonText, { color: theme.colors.danger }]}>Delete</Text>
                      </Pressable>
                    </>
                  ) : null}
                </View> : null}
              </View>
            );
          }}
        />
      )}

      {isBulkDeleting && bulkDeleteProgress ? (
        <View style={styles.bulkDeleteOverlay} pointerEvents="auto">
          <View
            style={[
              styles.bulkDeleteStatusCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.bulkDeleteStatusOrb,
                {
                  borderColor: theme.colors.danger,
                  backgroundColor: theme.colors.dangerLight,
                  transform: [{ scale: bulkDeletePulseAnim }],
                },
              ]}
            >
              <Animated.View style={{ transform: [{ rotate: bulkDeleteIconRotate }] }}>
                <Ionicons name="trash-outline" size={22} color={theme.colors.danger} />
              </Animated.View>
            </Animated.View>

            <Text style={[styles.bulkDeleteStatusTitle, { color: theme.colors.text }]}>Deleting from bin...</Text>

            <Text style={[styles.bulkDeleteStatusCurrentItem, { color: theme.colors.textSecondary }]} numberOfLines={1}>
              {bulkDeleteProgress.currentItemName}
            </Text>

            <View style={[styles.bulkDeleteStatusTrack, { backgroundColor: theme.colors.surfaceElevated }]}> 
              <View
                style={[
                  styles.bulkDeleteStatusFill,
                  {
                    width: `${bulkDeletePercent}%`,
                    backgroundColor: theme.colors.danger,
                  },
                ]}
              />
            </View>

            <Text style={[styles.bulkDeleteStatusMeta, { color: theme.colors.textSecondary }]}> 
              {bulkDeleteProgress.completed}/{bulkDeleteProgress.total} processed • {bulkDeleteProgress.successful} deleted
              {bulkDeleteProgress.failed > 0 ? ` • ${bulkDeleteProgress.failed} failed` : ''}
            </Text>

            <Pressable
              onPress={requestCancelBulkDelete}
              disabled={isBulkDeleteCancelRequested}
              style={[
                styles.bulkDeleteStatusCancelButton,
                {
                  borderColor: theme.colors.danger,
                  backgroundColor: theme.colors.dangerLight,
                  opacity: isBulkDeleteCancelRequested ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.bulkDeleteStatusCancelText, { color: theme.colors.danger }]}> 
                {isBulkDeleteCancelRequested ? 'Cancelling...' : 'Cancel'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ConfirmActionModal
        visible={deleteConfirmState.visible}
        title={deleteConfirmState.mode === 'bulk' ? 'Delete selected items?' : 'Delete forever?'}
        message={
          deleteConfirmState.mode === 'bulk'
            ? `Delete ${selectedCount} selected ${selectedCount === 1 ? 'item' : 'items'} forever? This cannot be undone.`
            : `Delete "${deleteConfirmState.item?.name || 'this item'}" forever? This cannot be undone.`
        }
        confirmLabel={deleteConfirmState.mode === 'bulk' ? 'Delete selected' : 'Delete forever'}
        isLoading={isBulkDeleting || Boolean(processingId)}
        onCancel={closeDeleteConfirm}
        onConfirm={() => {
          void confirmDeleteAction();
        }}
      />
    </WebWorkspaceShell>
  );
};

const styles = StyleSheet.create({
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
  bulkRow: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  bulkLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  bulkRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  bulkSelectButton: {
    minHeight: 32,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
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
  bulkSelectButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bulkClearButton: {
    minHeight: 32,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  bulkClearText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bulkCountText: {
    fontSize: 12,
    fontWeight: '500',
  },
  bulkProgressWrap: {
    minWidth: 220,
    maxWidth: 300,
    gap: 4,
  },
  bulkProgressTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  bulkProgressTrack: {
    height: 6,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
  },
  bulkProgressFill: {
    height: '100%',
    borderRadius: borderRadius.round,
  },
  bulkProgressItemText: {
    fontSize: 11,
  },
  bulkCancelButton: {
    minHeight: 32,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  bulkCancelText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bulkDeleteButton: {
    minHeight: 32,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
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
  bulkDeleteText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bulkDeleteOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MODAL_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 120,
  },
  bulkDeleteStatusCard: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
  },
  bulkDeleteStatusOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkDeleteStatusTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  bulkDeleteStatusCurrentItem: {
    width: '100%',
    fontSize: 12,
    textAlign: 'center',
  },
  bulkDeleteStatusTrack: {
    width: '100%',
    height: 8,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
  },
  bulkDeleteStatusFill: {
    height: '100%',
    borderRadius: borderRadius.round,
  },
  bulkDeleteStatusMeta: {
    fontSize: 12,
    textAlign: 'center',
  },
  bulkDeleteStatusCancelButton: {
    minHeight: 34,
    minWidth: 140,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  bulkDeleteStatusCancelText: {
    fontSize: 12,
    fontWeight: '700',
  },
  headerRow: {
    minHeight: 42,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerSelectCell: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  headerName: {
    flex: 2,
    fontSize: 12,
    fontWeight: '600',
  },
  headerDeleted: {
    width: 250,
    fontSize: 12,
    fontWeight: '600',
  },
  headerSize: {
    width: 140,
    fontSize: 12,
    fontWeight: '600',
  },
  headerActions: {
    width: 220,
    fontSize: 12,
    fontWeight: '600',
  },
  row: {
    minHeight: 58,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowSelectCell: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  nameCell: {
    flex: 2,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nameText: {
    flex: 1,
    fontSize: 15,
  },
  deletedCell: {
    width: 250,
    fontSize: 14,
  },
  sizeCell: {
    width: 140,
    fontSize: 14,
  },
  actionsCell: {
    width: 220,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionButton: {
    height: 34,
    minWidth: 86,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    fontSize: 12,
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

export default WebTrashScreen;
