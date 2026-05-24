import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW, spacing, useTheme } from '../theme';

type ConfirmActionModalProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  isLoading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  isLoading = false,
  onCancel,
  onConfirm,
}) => {
  const { theme } = useTheme();
  const isDanger = tone === 'danger';
  const accentColor = isDanger ? theme.colors.danger : theme.colors.primary;
  const accentSoftColor = isDanger ? theme.colors.dangerLight : theme.colors.primaryLight + '24';
  const iconName = isDanger ? 'alert-circle-outline' : 'help-circle-outline';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.overlay} onPress={() => !isLoading && onCancel()}>
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
            },
          ]}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={[styles.iconWrap, { backgroundColor: accentSoftColor, borderColor: accentColor + '44' }]}>
            <Ionicons name={iconName} size={22} color={accentColor} />
          </View>

          <Text style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
          <Text style={[styles.message, { color: theme.colors.textSecondary }]}>{message}</Text>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={onCancel}
              disabled={isLoading}
              style={({ pressed, hovered }: any) => [
                styles.button,
                styles.cancelButton,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
                hovered && { opacity: 0.95 },
                pressed && { opacity: 0.82 },
                isLoading && { opacity: 0.5 },
              ]}
            >
              <Text style={[styles.cancelText, { color: theme.colors.text }]}>{cancelLabel}</Text>
            </Pressable>

            <Pressable
              onPress={onConfirm}
              disabled={isLoading}
              style={({ pressed, hovered }: any) => [
                styles.button,
                { backgroundColor: accentColor },
                hovered && { opacity: 0.95 },
                pressed && { opacity: 0.82 },
                isLoading && { opacity: 0.6 },
              ]}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color={theme.colors.textInverse} />
              ) : (
                <Text style={[styles.confirmText, { color: theme.colors.textInverse }]}>{confirmLabel}</Text>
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
    maxWidth: 420,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    ...MODAL_SURFACE_SHADOW,
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: spacing.md,
    fontSize: 22,
    fontWeight: '800',
  },
  message: {
    marginTop: spacing.xs,
    fontSize: 14,
    lineHeight: 20,
  },
  actionsRow: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  button: {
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
  cancelButton: {
    borderWidth: 1,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '800',
  },
});

export default ConfirmActionModal;
