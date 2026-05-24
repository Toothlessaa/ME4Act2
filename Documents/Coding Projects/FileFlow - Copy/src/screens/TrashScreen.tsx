/**
 * Trash Screen for FileFlow
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  RefreshControl,
  Modal,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, spacing, borderRadius, shadow, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../theme';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { canDeleteArchive } from '../services/rbac';
import type { Item } from '@/types/file';
import { isFileItem } from '@/types/file';
import { listTrash, restoreItem, permanentlyDelete, formatFileSize } from '../api/filesApi';

import FileIcon from '../components/FileIcon';
import LoadingSkeleton from '../components/LoadingSkeleton';
import EmptyState from '../components/EmptyState';
import type { RootStackParamList } from '@/types/navigation';

type RootNavigation = NativeStackNavigationProp<RootStackParamList>;

export const TrashScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<RootNavigation>();
  const canManageTrash = canDeleteArchive(user);
  const [items, setItems] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [showActionModal, setShowActionModal] = useState(false);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);

  const clearSelectionMode = useCallback(() => {
    setIsSelectionMode(false);
    setSelectedItems(new Set());
  }, []);

  const resetTransientUiState = useCallback(() => {
    clearSelectionMode();
    setShowActionModal(false);
    setSelectedItem(null);
  }, [clearSelectionMode]);

  const loadItems = useCallback(async () => {
    try {
      const data = await listTrash();
      setItems(data);
      setSelectedItems((previous) => {
        if (previous.size === 0) {
          return previous;
        }

        const availableIds = new Set(data.map((item) => item.id));
        return new Set(Array.from(previous).filter((id) => availableIds.has(id)));
      });
    } catch (error) {
      showToast('Failed to load bin', 'error');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      loadItems();

      return () => {
        resetTransientUiState();
      };
    }, [loadItems, resetTransientUiState])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadItems();
  };

  const closeActionModal = () => {
    setShowActionModal(false);
    setSelectedItem(null);
  };

  const enterSelectionMode = () => {
    if (items.length === 0) return;
    setIsSelectionMode(true);
    setSelectedItems(new Set());
  };

  const toggleItemSelection = (itemId: string) => {
    setSelectedItems((previous) => {
      const next = new Set(previous);

      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }

      return next;
    });
  };

  const handleLongPress = (item: Item) => {
    if (!isSelectionMode) {
      setIsSelectionMode(true);
      setSelectedItems(new Set([item.id]));
      return;
    }

    toggleItemSelection(item.id);
  };

  const handleSelectAll = () => {
    if (items.length === 0) return;

    if (selectedItems.size === items.length) {
      setSelectedItems(new Set());
      return;
    }

    setSelectedItems(new Set(items.map((item) => item.id)));
    setIsSelectionMode(true);
  };

  const handleBatchRestore = async () => {
    if (selectedItems.size === 0) return;

    const selectedCount = selectedItems.size;
    const targetIds = Array.from(selectedItems);

    const executeRestore = async () => {
      setIsBatchProcessing(true);

      try {
        const results = await Promise.allSettled(targetIds.map((id) => restoreItem(id)));
        const restoredCount = results.filter((result) => result.status === 'fulfilled').length;
        const failedCount = targetIds.length - restoredCount;

        if (restoredCount > 0 && failedCount === 0) {
          showToast(`${restoredCount} item${restoredCount !== 1 ? 's' : ''} restored`, 'success');
        } else if (restoredCount > 0) {
          showToast(`${restoredCount} restored, ${failedCount} failed`, 'warning');
        } else {
          showToast('Failed to restore selected items', 'error');
        }

        loadItems();
      } finally {
        setIsBatchProcessing(false);
      }
    };

    const promptMessage = `Restore ${selectedCount} selected item${selectedCount !== 1 ? 's' : ''} from bin?`;

    if (Platform.OS === 'web') {
      if (confirm(promptMessage)) {
        executeRestore();
      }
      return;
    }

    Alert.alert('Restore Items', promptMessage, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restore', onPress: executeRestore },
    ]);
  };

  const handleBatchPermanentDelete = async () => {
    if (selectedItems.size === 0) return;

    const selectedCount = selectedItems.size;
    const targetIds = Array.from(selectedItems);

    const executeDelete = async () => {
      setIsBatchProcessing(true);

      try {
        const results = await Promise.allSettled(targetIds.map((id) => permanentlyDelete(id)));
        const deletedCount = results.filter((result) => result.status === 'fulfilled').length;
        const failedCount = targetIds.length - deletedCount;

        if (deletedCount > 0 && failedCount === 0) {
          showToast(`${deletedCount} item${deletedCount !== 1 ? 's' : ''} deleted forever`, 'success');
        } else if (deletedCount > 0) {
          showToast(`${deletedCount} deleted, ${failedCount} failed`, 'warning');
        } else {
          showToast('Failed to delete selected items', 'error');
        }

        loadItems();
      } finally {
        setIsBatchProcessing(false);
      }
    };

    const promptMessage = `Permanently delete ${selectedCount} selected item${selectedCount !== 1 ? 's' : ''}? This cannot be undone.`;

    if (Platform.OS === 'web') {
      if (confirm(promptMessage)) {
        executeDelete();
      }
      return;
    }

    Alert.alert('Delete Forever', promptMessage, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete Forever', style: 'destructive', onPress: executeDelete },
    ]);
  };

  const handleRestore = async () => {
    if (!selectedItem) return;

    const doRestore = async () => {
      try {
        await restoreItem(selectedItem.id);
        showToast('Item restored', 'success');
        closeActionModal();
        loadItems();
      } catch (error) {
        showToast('Failed to restore item', 'error');
      }
    };

    const promptMessage = `Restore "${selectedItem.name}" from bin?`;

    if (Platform.OS === 'web') {
      if (confirm(promptMessage)) {
        doRestore();
      }
      return;
    }

    Alert.alert('Restore Item', promptMessage, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restore', onPress: doRestore },
    ]);
  };

  const handlePermanentDelete = async () => {
    if (!selectedItem) return;

    const doDelete = async () => {
      try {
        await permanentlyDelete(selectedItem.id);
        showToast('Item permanently deleted', 'success');
        closeActionModal();
        loadItems();
      } catch (error) {
        showToast('Failed to delete item', 'error');
      }
    };

    if (Platform.OS === 'web') {
      if (confirm(`Permanently delete "${selectedItem.name}"? This cannot be undone.`)) {
        doDelete();
      }
    } else {
      Alert.alert(
        'Permanently Delete',
        `Permanently delete "${selectedItem.name}"? This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete Forever', style: 'destructive', onPress: doDelete },
        ]
      );
    }
  };

  const formatDeletedDate = (dateStr?: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return `Deleted ${date.toLocaleDateString()}`;
  };

  const isAllSelected = items.length > 0 && selectedItems.size === items.length;

  const handlePreviewItem = useCallback(
    (item: Item) => {
      navigation.navigate('FilePreview', { item });
    },
    [navigation]
  );

  const renderItem = ({ item }: { item: Item }) => {
    const isSelected = selectedItems.has(item.id);

    return (
      <Pressable
        onPress={() => {
          if (canManageTrash && isSelectionMode) {
            toggleItemSelection(item.id);
            return;
          }

          handlePreviewItem(item);
        }}
        onLongPress={() => {
          if (canManageTrash) {
            handleLongPress(item);
          }
        }}
        delayLongPress={220}
        style={({ pressed, hovered }: any) => [
          styles.itemRow,
          {
            backgroundColor: isSelected ? theme.colors.primary + '20' : theme.colors.surface,
            borderBottomColor: theme.colors.divider,
          },
          hovered && { backgroundColor: isSelected ? theme.colors.primary + '25' : theme.colors.cardHover },
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={styles.iconContainer}>
          <FileIcon
            extension={isFileItem(item) ? item.extension : ''}
            isFolder={item.type === 'folder'}
            size={40}
          />
        </View>
        <View style={styles.content}>
          <Text
            style={[styles.name, { color: theme.colors.text }]}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          <Text style={[styles.meta, { color: theme.colors.textSecondary }]}>
            {formatDeletedDate(item.deletedAt)}
            {isFileItem(item) && ` • ${formatFileSize(item.size)}`}
          </Text>
        </View>

        {canManageTrash && isSelectionMode ? (
          <Ionicons
            name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
            size={22}
            color={isSelected ? theme.colors.primary : theme.colors.textTertiary}
          />
        ) : canManageTrash ? (
          <Ionicons
            name="ellipsis-vertical"
            size={20}
            color={theme.colors.textSecondary}
          />
        ) : (
          <Ionicons
            name="eye-outline"
            size={20}
            color={theme.colors.textSecondary}
          />
        )}
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Header */}
      {isSelectionMode && canManageTrash ? (
        <View
          style={[
            styles.selectionHeader,
            {
              paddingTop: insets.top + spacing.md,
              backgroundColor: theme.colors.primary,
            },
          ]}
        >
          <View style={styles.selectionHeaderContent}>
            <View style={styles.selectionLeft}>
              <Pressable onPress={clearSelectionMode} style={styles.selectionButton}>
                <Ionicons name="close" size={24} color="#fff" />
              </Pressable>
              <Text style={styles.selectionCount}>{selectedItems.size} selected</Text>
            </View>
            <View style={styles.selectionRight}>
              <Pressable onPress={handleSelectAll} style={styles.selectionButton}>
                <Ionicons name={isAllSelected ? 'checkbox' : 'checkbox-outline'} size={22} color="#fff" />
              </Pressable>
              <Pressable
                onPress={handleBatchRestore}
                disabled={selectedItems.size === 0 || isBatchProcessing}
                style={[styles.selectionButton, (selectedItems.size === 0 || isBatchProcessing) && { opacity: 0.5 }]}
              >
                {isBatchProcessing ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="refresh-outline" size={22} color="#fff" />
                )}
              </Pressable>
              <Pressable
                onPress={handleBatchPermanentDelete}
                disabled={selectedItems.size === 0 || isBatchProcessing}
                style={[styles.selectionButton, (selectedItems.size === 0 || isBatchProcessing) && { opacity: 0.5 }]}
              >
                <Ionicons name="trash-outline" size={22} color="#fff" />
              </Pressable>
            </View>
          </View>
          <Text style={styles.selectionHint}>Tap X to exit selection mode</Text>
        </View>
      ) : (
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
          <View style={styles.headerTopRow}>
            <Text style={[styles.title, { color: theme.colors.primary }]}>Bin</Text>
            {items.length > 0 && canManageTrash ? (
              <Pressable
                onPress={enterSelectionMode}
                style={({ pressed, hovered }: any) => [
                  styles.selectModeButton,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
                  hovered && { backgroundColor: theme.colors.cardHover },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons name="checkmark-circle-outline" size={16} color={theme.colors.textSecondary} />
                <Text style={[styles.selectModeButtonText, { color: theme.colors.textSecondary }]}>Select</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}> 
            Items in bin will be deleted after 30 days
          </Text>
        </View>
      )}

      {/* Content */}
      {isLoading ? (
        <LoadingSkeleton count={6} />
      ) : items.length === 0 ? (
        <EmptyState
          icon="trash-outline"
          title="Bin is empty"
          description="Deleted files and folders will appear here"
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: 100 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          }
        />
      )}

      {/* Action Modal */}
      <Modal
        visible={showActionModal && canManageTrash}
        transparent
        animationType="fade"
        onRequestClose={closeActionModal}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={closeActionModal}
        >
          <Pressable
            style={[styles.modalContent, { backgroundColor: theme.colors.surface }]}
            onPress={(event) => event.stopPropagation()}
          >
            <Text
              style={[styles.modalTitle, { color: theme.colors.text }]}
              numberOfLines={1}
            >
              {selectedItem?.name}
            </Text>

            <Pressable
              onPress={() => {
                if (!selectedItem) {
                  return;
                }

                closeActionModal();
                handlePreviewItem(selectedItem);
              }}
              style={({ pressed, hovered }: any) => [
                styles.modalButton,
                hovered && { backgroundColor: theme.colors.cardHover },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="eye-outline" size={22} color={theme.colors.primary} />
              <Text style={[styles.modalButtonText, { color: theme.colors.text }]}>Preview</Text>
            </Pressable>

            <Pressable
              onPress={handleRestore}
              style={({ pressed, hovered }: any) => [
                styles.modalButton,
                hovered && { backgroundColor: theme.colors.cardHover },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="refresh-outline" size={22} color={theme.colors.success} />
              <Text style={[styles.modalButtonText, { color: theme.colors.text }]}>
                Restore
              </Text>
            </Pressable>

            <Pressable
              onPress={handlePermanentDelete}
              style={({ pressed, hovered }: any) => [
                styles.modalButton,
                hovered && { backgroundColor: theme.colors.cardHover },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="trash-outline" size={22} color={theme.colors.danger} />
              <Text style={[styles.modalButtonText, { color: theme.colors.danger }]}>
                Delete Forever
                </Text>
              </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: spacing.xs,
  },
  selectModeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  selectModeButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  selectionHeader: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  selectionHeaderContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  selectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  selectionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  selectionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionCount: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  selectionHint: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 12,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  listContent: {
    flexGrow: 1,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
  },
  iconContainer: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flex: 1,
    marginLeft: spacing.md,
  },
  name: {
    fontSize: 15,
    fontWeight: '500',
  },
  meta: {
    fontSize: 12,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalContent: {
    width: '100%',
    maxWidth: 320,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.lg,
  },
  modalButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
  },
  modalButtonText: {
    fontSize: 16,
    marginLeft: spacing.md,
  },
});

export default TrashScreen;
