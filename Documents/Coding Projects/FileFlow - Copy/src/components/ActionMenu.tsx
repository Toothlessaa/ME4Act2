/**
 * Action modal/menu for file operations
 */

import React from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, spacing, borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../theme';
import type { Item } from '@/types/file';
import { isFileItem } from '@/types/file';
import type { ActionMenuProps } from '@/types/ui/ActionMenuProps';

interface ActionMenuItem {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color?: string;
  destructive?: boolean;
}

export const ActionMenu: React.FC<ActionMenuProps> = ({
  visible,
  item,
  canRenameArchive = true,
  canDeleteArchive = true,
  canShareItems = true,
  onClose,
  onRename,
  onMove,
  onShare,
  onToggleStar,
  onDelete,
  onViewDetails,
}) => {
  const { theme } = useTheme();

  if (!item) return null;

  const menuItems: ActionMenuItem[] = [
    { id: 'details', label: 'View Details', icon: 'information-circle-outline' },
    ...(canRenameArchive
      ? ([{ id: 'rename', label: 'Rename', icon: 'pencil-outline' }] as ActionMenuItem[])
      : []),
    ...(canRenameArchive
      ? ([{ id: 'move', label: 'Move', icon: 'folder-outline' }] as ActionMenuItem[])
      : []),
    ...(canShareItems
      ? ([{ id: 'share', label: 'Share', icon: 'share-social-outline' }] as ActionMenuItem[])
      : []),
    {
      id: 'star',
      label: item.starred ? 'Remove from Starred' : 'Add to Starred',
      icon: item.starred ? 'star' : 'star-outline',
    },
    ...(canDeleteArchive
      ? ([{ id: 'delete', label: 'Move to Bin', icon: 'trash-outline', destructive: true }] as ActionMenuItem[])
      : []),
  ];

  const handleAction = (id: string) => {
    onClose();
    switch (id) {
      case 'details':
        onViewDetails();
        break;
      case 'rename':
        onRename();
        break;
      case 'move':
        onMove();
        break;
      case 'share':
        onShare();
        break;
      case 'star':
        onToggleStar();
        break;
      case 'delete':
        onDelete();
        break;
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={[
            styles.menu,
            {
              backgroundColor: theme.colors.surface,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <View
            style={[
              styles.header,
              { borderBottomColor: theme.colors.divider },
            ]}
          >
            <Text
              style={[styles.headerTitle, { color: theme.colors.text }]}
              numberOfLines={1}
            >
              {item.name}
            </Text>
            <Text style={[styles.headerType, { color: theme.colors.textSecondary }]}>
              {item.type === 'folder' ? 'Folder' : isFileItem(item) ? item.extension.toUpperCase() : 'File'}
            </Text>
          </View>

          {/* Menu Items */}
          {menuItems.map((menuItem) => (
            <Pressable
              key={menuItem.id}
              onPress={() => handleAction(menuItem.id)}
              style={({ pressed, hovered }: any) => [
                styles.menuItem,
                hovered && { backgroundColor: theme.colors.cardHover },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={menuItem.icon}
                size={20}
                color={menuItem.destructive ? theme.colors.danger : theme.colors.text}
              />
              <Text
                style={[
                  styles.menuItemText,
                  {
                    color: menuItem.destructive ? theme.colors.danger : theme.colors.text,
                  },
                ]}
              >
                {menuItem.label}
              </Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  menu: {
    width: '100%',
    maxWidth: 320,
    borderRadius: borderRadius.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  header: {
    padding: spacing.lg,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  headerType: {
    fontSize: 12,
    marginTop: 2,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  menuItemText: {
    fontSize: 15,
    marginLeft: spacing.md,
  },
});

export default ActionMenu;
