import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme, borderRadius, spacing, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../theme';

interface RenameItemModalProps {
  visible: boolean;
  value: string;
  currentName?: string;
  itemType?: 'file' | 'folder';
  title?: string;
  accentColor?: string;
  isLoading?: boolean;
  onChangeText: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const RenameItemModal: React.FC<RenameItemModalProps> = ({
  visible,
  value,
  currentName,
  itemType = 'file',
  title = 'Rename item',
  accentColor,
  isLoading = false,
  onChangeText,
  onCancel,
  onConfirm,
}) => {
  const { theme } = useTheme();

  const trimmedValue = value.trim();
  const iconName = itemType === 'folder' ? 'folder-open-outline' : 'document-text-outline';
  const highlightColor = accentColor || theme.colors.primary;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable
        style={styles.overlay}
        onPress={() => {
          if (!isLoading) {
            onCancel();
          }
        }}
      >
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
            },
          ]}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.headerRow}>
            <View
              style={[
                styles.iconWrap,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: highlightColor,
                },
              ]}
            >
              <Ionicons name={iconName} size={20} color={highlightColor} />
            </View>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
              <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Pick a clear name for this item.</Text>
            </View>
          </View>

          {currentName ? (
            <View
              style={[
                styles.currentNameWrap,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={[styles.currentNameLabel, { color: theme.colors.textTertiary }]}>Current</Text>
              <Text style={[styles.currentNameValue, { color: theme.colors.text }]} numberOfLines={1}>
                {currentName}
              </Text>
            </View>
          ) : null}

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.inputBackground,
                borderColor: theme.colors.inputBorder,
                color: theme.colors.text,
              },
            ]}
            placeholder="Enter new name"
            placeholderTextColor={theme.colors.inputPlaceholder}
            value={value}
            onChangeText={onChangeText}
            autoFocus
            editable={!isLoading}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (!isLoading && trimmedValue) {
                onConfirm();
              }
            }}
          />

          <Text style={[styles.hint, { color: theme.colors.textSecondary }]}>Duplicate names will auto-save as "name (1)".</Text>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={onCancel}
              disabled={isLoading}
              style={({ pressed, hovered }: any) => [
                styles.cancelButton,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
                hovered && { opacity: 0.95 },
                pressed && { opacity: 0.82 },
                isLoading && { opacity: 0.55 },
              ]}
            >
              <Text style={[styles.cancelText, { color: theme.colors.text }]}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={onConfirm}
              disabled={isLoading || !trimmedValue}
              style={({ pressed, hovered }: any) => [
                styles.confirmButton,
                { backgroundColor: highlightColor },
                hovered && { opacity: 0.95 },
                pressed && { opacity: 0.82 },
                (isLoading || !trimmedValue) && { opacity: 0.6 },
              ]}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color={theme.colors.textInverse} />
              ) : (
                <Text style={[styles.confirmText, { color: theme.colors.textInverse }]}>Save name</Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 2,
    fontSize: 13,
    lineHeight: 18,
  },
  currentNameWrap: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  currentNameLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  currentNameValue: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '600',
  },
  input: {
    marginTop: spacing.md,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: 15,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  hint: {
    marginTop: spacing.xs,
    fontSize: 12,
  },
  actionsRow: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  cancelButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
  confirmButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '800',
  },
});

export default RenameItemModal;
