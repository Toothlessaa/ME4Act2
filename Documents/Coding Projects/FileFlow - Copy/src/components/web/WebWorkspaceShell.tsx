import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  Modal,
  StyleSheet,
  Platform,
  Animated,
  Easing,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, shadow, spacing, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../../theme';
import { useAuth } from '../../context/AuthContext';
import type { RootStackParamList } from '@/types/navigation';
import { useKeyboardShortcuts, type ShortcutMap } from '../../hooks/useKeyboardShortcuts';
import { getUnreadInAppNotificationCount } from '@/api/filesApi';
import { subscribeUnreadNotificationCount } from '@/services/NotificationEvents';
import WebRightRailCalendar from './WebRightRailCalendar';
import WebRightRailTasks from './WebRightRailTasks';

type RightRailPanel = 'calendar' | 'tasks' | null;

interface WebWorkspaceShellProps {
  title: string;
  subtitle?: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  controls?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  showRightRail?: boolean;
  contentMaxWidth?: number;
}

const TOPBAR_HEIGHT = 72;
const NOTIFICATION_POLL_INTERVAL_MS = 12000;
const QUICK_HELP_ITEMS = [
  { label: 'Focus search', combo: 'Ctrl+F or /' },
  { label: 'Upload file', combo: 'Ctrl+U' },
  { label: 'Open shortcut help', combo: 'Ctrl+/ or ?' },
  { label: 'Jump to My Drive', combo: 'Alt+D' },
];

