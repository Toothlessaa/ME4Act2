import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme, spacing, borderRadius, shadow, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../theme';
import { useAuth } from '../context/AuthContext';
import { canUploadArchive, canCreateArchiveFolder, normalizeOrgRole } from '../services/rbac';
import {
  emitDesktopNewAction,
  emitDesktopSidebarTarget,
  type DesktopNewAction,
  type DesktopSidebarTarget,
} from '../services/DesktopWebEvents';
import {
  formatFileSize,
  getCurrentUserStorageUsage,
  type UserStorageUsage,
} from '../api/filesApi';
import { useKeyboardShortcuts, type ShortcutMap } from '../hooks/useKeyboardShortcuts';

type SidebarItem = {
  key: DesktopSidebarTarget;
  label: string;
  route: string;
  icon: keyof typeof Ionicons.glyphMap;
  driveView?: 'home' | 'drive' | 'starred';
  qrDefaultTab?: 'scan' | 'create';
};

const AUX_ITEMS: SidebarItem[] = [
  { key: 'home', label: 'Home', route: 'Drive', icon: 'home-outline', driveView: 'home' },
  { key: 'activity', label: 'Activity', route: 'Recent', icon: 'pulse-outline' },
];

const DRIVE_ITEMS: SidebarItem[] = [
  { key: 'my_drive', label: 'My Drive', route: 'Drive', icon: 'folder-outline', driveView: 'drive' },
  { key: 'recent', label: 'Recent', route: 'Recent', icon: 'time-outline' },
];

const LIBRARY_ITEMS: SidebarItem[] = [
  { key: 'starred', label: 'Starred', route: 'Drive', icon: 'star-outline', driveView: 'starred' },
  { key: 'checklists', label: 'Checklists', route: 'Checklists', icon: 'clipboard-outline' },
  { key: 'spam', label: 'Notifications', route: 'Notifications', icon: 'notifications-outline' },
  { key: 'trash', label: 'Bin', route: 'Trash', icon: 'trash-outline' },
  { key: 'storage', label: 'Storage', route: 'Storage', icon: 'cloud-outline' },
];

const DEFAULT_SIDEBAR_KEY_BY_ROUTE: Record<string, DesktopSidebarTarget> = {
  Drive: 'my_drive',
  Checklists: 'checklists',
  BacChecklists: 'bac_checklists',
  Recent: 'recent',
  Trash: 'trash',
  Notifications: 'spam',
  Storage: 'storage',
  DeptOverview: 'home',
  DeptChecklists: 'dept_checklists',
  DeptQrInvites: 'workspaces',
  DeptUsers: 'shared_with_me',
};

const isDriveView = (value: unknown): value is 'home' | 'drive' | 'starred' => {
  return value === 'home' || value === 'drive' || value === 'starred';
};

const getDriveViewFromTabRoute = (route: any): 'home' | 'drive' | 'starred' | null => {
  const fromInitialParams = route?.params?.params?.view;
  if (isDriveView(fromInitialParams)) {
    return fromInitialParams;
  }

  const nestedState = route?.state;
  const nestedIndex =
    nestedState && typeof nestedState.index === 'number' ? nestedState.index : 0;
  const activeNestedRoute = nestedState?.routes?.[nestedIndex];
  const fromNestedRoute = activeNestedRoute?.params?.view;

  if (isDriveView(fromNestedRoute)) {
    return fromNestedRoute;
  }

  return null;
};

const getSidebarKeyForDriveView = (
  driveView: 'home' | 'drive' | 'starred' | null,
  previousKey: DesktopSidebarTarget
): DesktopSidebarTarget => {
  if (driveView === 'home') {
    return 'home';
  }

  if (driveView === 'starred') {
    return 'starred';
  }

  if (driveView === 'drive') {
    return 'my_drive';
  }

  if (previousKey === 'home' || previousKey === 'my_drive' || previousKey === 'starred') {
    return previousKey;
  }

  return 'my_drive';
};

