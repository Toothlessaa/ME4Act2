/**
 * File/Folder list item component for FileFlow
 * Supports selection mode for multi-select operations
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, spacing, borderRadius } from '../theme';
import type { Item } from '@/types/file';
import { isFileItem } from '@/types/file';
import type { FileItemRowProps } from '@/types/ui/FileItemRowProps';
import { formatFileSize } from '../api/filesApi';
import { formatPhpBidPrice, parseFolderBiddingMetadata } from '../services/folderBidding';
import FileIcon from './FileIcon';

export const FileItemRow: React.FC<FileItemRowProps> = ({
  item,
  isGrid = false,
  isSelectionMode = false,
  isSelected = false,
  onPress,
  onLongPress,
  onMenuPress,
}) => {
  const { theme } = useTheme();

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return 'Today';
    } else if (diffDays === 1) {
      return 'Yesterday';
    } else if (diffDays < 7) {
      return `${diffDays} days ago`;
    } else {
      return date.toLocaleDateString();
    }
  };

  const getSubtitle = () => {
    const biddingMeta = parseFolderBiddingMetadata(item.description);

    if (isFileItem(item)) {
      const defaultSubtitle = `${formatFileSize(item.size)} • ${formatDate(item.modifiedAt)}`;
      return biddingMeta
        ? `${defaultSubtitle} • BIDDING ${formatPhpBidPrice(biddingMeta.amount)}`
        : defaultSubtitle;
    }

    if (biddingMeta) {
      return `${formatDate(item.modifiedAt)} • BIDDING ${formatPhpBidPrice(biddingMeta.amount)}`;
    }

    return formatDate(item.modifiedAt);
  };

  const biddingMeta = parseFolderBiddingMetadata(item.description);

  // Selection checkbox component
  const SelectionCheckbox = () => (
    <View
      style={[
        styles.checkbox,
        {
          backgroundColor: isSelected ? theme.colors.primary : 'transparent',
          borderColor: isSelected ? theme.colors.primary : theme.colors.border,
        },
      ]}
    >
      {isSelected && (
        <Ionicons name="checkmark" size={14} color="#fff" />
      )}
    </View>
  );

  if (isGrid) {
    return (
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        style={({ pressed, hovered }: any) => [
          styles.gridItem,
          {
            backgroundColor: isSelected ? theme.colors.primaryLight + '30' : theme.colors.card,
            borderColor: isSelected ? theme.colors.primary : theme.colors.border,
          },
          hovered && { backgroundColor: isSelected ? theme.colors.primaryLight + '40' : theme.colors.cardHover },
          pressed && { opacity: 0.8 },
        ]}
      >
        {isSelectionMode && (
          <View style={styles.gridCheckboxContainer}>
            <SelectionCheckbox />
          </View>
        )}
        <View style={styles.gridIconContainer}>
          <FileIcon
            extension={isFileItem(item) ? item.extension : ''}
            isFolder={item.type === 'folder'}
            size={48}
          />
          {item.starred && (
            <Ionicons
              name="star"
              size={14}
              color={theme.colors.primary}
              style={styles.starBadge}
            />
          )}
        </View>
        <Text
          style={[styles.gridName, { color: theme.colors.text }]}
          numberOfLines={2}
        >
          {item.name}
        </Text>
        {biddingMeta ? (
          <Text style={[styles.gridBiddingMeta, { color: theme.colors.primary }]} numberOfLines={1}>
            BIDDING {formatPhpBidPrice(biddingMeta.amount)}
          </Text>
        ) : null}
        <Text
          style={[styles.gridMeta, { color: theme.colors.textSecondary }]}
          numberOfLines={1}
        >
          {formatDate(item.modifiedAt)}
        </Text>
        {item.sharedWith.length > 0 && (
          <Ionicons
            name="people"
            size={12}
            color={theme.colors.textTertiary}
            style={styles.sharedBadge}
          />
        )}
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed, hovered }: any) => [
        styles.listItem,
        {
          backgroundColor: isSelected ? theme.colors.primaryLight + '30' : theme.colors.surface,
          borderBottomColor: theme.colors.divider,
        },
        hovered && { backgroundColor: isSelected ? theme.colors.primaryLight + '40' : theme.colors.cardHover },
        pressed && { opacity: 0.8 },
      ]}
    >
      {isSelectionMode && (
        <View style={styles.checkboxContainer}>
          <SelectionCheckbox />
        </View>
      )}
      
      <View style={styles.iconContainer}>
        <FileIcon
          extension={isFileItem(item) ? item.extension : ''}
          isFolder={item.type === 'folder'}
          size={40}
        />
      </View>
      
      <View style={styles.content}>
        <View style={styles.nameRow}>
          <Text
            style={[styles.name, { color: theme.colors.text }]}
            numberOfLines={1}
          >
            {item.name}
          </Text>
          {biddingMeta ? (
            <View style={[styles.biddingBadge, { borderColor: theme.colors.primary + '55' }]}>
              <Text style={[styles.biddingBadgeText, { color: theme.colors.primary }]}>Bidding</Text>
            </View>
          ) : null}
          {item.starred && (
            <Ionicons
              name="star"
              size={14}
              color={theme.colors.primary}
            />
          )}
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: theme.colors.textSecondary }]}>
            {getSubtitle()}
          </Text>
          {item.sharedWith.length > 0 && (
            <View style={styles.sharedIndicator}>
              <Ionicons
                name="people"
                size={12}
                color={theme.colors.textTertiary}
              />
            </View>
          )}
        </View>
      </View>

      {!isSelectionMode && onMenuPress && (
        <Pressable
          onPress={onMenuPress}
          style={({ pressed }: any) => [
            styles.menuButton,
            pressed && { opacity: 0.5 },
          ]}
          hitSlop={8}
        >
          <Ionicons
            name="ellipsis-vertical"
            size={20}
            color={theme.colors.textSecondary}
          />
        </Pressable>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
        transition: 'background-color 0.2s ease',
        userSelect: 'none' as any,
      },
    }),
  },
  checkboxContainer: {
    marginRight: spacing.sm,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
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
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  name: {
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  meta: {
    fontSize: 12,
  },
  sharedIndicator: {
    marginLeft: spacing.sm,
  },
  menuButton: {
    padding: spacing.sm,
    marginLeft: spacing.sm,
  },
  // Grid styles
  gridItem: {
    width: '48%',
    aspectRatio: 1,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    marginBottom: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
        transition: 'background-color 0.2s ease',
        userSelect: 'none' as any,
      },
    }),
  },
  gridCheckboxContainer: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
  },
  gridIconContainer: {
    position: 'relative',
  },
  gridName: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  gridMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  gridBiddingMeta: {
    fontSize: 10,
    marginTop: 2,
    fontWeight: '700',
    textAlign: 'center',
  },
  biddingBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  biddingBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  starBadge: {
    position: 'absolute',
    top: -4,
    right: -8,
  },
  sharedBadge: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
  },
});

export default FileItemRow;
