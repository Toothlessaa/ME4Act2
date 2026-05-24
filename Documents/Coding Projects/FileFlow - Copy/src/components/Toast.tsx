/**
 * Toast notification system for FileFlow
 */

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, spacing, borderRadius, shadow } from '../theme';
import type { ToastProviderProps } from '@/types/ui/ToastProviderProps';

type ToastType = 'success' | 'error' | 'info' | 'warning';
type ToastVariant = 'default' | 'snackbar';

interface ToastOptions {
  variant?: ToastVariant;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  dismissible?: boolean;
}

interface Toast {
  id: string;
  message: string;
  type: ToastType;
  variant: ToastVariant;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  dismissible: boolean;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<ToastProviderProps> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const timeoutMapRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismissToast = useCallback((id: string) => {
    const timeoutHandle = timeoutMapRef.current[id];
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
      delete timeoutMapRef.current[id];
    }

    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  useEffect(() => {
    return () => {
      Object.values(timeoutMapRef.current).forEach((handle) => clearTimeout(handle));
      timeoutMapRef.current = {};
    };
  }, []);

  const showToast = useCallback((message: string, type: ToastType = 'info', options: ToastOptions = {}) => {
    const id = Date.now().toString();
    const variant = options.variant || 'default';
    const toastDuration = Math.max(1200, options.durationMs || (variant === 'snackbar' ? 6000 : 3000));

    setToasts((prev) => [
      ...prev,
      {
        id,
        message,
        type,
        variant,
        actionLabel: options.actionLabel,
        onAction: options.onAction,
        dismissible: options.dismissible !== false,
      },
    ]);

    timeoutMapRef.current[id] = setTimeout(() => {
      dismissToast(id);
    }, toastDuration);
  }, [dismissToast]);

  const handleToastAction = useCallback(
    (toast: Toast) => {
      dismissToast(toast.id);
      if (!toast.onAction) {
        return;
      }

      void Promise.resolve(toast.onAction()).catch(() => {
        // Action failure is handled by caller.
      });
    },
    [dismissToast]
  );

  const getToastColors = (type: ToastType) => {
    switch (type) {
      case 'success':
        return { bg: theme.colors.successLight, icon: theme.colors.success, iconName: 'checkmark-circle' as const };
      case 'error':
        return { bg: theme.colors.dangerLight, icon: theme.colors.danger, iconName: 'close-circle' as const };
      case 'warning':
        return { bg: theme.colors.warningLight, icon: theme.colors.warning, iconName: 'warning' as const };
      default:
        return { bg: theme.colors.infoLight, icon: theme.colors.info, iconName: 'information-circle' as const };
    }
  };

  const defaultToasts = toasts.filter((toast) => toast.variant === 'default');
  const snackbarToasts = toasts.filter((toast) => toast.variant === 'snackbar');

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <View pointerEvents="box-none" style={[styles.container, { top: insets.top + spacing.lg }]}> 
        {defaultToasts.map((toast) => {
          const colors = getToastColors(toast.type);
          return (
            <Pressable
              key={toast.id}
              onPress={() => {
                if (toast.dismissible) {
                  dismissToast(toast.id);
                }
              }}
              style={[
                styles.toast,
                {
                  backgroundColor: colors.bg,
                  borderLeftColor: colors.icon,
                },
              ]}
            >
              <Ionicons name={colors.iconName} size={20} color={colors.icon} />
              <Text style={[styles.toastText, { color: theme.colors.text }]}>
                {toast.message}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View
        pointerEvents="box-none"
        style={[styles.snackbarContainer, { bottom: Math.max(insets.bottom, spacing.sm) + spacing.lg }]}
      > 
        {snackbarToasts.map((toast) => {
          return (
            <View key={toast.id} style={styles.snackbar}> 
              <Text style={styles.snackbarText}>{toast.message}</Text>

              {toast.actionLabel && toast.onAction ? (
                <Pressable onPress={() => handleToastAction(toast)} style={styles.snackbarActionButton}>
                  <Text style={[styles.snackbarActionText, { color: theme.colors.primary }]}>{toast.actionLabel}</Text>
                </Pressable>
              ) : null}

              {toast.dismissible ? (
                <Pressable onPress={() => dismissToast(toast.id)} style={styles.snackbarCloseButton}>
                  <Ionicons name="close" size={18} color={theme.colors.textInverse} />
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 9999,
    alignItems: 'center',
  },
  snackbarContainer: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 10000,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
    borderLeftWidth: 4,
    marginBottom: spacing.sm,
    maxWidth: 400,
    width: '100%',
    ...shadow.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  snackbar: {
    minHeight: 52,
    maxWidth: 420,
    width: '100%',
    borderRadius: borderRadius.md,
    backgroundColor: '#1F2329',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...shadow.lg,
  },
  snackbarText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  snackbarActionButton: {
    minHeight: 30,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  snackbarActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  snackbarCloseButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  toastText: {
    marginLeft: spacing.sm,
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
});

export default ToastProvider;