const PRIMARY_NEW_MENU_ITEMS: Array<{
  id: DesktopNewAction;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  shortcut: string;
}> = [
  { id: 'new_folder', label: 'New folder', icon: 'folder-open-outline', shortcut: 'Alt+C then F' },
  { id: 'file_upload', label: 'File upload', icon: 'document-outline', shortcut: 'Alt+C then U' },
  { id: 'folder_upload', label: 'Folder upload', icon: 'folder-outline', shortcut: 'Alt+C then I' },
];

const APP_NEW_MENU_ITEMS: Array<{
  id: DesktopNewAction;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
}> = [];

const SHORTCUT_GROUPS: Array<{
  title: string;
  shortcuts: Array<{ combo: string; label: string }>;
}> = [
  {
    title: 'Global',
    shortcuts: [
      { combo: 'Ctrl+U', label: 'Open Upload modal' },
      { combo: 'Ctrl+N', label: 'Toggle + New menu' },
      { combo: 'Ctrl+F / /', label: 'Focus search' },
      { combo: 'Ctrl+Shift+G', label: 'Toggle grid/list view' },
      { combo: 'Esc', label: 'Close open overlays' },
      { combo: 'Ctrl+/ or ?', label: 'Shortcut cheat sheet' },
    ],
  },
  {
    title: 'File List',
    shortcuts: [
      { combo: 'Arrows', label: 'Move focused file' },
      { combo: 'Shift+Arrows', label: 'Range select' },
      { combo: 'Shift+Click', label: 'Range select by mouse' },
      { combo: 'Enter / Space', label: 'Open selected file' },
      { combo: 'Ctrl+A', label: 'Select all files' },
      { combo: 'Ctrl+C / Ctrl+X / Ctrl+V', label: 'Copy, cut, paste' },
      { combo: 'Delete / Backspace', label: 'Move selected to Bin' },
      { combo: 'F2', label: 'Rename selected item' },
      { combo: 'Ctrl+Enter', label: 'Open details panel' },
    ],
  },
  {
    title: 'Upload Modal',
    shortcuts: [
      { combo: 'Typing', label: 'Filter file-name suggestions' },
      { combo: 'Arrow Up / Arrow Down', label: 'Move suggestion highlight' },
      { combo: 'Enter', label: 'Apply highlighted suggestion' },
      { combo: 'Tab', label: 'Cycle modal controls' },
      { combo: 'Space', label: 'Toggle stamp switch' },
      { combo: 'Esc', label: 'Close modal' },
    ],
  },
  {
    title: 'Sidebar',
    shortcuts: [
      { combo: 'Alt+H', label: 'Go to Home' },
      { combo: 'Alt+D', label: 'Go to My Drive' },
      { combo: 'Alt+R', label: 'Go to Recent' },
      { combo: 'Alt+S', label: 'Go to Starred' },
    ],
  },
];

const WEB_NO_SELECT =
  Platform.select({
    web: {
      userSelect: 'none' as any,
      WebkitUserSelect: 'none' as any,
    } as any,
    default: {},
  }) || {};

export const DESKTOP_SIDEBAR_WIDTH = 272;