export const WebWorkspaceShell: React.FC<WebWorkspaceShellProps> = ({
  title,
  subtitle,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search in Drive',
  controls,
  actions,
  children,
  showRightRail = false,
  contentMaxWidth,
}) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const shellBackground = theme.dark ? theme.colors.background : '#F1F3F4';
  const searchInputRef = useRef<TextInput | null>(null);
  const [openRightRailPanel, setOpenRightRailPanel] = useState<RightRailPanel>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const bellWiggle = useRef(new Animated.Value(0)).current;
  const badgeBlink = useRef(new Animated.Value(1)).current;

  const isCalendarPanelOpen = openRightRailPanel === 'calendar';
  const isTasksPanelOpen = openRightRailPanel === 'tasks';

  const focusSearchInput = useCallback(() => {
    searchInputRef.current?.focus();
  }, []);

  const toggleRightRailPanel = useCallback((panel: Exclude<RightRailPanel, null>) => {
    setOpenRightRailPanel((previous) => (previous === panel ? null : panel));
  }, []);

  const shortcutMap = useMemo<ShortcutMap>(
    () => ({
      'ctrl+f': () => {
        focusSearchInput();
      },
      '/': () => {
        focusSearchInput();
      },
    }),
    [focusSearchInput]
  );

  useKeyboardShortcuts(shortcutMap, {
    enabled: Platform.OS === 'web',
    disableInEditable: true,
  });

  useEffect(() => {
    let isMounted = true;

    const loadUnreadCount = async () => {
      if (!user?.email) {
        if (isMounted) {
          setUnreadNotificationCount(0);
        }
        return;
      }

      try {
        const nextCount = await getUnreadInAppNotificationCount();
        if (isMounted) {
          setUnreadNotificationCount(nextCount);
        }
      } catch {
        // Keep previous count on transient fetch failures.
      }
    };

    void loadUnreadCount();

    const intervalId = setInterval(() => {
      void loadUnreadCount();
    }, NOTIFICATION_POLL_INTERVAL_MS);

    const documentRef = (globalThis as { document?: Document }).document;
    const handleVisibilityChange = () => {
      if (documentRef?.visibilityState === 'visible') {
        void loadUnreadCount();
      }
    };

    documentRef?.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
      documentRef?.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user?.email]);

  useEffect(() => {
    return subscribeUnreadNotificationCount((nextCount) => {
      setUnreadNotificationCount(nextCount);
    });
  }, []);

  useEffect(() => {
    if (unreadNotificationCount <= 0) {
      bellWiggle.stopAnimation();
      badgeBlink.stopAnimation();
      bellWiggle.setValue(0);
      badgeBlink.setValue(1);
      return;
    }

    const wiggleLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(1000),
        Animated.timing(bellWiggle, {
          toValue: 1,
          duration: 140,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(bellWiggle, {
          toValue: -1,
          duration: 140,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(bellWiggle, {
          toValue: 0.8,
          duration: 110,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(bellWiggle, {
          toValue: 0,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(1800),
      ])
    );

    const badgeLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(900),
        Animated.timing(badgeBlink, {
          toValue: 0,
          duration: 520,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(badgeBlink, {
          toValue: 1,
          duration: 620,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          useNativeDriver: true,
        }),
        Animated.delay(1700),
      ])
    );

    wiggleLoop.start();
    badgeLoop.start();

    return () => {
      wiggleLoop.stop();
      badgeLoop.stop();
      bellWiggle.stopAnimation();
      badgeBlink.stopAnimation();
      bellWiggle.setValue(0);
      badgeBlink.setValue(1);
    };
  }, [badgeBlink, bellWiggle, unreadNotificationCount]);

  const userInitial = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase();
  const hasUnreadNotifications = unreadNotificationCount > 0;
  const unreadBadgeLabel = unreadNotificationCount > 99 ? '99+' : String(unreadNotificationCount);
  const badgeOpacity = badgeBlink.interpolate({
    inputRange: [0, 1],
    outputRange: [0.05, 1],
  });
  const badgeScale = badgeBlink.interpolate({
    inputRange: [0, 1],
    outputRange: [0.78, 1],
  });
  const badgeLift = badgeBlink.interpolate({
    inputRange: [0, 1],
    outputRange: [-1.2, 0],
  });

  return (
    <View style={[styles.container, { backgroundColor: shellBackground }]}> 
      <View
        style={[
          styles.topbar,
          {
            height: TOPBAR_HEIGHT + insets.top,
            paddingTop: insets.top,
            borderBottomColor: theme.colors.divider,
          },
        ]}
      >
        <View style={styles.searchArea}>
          <View
            style={[
              styles.searchWrap,
              {
                backgroundColor: theme.dark ? '#24272F' : '#E9EDF3',
              },
            ]}
          >
            <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
            <TextInput
              ref={searchInputRef}
              value={searchValue}
              onChangeText={onSearchChange}
              placeholder={searchPlaceholder}
              placeholderTextColor={theme.colors.textTertiary}
              style={[styles.searchInput, { color: theme.colors.text }]}
            />
          </View>
        </View>

        <View style={styles.topbarRight}> 
          <Pressable
            style={({ hovered, pressed }: any) => [
              styles.iconButton,
              styles.notificationButton,
              hovered && { backgroundColor: theme.colors.cardHover },
              pressed && { opacity: 0.82 },
            ]}
            onPress={() => navigation.navigate('Notifications')}
            accessibilityLabel="Open notifications"
          >
            <Animated.View
              style={{
                transform: [
                  {
                    rotate: bellWiggle.interpolate({
                      inputRange: [-1, 0, 1],
                      outputRange: ['-13deg', '0deg', '13deg'],
                    }),
                  },
                  {
                    translateY: bellWiggle.interpolate({
                      inputRange: [-1, 0, 1],
                      outputRange: [0.6, 0, -0.8],
                    }),
                  },
                ],
              }}
            >
              <Ionicons
                name={hasUnreadNotifications ? 'notifications' : 'notifications-outline'}
                size={20}
                color={hasUnreadNotifications ? theme.colors.primary : theme.colors.textSecondary}
              />
            </Animated.View>

            {hasUnreadNotifications ? (
              <Animated.View
                style={[
                  styles.notificationBadge,
                  {
                    backgroundColor: theme.colors.danger,
                    opacity: badgeOpacity,
                    transform: [{ scale: badgeScale }, { translateY: badgeLift }],
                  },
                ]}
              >
                <Animated.Text style={[styles.notificationBadgeText, { opacity: badgeOpacity }]}>
                  {unreadBadgeLabel}
                </Animated.Text>
              </Animated.View>
            ) : null}
          </Pressable>
          <Pressable
            style={styles.iconButton}
            onPress={() => setShowHelpModal(true)}
            accessibilityLabel="Open quick help"
          >
            <Ionicons name="help-circle-outline" size={20} color={theme.colors.textSecondary} />
          </Pressable>
          <Pressable
            style={styles.iconButton}
            onPress={() => navigation.navigate('Settings')}
          >
            <Ionicons name="settings-outline" size={20} color={theme.colors.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate('Profile')}
            style={[styles.avatar, styles.avatarPressable, { backgroundColor: theme.colors.primary }]}
          >
            <Text style={styles.avatarText}>{userInitial}</Text>
          </Pressable>
        </View>
      </View>

      <Modal
        transparent
        visible={showHelpModal}
        animationType="fade"
        onRequestClose={() => setShowHelpModal(false)}
      >
        <Pressable
          style={[styles.helpModalBackdrop, { backgroundColor: MODAL_BACKDROP_COLOR }]}
          onPress={() => setShowHelpModal(false)}
        >
          <Pressable
            style={[
              styles.helpModalCard,
              {
                backgroundColor: theme.colors.surface,
              },
            ]}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.helpModalHeader}>
              <Text style={[styles.helpModalTitle, { color: theme.colors.text }]}>Quick help</Text>
              <Pressable
                onPress={() => setShowHelpModal(false)}
                style={({ pressed }) => [styles.helpModalCloseButton, pressed && { opacity: 0.75 }]}
              >
                <Ionicons name="close-outline" size={18} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.helpModalSubtitle, { color: theme.colors.textSecondary }]}>Top shortcuts for the desktop workspace</Text>

            <View style={styles.helpShortcutList}>
              {QUICK_HELP_ITEMS.map((entry) => (
                <View key={entry.label} style={[styles.helpShortcutRow, { borderBottomColor: theme.colors.divider }]}> 
                  <Text style={[styles.helpShortcutLabel, { color: theme.colors.text }]}>{entry.label}</Text>
                  <Text style={[styles.helpShortcutCombo, { color: theme.colors.primary }]}>{entry.combo}</Text>
                </View>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <View style={styles.body}> 
        <View
          style={[
            styles.contentCard,
            contentMaxWidth
              ? {
                  width: '100%',
                  maxWidth: contentMaxWidth,
                }
              : null,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.divider,
            },
          ]}
        >
          <View style={styles.contentHeader}> 
            <View style={styles.titleWrap}> 
              <Text style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
              {subtitle ? <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>{subtitle}</Text> : null}
            </View>
            {actions ? <View style={styles.headerActions}>{actions}</View> : null}
          </View>

          {controls ? <View style={styles.controls}>{controls}</View> : null}

          <View style={styles.contentArea}>{children}</View>
        </View>

        {showRightRail ? (
          <View style={styles.rightRailLayout}>
            {isCalendarPanelOpen ? <WebRightRailCalendar /> : null}
            {isTasksPanelOpen ? <WebRightRailTasks /> : null}

            <View
              style={[
                styles.rightRail,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.divider,
                },
              ]}
            >
              <Pressable
                onPress={() => toggleRightRailPanel('calendar')}
                style={({ hovered, pressed }: any) => [
                  styles.rightRailButton,
                  isCalendarPanelOpen && { backgroundColor: theme.colors.successLight },
                  hovered && !isCalendarPanelOpen && { backgroundColor: theme.colors.cardHover },
                  pressed && { opacity: 0.82 },
                ]}
              >
                <Ionicons
                  name={isCalendarPanelOpen ? 'calendar' : 'calendar-outline'}
                  size={18}
                  color={isCalendarPanelOpen ? theme.colors.primary : theme.colors.textSecondary}
                />
              </Pressable>
              <Pressable
                onPress={() => toggleRightRailPanel('tasks')}
                style={({ hovered, pressed }: any) => [
                  styles.rightRailButton,
                  isTasksPanelOpen && { backgroundColor: theme.colors.successLight },
                  hovered && !isTasksPanelOpen && { backgroundColor: theme.colors.cardHover },
                  pressed && { opacity: 0.82 },
                ]}
              >
                <Ionicons
                  name={isTasksPanelOpen ? 'checkmark-done-circle' : 'checkmark-done-circle-outline'}
                  size={18}
                  color={isTasksPanelOpen ? theme.colors.primary : theme.colors.textSecondary}
                />
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topbar: {
    borderBottomWidth: 0,
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.lg,
  },
  searchArea: {
    flex: 1,
    maxWidth: 840,
  },
  searchWrap: {
    height: 52,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  topbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  notificationButton: {
    position: 'relative',
    overflow: 'visible',
  },
  notificationBadge: {
    position: 'absolute',
    top: -3,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
  },
  helpModalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  helpModalCard: {
    width: '100%',
    maxWidth: 520,
    borderRadius: 20,
    padding: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  helpModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  helpModalTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  helpModalCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  helpModalSubtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
  },
  helpShortcutList: {
    marginTop: spacing.md,
  },
  helpShortcutRow: {
    minHeight: 42,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  helpShortcutLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  helpShortcutCombo: {
    fontSize: 13,
    fontWeight: '700',
  },
  avatar: {
    marginLeft: spacing.xs,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPressable: {
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  avatarText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  body: {
    flex: 1,
    padding: spacing.xl,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.md,
  },
  contentCard: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    overflow: 'visible',
    ...shadow.none,
  },
  contentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    fontSize: 42,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 14,
  },
  headerActions: {
    marginLeft: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  controls: {
    marginTop: spacing.lg,
    position: 'relative',
    zIndex: 30,
  },
  contentArea: {
    flex: 1,
    minHeight: 0,
    marginTop: spacing.md,
    zIndex: 1,
  },
  rightRailLayout: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.md,
  },
  rightRail: {
    width: 52,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  rightRailButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
});

export default WebWorkspaceShell;