export const DesktopSidebarTabBar: React.FC<BottomTabBarProps> = ({ state, navigation }) => {
  const { theme } = useTheme();
  const { user, activeOrgView, setActiveOrgView, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const isDeptHead = activeOrgView === 'dept_head';
  const isBacSecretariat = normalizeOrgRole(user?.orgRole) === 'bac_secretariat';
  const canSwitchOrgView = user?.orgRole === 'dept_head';
  const canOpenNewMenu = canUploadArchive(user);
  const canCreateFolders = canCreateArchiveFolder(user);

  const [showNewMenu, setShowNewMenu] = useState(false);
  const [showOrgViewMenu, setShowOrgViewMenu] = useState(false);
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  const [newButtonTop, setNewButtonTop] = useState(110);
  const [activeSidebarKey, setActiveSidebarKey] = useState<DesktopSidebarTarget>('my_drive');
  const [storageUsage, setStorageUsage] = useState<UserStorageUsage | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const signOutHoverProgress = useRef(new Animated.Value(0)).current;
  const hasAutoRedirectedDeptHeadRef = useRef(false);

  const lastToggleAtRef = useRef(0);
  const lastActionAtRef = useRef(0);

  const deptHeadItems = useMemo<SidebarItem[]>(() => {
    if (!isDeptHead) {
      return [];
    }

    return [
      {
        key: 'home',
        label: 'Overview',
        route: 'DeptOverview',
        icon: 'grid-outline',
      },
      {
        key: 'dept_checklists',
        label: 'Checklists',
        route: 'DeptChecklists',
        icon: 'clipboard-outline',
      },
      {
        key: 'workspaces',
        label: 'QR Invites',
        route: 'DeptQrInvites',
        icon: 'qr-code-outline',
      },
      {
        key: 'shared_with_me',
        label: 'Users',
        route: 'DeptUsers',
        icon: 'people-outline',
      },
    ];
  }, [isDeptHead]);

  const visibleLibraryItems = useMemo(() => {
    const items: SidebarItem[] = [...LIBRARY_ITEMS];
    if (isBacSecretariat) {
      items.splice(2, 0, {
        key: 'bac_checklists',
        label: 'BAC Review',
        route: 'BacChecklists',
        icon: 'shield-checkmark-outline',
      });
    }

    return items.filter((item) => {
      if (item.key === 'checklists') {
        return !isDeptHead;
      }

      return true;
    });
  }, [isBacSecretariat, isDeptHead]);

  const deptHeadLibraryItems = useMemo(
    () => visibleLibraryItems.filter((item) => item.key !== 'bac_checklists'),
    [visibleLibraryItems]
  );

  const allSidebarItems = useMemo(
    () =>
      isDeptHead
        ? [...deptHeadItems, ...AUX_ITEMS, ...DRIVE_ITEMS, ...deptHeadLibraryItems]
        : [...AUX_ITEMS, ...DRIVE_ITEMS, ...visibleLibraryItems],
    [deptHeadItems, deptHeadLibraryItems, isDeptHead, visibleLibraryItems]
  );

  const loadStorageUsage = useCallback(async () => {
    try {
      const usage = await getCurrentUserStorageUsage();
      setStorageUsage(usage);
    } catch {
      // ignore sidebar storage load errors silently
    }
  }, []);

  useEffect(() => {
    setShowOrgViewMenu(false);
  }, [activeOrgView]);

  useEffect(() => {
    setShowNewMenu(false);
    const activeRoute = state.routes[state.index];
    const routeName = activeRoute?.name;
    if (!routeName) {
      return;
    }

    setActiveSidebarKey((previous) => {
      if (routeName === 'Drive') {
        const driveView = getDriveViewFromTabRoute(activeRoute);
        return getSidebarKeyForDriveView(driveView, previous);
      }

      const previousRoute = allSidebarItems.find((entry) => entry.key === previous)?.route;
      if (previousRoute === routeName) {
        return previous;
      }

      return DEFAULT_SIDEBAR_KEY_BY_ROUTE[routeName] || previous;
    });
  }, [allSidebarItems, state.index, state.routes]);

  useEffect(() => {
    loadStorageUsage();
  }, [loadStorageUsage, state.index]);

  const navigateDesktopRoute = (
    route: string,
    driveView?: 'home' | 'drive' | 'starred'
  ) => {
    const nav = navigation as any;

    if (route === 'Drive') {
      nav.navigate('Drive', {
        screen: 'DriveHome',
        params: {
          view: driveView || 'drive',
        },
      });
      return;
    }

    nav.navigate(route);
  };

  const handleSignOut = useCallback(async () => {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  }, [isSigningOut, signOut]);

  const handleSignOutHoverIn = useCallback(() => {
    if (Platform.OS !== 'web' || isSigningOut) {
      return;
    }

    Animated.timing(signOutHoverProgress, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isSigningOut, signOutHoverProgress]);

  const handleSignOutHoverOut = useCallback(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    Animated.timing(signOutHoverProgress, {
      toValue: 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [signOutHoverProgress]);

  const signOutDoorTranslate = signOutHoverProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -3],
  });

  const signOutIconTranslate = signOutHoverProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 2.5],
  });

  const signOutIconRotate = signOutHoverProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '8deg'],
  });

  const handleSidebarNavigation = (item: SidebarItem) => {
    setShowNewMenu(false);
    setShowOrgViewMenu(false);
    setShowShortcutHelp(false);

    setActiveSidebarKey(item.key);
    navigateDesktopRoute(item.route, item.driveView);

    if (item.key === 'spam') {
      emitDesktopSidebarTarget(item.key);
    }
  };

  const navigateBySidebarShortcut = useCallback(
    (target: DesktopSidebarTarget) => {
      if (isDeptHead) {
        if (target === 'home') {
          handleSidebarNavigation(deptHeadItems[0]);
          return;
        }

        if (target === 'my_drive') {
          handleSidebarNavigation(deptHeadItems[1] || deptHeadItems[0]);
          return;
        }

        if (target === 'recent') {
          handleSidebarNavigation(deptHeadItems[1] || deptHeadItems[0]);
          return;
        }

        if (target === 'starred') {
          handleSidebarNavigation(deptHeadItems[1] || deptHeadItems[0]);
        }
        return;
      }

      const match = allSidebarItems.find((entry) => entry.key === target);
      if (!match) {
        return;
      }

      handleSidebarNavigation(match);
    },
    [allSidebarItems, deptHeadItems, handleSidebarNavigation, isDeptHead]
  );

  const handleNewButtonLayout = (event: LayoutChangeEvent) => {
    setNewButtonTop(event.nativeEvent.layout.y);
  };

  const handleToggleNewMenu = () => {
    const now = Date.now();
    if (now - lastToggleAtRef.current < 120) {
      return;
    }

    lastToggleAtRef.current = now;
    setShowShortcutHelp(false);
    setShowNewMenu((previous) => !previous);
  };

  const handleNewAction = (action: DesktopNewAction) => {
    const now = Date.now();
    if (now - lastActionAtRef.current < 220) {
      return;
    }

    lastActionAtRef.current = now;
    setShowNewMenu(false);
    setShowShortcutHelp(false);

    const currentTab = state.routes[state.index] as {
      name?: string;
      state?: {
        index?: number;
        routes?: Array<{ name?: string; state?: unknown }>;
      };
    };

    const currentTabRoute = currentTab?.name;

    let activeNestedRouteName: string | undefined;
    let nestedState = currentTab?.state as
      | {
          index?: number;
          routes?: Array<{ name?: string; state?: unknown }>;
        }
      | undefined;

    while (nestedState && Array.isArray(nestedState.routes) && nestedState.routes.length > 0) {
      const nestedIndex =
        typeof nestedState.index === 'number' && nestedState.index >= 0
          ? nestedState.index
          : nestedState.routes.length - 1;
      const nestedRoute = nestedState.routes[nestedIndex] as
        | {
            name?: string;
            state?: unknown;
          }
        | undefined;

      if (!nestedRoute) {
        break;
      }

      activeNestedRouteName = nestedRoute.name;
      nestedState = nestedRoute.state as
        | {
            index?: number;
            routes?: Array<{ name?: string; state?: unknown }>;
          }
        | undefined;
    }

    if (currentTabRoute !== 'Drive') {
      setActiveSidebarKey('my_drive');
      navigateDesktopRoute('Drive', 'drive');
    }

    emitDesktopNewAction(action);
  };

  const handleOrgViewSelection = (nextView: 'employee' | 'dept_head') => {
    setShowOrgViewMenu(false);
    if (activeOrgView === nextView) {
      return;
    }

    void setActiveOrgView(nextView);

    // Navigate after state updates and navigator remounts
    setTimeout(() => {
      if (nextView === 'employee') {
        setActiveSidebarKey('my_drive');
        navigateDesktopRoute('Drive', 'drive');
      } else if (nextView === 'dept_head') {
        setActiveSidebarKey('home');
        navigateDesktopRoute('DeptOverview');
      }
    }, 0);
  };

  const shortcutMap = useMemo<ShortcutMap>(
    () => ({
      'ctrl+n': () => {
        if (!canOpenNewMenu) {
          return;
        }

        handleToggleNewMenu();
      },
      'ctrl+u': () => {
        if (!canOpenNewMenu) {
          return;
        }

        handleNewAction('file_upload');
      },
      'alt+h': () => {
        navigateBySidebarShortcut('home');
      },
      'alt+d': () => {
        navigateBySidebarShortcut('my_drive');
      },
      'alt+r': () => {
        navigateBySidebarShortcut('recent');
      },
      'alt+s': () => {
        navigateBySidebarShortcut('starred');
      },
      '?': () => {
        setShowShortcutHelp(true);
      },
      'shift+?': () => {
        setShowShortcutHelp(true);
      },
      'ctrl+/': () => {
        setShowShortcutHelp(true);
      },
      'ctrl+shift+/': () => {
        setShowShortcutHelp(true);
      },
      escape: () => {
        setShowNewMenu(false);
        setShowOrgViewMenu(false);
        setShowShortcutHelp(false);
      },
    }),
    [canOpenNewMenu, handleNewAction, handleToggleNewMenu, navigateBySidebarShortcut]
  );

  useKeyboardShortcuts(shortcutMap, {
    enabled: Platform.OS === 'web',
    disableInEditable: true,
  });

  const renderSidebarItem = (item: SidebarItem) => {
    const isActive = activeSidebarKey === item.key;

    return (
      <Pressable
        key={item.key}
        onPress={() => handleSidebarNavigation(item)}
        style={({ hovered, pressed }: any) => [
          styles.navItem,
          {
            backgroundColor: isActive ? (theme.dark ? theme.colors.primary + '2A' : '#C2E7FF') : 'transparent',
          },
          hovered && !isActive && { backgroundColor: theme.colors.cardHover },
          pressed && { opacity: 0.82 },
        ]}
      >
        <Ionicons
          name={item.icon}
          size={18}
          color={isActive ? theme.colors.primary : theme.colors.textSecondary}
        />
        <Text
          style={[
            styles.navLabel,
            { color: isActive ? theme.colors.primary : theme.colors.textSecondary },
          ]}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  };

  const usedBytes = storageUsage?.usedBytes ?? 0;
  const limitBytes = storageUsage?.limitBytes ?? 0;
  const usagePercentage = Math.min(Math.max(storageUsage?.usagePercentage ?? 0, 0), 100);

  return (
    <>
      <View
        style={[
          styles.sidebar,
          {
            backgroundColor: theme.dark ? theme.colors.surface : '#F1F3F4',
            borderRightColor: theme.colors.divider,
            paddingTop: insets.top + spacing.lg,
            paddingBottom: Math.max(insets.bottom, spacing.lg),
          },
        ]}
      >
      <View style={styles.brandRow}>
        <View style={[styles.brandBadge, { backgroundColor: theme.colors.primary }]}> 
          <Ionicons name="cloud-outline" size={18} color={theme.colors.textInverse} />
        </View>
        <View style={styles.brandTextWrap}>
          <Text style={[styles.brandTitle, { color: theme.colors.text }]}>Drive</Text>
          <Text style={[styles.brandSubtitle, { color: theme.colors.textSecondary }]}>by FileFlow</Text>
        </View>
      </View>

      {canSwitchOrgView ? (
        <View style={styles.orgSwitcherSection}>
          <Pressable
            onPress={() => setShowOrgViewMenu((previous) => !previous)}
            style={({ pressed, hovered }: any) => [
              styles.orgSwitcherTrigger,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.divider,
              },
              hovered && { backgroundColor: theme.colors.cardHover },
              pressed && { opacity: 0.84 },
            ]}
          >
            <Ionicons name="swap-horizontal-outline" size={15} color={theme.colors.primary} />
            <Text style={[styles.orgSwitcherTriggerText, { color: theme.colors.text }]}>
              View: {activeOrgView === 'dept_head' ? 'Dept Head' : 'Employee'}
            </Text>
            <Ionicons
              name={showOrgViewMenu ? 'chevron-up-outline' : 'chevron-down-outline'}
              size={14}
              color={theme.colors.textSecondary}
            />
          </Pressable>

          {showOrgViewMenu ? (
            <View
              style={[
                styles.orgSwitcherMenu,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.divider,
                },
              ]}
            >
              {[
                { key: 'employee' as const, label: 'Switch to Employee' },
                { key: 'dept_head' as const, label: 'Switch to Dept Head' },
              ].map((option) => {
                const selected = activeOrgView === option.key;

                return (
                  <Pressable
                    key={option.key}
                    onPress={() => handleOrgViewSelection(option.key)}
                    style={({ pressed, hovered }: any) => [
                      styles.orgSwitcherOption,
                      selected && {
                        backgroundColor: theme.dark
                          ? theme.colors.primary + '2A'
                          : theme.colors.primaryLight,
                      },
                      hovered && !selected && { backgroundColor: theme.colors.cardHover },
                      pressed && { opacity: 0.84 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.orgSwitcherOptionText,
                        { color: selected ? theme.colors.primary : theme.colors.text },
                      ]}
                    >
                      {option.label}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={15} color={theme.colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {canOpenNewMenu ? (
        <>
          <Pressable
            onLayout={handleNewButtonLayout}
            onPressIn={handleToggleNewMenu}
            style={({ pressed, hovered }: any) => [
              styles.quickAction,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.divider,
              },
              hovered && { backgroundColor: theme.colors.cardHover },
              hovered && { opacity: 0.94 },
              pressed && { opacity: 0.82 },
            ]}
          >
            <Ionicons name="add" size={20} color={theme.colors.text} />
            <Text style={[styles.quickActionText, { color: theme.colors.text }]}>New</Text>
          </Pressable>

          {showNewMenu ? (
            <>
              <Pressable
                style={[styles.newMenuBackdrop, { top: newButtonTop + 66 }]}
                onPressIn={() => setShowNewMenu(false)}
              />

              <View
                style={[
                  styles.newMenu,
                  {
                    top: newButtonTop + 66,
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.divider,
                  },
                ]}
              >
                {PRIMARY_NEW_MENU_ITEMS
                  .filter((entry) => entry.id !== 'new_folder' || canCreateFolders)
                  .map((entry) => (
                  <Pressable
                    key={entry.id}
                    onPress={() => handleNewAction(entry.id)}
                    style={({ hovered, pressed }: any) => [
                      styles.newMenuItem,
                      hovered && { backgroundColor: theme.colors.cardHover },
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    <View style={styles.newMenuItemLeft}> 
                      <Ionicons name={entry.icon} size={18} color={theme.colors.textSecondary} />
                      <Text style={[styles.newMenuItemLabel, { color: theme.colors.text }]}>{entry.label}</Text>
                    </View>
                    <Text style={[styles.newMenuItemShortcut, { color: theme.colors.textTertiary }]}>{entry.shortcut}</Text>
                  </Pressable>
                ))}

                {APP_NEW_MENU_ITEMS.length > 0 ? (
                  <>
                    <View style={[styles.newMenuDivider, { borderBottomColor: theme.colors.divider }]} />

                    {APP_NEW_MENU_ITEMS.map((entry) => (
                      <Pressable
                        key={entry.id}
                        onPress={() => handleNewAction(entry.id)}
                        style={({ hovered, pressed }: any) => [
                          styles.newMenuItem,
                          hovered && { backgroundColor: theme.colors.cardHover },
                          pressed && { opacity: 0.82 },
                        ]}
                      >
                        <View style={styles.newMenuItemLeft}> 
                          <Ionicons name={entry.icon} size={18} color={entry.iconColor} />
                          <Text style={[styles.newMenuItemLabel, { color: theme.colors.text }]}>{entry.label}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={15} color={theme.colors.textTertiary} />
                      </Pressable>
                    ))}
                  </>
                ) : null}
              </View>
            </>
          ) : null}
        </>
      ) : null}

      <View style={styles.navSection}>
        {isDeptHead ? (
          deptHeadItems.map(renderSidebarItem)
        ) : (
          <>
            {AUX_ITEMS.map(renderSidebarItem)}

            <View style={[styles.sectionDivider, { borderBottomColor: theme.colors.divider }]} />

            {DRIVE_ITEMS.map(renderSidebarItem)}

            <View style={[styles.sectionDivider, { borderBottomColor: theme.colors.divider }]} />

            {visibleLibraryItems.map(renderSidebarItem)}
          </>
        )}
      </View>

      {!isDeptHead ? (
        <View style={[styles.storageCard, { borderColor: theme.colors.divider }]}> 
          <View style={styles.storageRow}> 
            <Ionicons name="cloud-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={[styles.storageTitle, { color: theme.colors.text }]}>Storage</Text>
          </View>
          <View style={[styles.storageTrack, { backgroundColor: theme.colors.surfaceElevated }]}> 
            <View
              style={[
                styles.storageFill,
                {
                  width: `${usagePercentage}%`,
                  backgroundColor: theme.colors.primary,
                },
              ]}
            />
          </View>
          <Text style={[styles.storageMeta, { color: theme.colors.textSecondary }]}> 
            {formatFileSize(usedBytes)} of {formatFileSize(limitBytes)} used
          </Text>
        </View>
      ) : null}

        <View style={[styles.footer, { borderTopColor: theme.colors.divider }]}> 
          <Text style={[styles.userName, { color: theme.colors.text }]} numberOfLines={1}>
            {user?.name || 'FileFlow User'}
          </Text>
          <Text style={[styles.userEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>
            {user?.email || 'user@fileflow.app'}
          </Text>
          <Pressable
            onPress={() => void handleSignOut()}
            onHoverIn={handleSignOutHoverIn}
            onHoverOut={handleSignOutHoverOut}
            disabled={isSigningOut}
            style={({ hovered, pressed }: any) => [
              styles.signOutButton,
              {
                borderColor: theme.colors.danger,
                backgroundColor: theme.colors.dangerLight,
                shadowColor: theme.colors.danger,
              },
              hovered && !isSigningOut && { opacity: 0.96, transform: [{ scale: 1.01 }] },
              pressed && !isSigningOut && { opacity: 0.88, transform: [{ scale: 0.99 }] },
              isSigningOut && { opacity: 0.6 },
            ]}
          >
            <Animated.View
              style={[
                styles.signOutDoor,
                {
                  backgroundColor: theme.colors.danger,
                  transform: [{ translateX: signOutDoorTranslate }],
                },
              ]}
            />
            <Animated.View
              style={{
                transform: [{ translateX: signOutIconTranslate }, { rotate: signOutIconRotate }],
              }}
            >
              <Ionicons name="log-out-outline" size={16} color={theme.colors.danger} />
            </Animated.View>
            <Text style={[styles.signOutText, { color: theme.colors.danger }]}> 
              {isSigningOut ? 'Signing out...' : 'Sign out'}
            </Text>
          </Pressable>
        </View>
      </View>

      <Modal
        transparent
        visible={showShortcutHelp}
        animationType="fade"
        onRequestClose={() => setShowShortcutHelp(false)}
      >
        <Pressable style={styles.shortcutModalBackdrop} onPress={() => setShowShortcutHelp(false)}>
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={[
              styles.shortcutModalCard,
              {
                backgroundColor: '#0D1210',
              },
            ]}
          >
            <View style={styles.shortcutModalHeader}>
              <Text style={styles.shortcutModalTitle}>Keyboard Shortcuts</Text>
              <Pressable
                onPress={() => setShowShortcutHelp(false)}
                style={({ hovered, pressed }: any) => [
                  styles.shortcutModalClose,
                  hovered && { opacity: 0.92 },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons name="close-outline" size={18} color="#D4E7DB" />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.shortcutColumns}>
                {SHORTCUT_GROUPS.map((group) => (
                  <View key={group.title} style={styles.shortcutGroup}>
                    <Text style={styles.shortcutGroupTitle}>{group.title}</Text>
                    {group.shortcuts.map((entry) => (
                      <View key={`${group.title}-${entry.combo}`} style={styles.shortcutRow}>
                        <Text style={styles.shortcutCombo}>{entry.combo}</Text>
                        <Text style={styles.shortcutLabel}>{entry.label}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  sidebar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: DESKTOP_SIDEBAR_WIDTH,
    borderRightWidth: 1,
    paddingHorizontal: spacing.lg,
    zIndex: 20,
    ...WEB_NO_SELECT,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  brandBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.sm,
  },
  brandTextWrap: {
    flex: 1,
  },
  brandTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  brandSubtitle: {
    marginTop: 1,
    fontSize: 12,
  },
  orgSwitcherSection: {
    marginTop: spacing.sm,
  },
  orgSwitcherTrigger: {
    minHeight: 38,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  orgSwitcherTriggerText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  orgSwitcherMenu: {
    marginTop: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    ...shadow.md,
  },
  orgSwitcherOption: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  orgSwitcherOptionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  quickAction: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    height: 56,
    borderWidth: 1,
    gap: spacing.xs,
    ...shadow.md,
    zIndex: 45,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  quickActionText: {
    fontSize: 15,
    fontWeight: '600',
  },
  newMenuBackdrop: {
    position: 'absolute',
    left: 0,
    right: -2600,
    bottom: -600,
    zIndex: 35,
  },
  newMenu: {
    position: 'absolute',
    left: 0,
    width: 332,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
    zIndex: 40,
    ...MODAL_SURFACE_SHADOW,
  },
  newMenuItem: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  newMenuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },
  newMenuItemLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  newMenuItemShortcut: {
    fontSize: 10,
    fontWeight: '500',
  },
  newMenuDivider: {
    borderBottomWidth: 1,
  },
  navSection: {
    marginTop: spacing.lg,
    gap: spacing.xs,
  },
  sectionDivider: {
    borderBottomWidth: 1,
    marginVertical: spacing.sm,
  },
  navItem: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  navLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  storageCard: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  storageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  storageTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  storageTrack: {
    marginTop: spacing.sm,
    height: 6,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
  },
  storageFill: {
    height: '100%',
    borderRadius: borderRadius.round,
  },
  storageMeta: {
    marginTop: spacing.xs,
    fontSize: 11,
  },
  shortcutModalBackdrop: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  shortcutModalCard: {
    width: '100%',
    maxWidth: 840,
    maxHeight: '82%',
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  shortcutModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  shortcutModalTitle: {
    color: '#E8F8EE',
    fontSize: 22,
    fontWeight: '700',
  },
  shortcutModalClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  shortcutColumns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  shortcutGroup: {
    flexGrow: 1,
    flexBasis: 360,
    minWidth: 300,
    borderWidth: 1,
    borderColor: '#1E3328',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    backgroundColor: '#111C17',
  },
  shortcutGroupTitle: {
    color: '#9FD4B2',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  shortcutRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  shortcutCombo: {
    color: '#D8F4E2',
    fontSize: 12,
    fontWeight: '700',
    minWidth: 130,
  },
  shortcutLabel: {
    color: '#C7D9CF',
    fontSize: 12,
    flex: 1,
  },
  footer: {
    marginTop: 'auto',
    borderTopWidth: 1,
    paddingTop: spacing.md,
  },
  userName: {
    fontSize: 13,
    fontWeight: '600',
  },
  userEmail: {
    marginTop: 2,
    fontSize: 12,
  },
  signOutButton: {
    marginTop: spacing.sm,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  signOutText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  signOutDoor: {
    width: 2,
    height: 14,
    borderRadius: borderRadius.round,
  },
});

export default DesktopSidebarTabBar;
