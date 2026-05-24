/**
 * Navigation Configuration for FileFlow
 * Includes Splash Screen, Auth Flow, and Main App
 */

import React, { useEffect, useState } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borderRadius, shadow, spacing, useTheme } from '../theme';
import { useAuth } from '../context/AuthContext';

// Screens
import SplashScreen from '../screens/SplashScreen';
import LoginScreen from '../screens/LoginScreen';
import SignUpScreen from '../screens/SignUpScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import BacChecklistsScreen from '../screens/BacChecklistsScreen';
import DriveScreen from '../screens/DriveScreen';
import MyChecklistsScreen from '../screens/MyChecklistsScreen';
import ItemDetailsScreen from '../screens/ItemDetailsScreen';
import ProfileScreen from '../screens/ProfileScreen';
import FilePreviewScreen from '../screens/FilePreviewScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import StorageCleanupScreen from '../screens/StorageCleanupScreen';
import RecentScreen from '../screens/RecentScreen';
import TrashScreen from '../screens/TrashScreen';
import SettingsScreen from '../screens/SettingsScreen';
import AdminScreen from '../screens/AdminScreen';
import AdminUserDetailsScreen from '../screens/AdminUserDetailsScreen';
import DeptHeadChecklistsScreen from '../screens/deptHead/DeptHeadChecklistsScreen';
import DeptHeadOverviewScreen from '../screens/deptHead/DeptHeadOverviewScreen';
import DeptHeadQrInvitesScreen from '../screens/deptHead/DeptHeadQrInvitesScreen';
import DeptHeadUsersScreen from '../screens/deptHead/DeptHeadUsersScreen';
import WebDriveScreen from '../screens/web/WebDriveScreen';
import WebRecentScreen from '../screens/web/WebRecentScreen';
import WebTrashScreen from '../screens/web/WebTrashScreen';
import WebNotificationsScreen from '../screens/web/WebNotificationsScreen';
import WebStorageScreen from '../screens/web/WebStorageScreen';

// Navigation
import CustomTabBar from './CustomTabBar';
import DesktopSidebarTabBar, { DESKTOP_SIDEBAR_WIDTH } from './DesktopSidebarTabBar';
import type { RootStackParamList, AuthStackParamList, DriveStackParamList, TabParamList } from '@/types/navigation';
import {
  getDesktopStartupDriveViewPreference,
  type DesktopStartupDriveView,
} from '../services/UserPreferences';
import { normalizeOrgRole } from '../services/rbac';

const DESKTOP_WEB_BREAKPOINT = 1024;

type WebLocationSnapshot = {
  search?: string;
  pathname?: string;
  hash?: string;
};

function parseAuthResetParamsFromWebUrl(): RootStackParamList['Auth'] | undefined {
  if (Platform.OS !== 'web') {
    return undefined;
  }

  const webWindow = globalThis as {
    location?: WebLocationSnapshot;
  };

  const search = webWindow.location?.search || '';
  const query = new URLSearchParams(search);
  const queryResetToken = (query.get('resetToken') || query.get('token_hash') || '').trim();
  const queryEmail = (query.get('email') || '').trim().toLowerCase();

  const hashValue = webWindow.location?.hash || '';
  const hashWithoutPrefix = hashValue.startsWith('#') ? hashValue.slice(1) : hashValue;
  const hashQueryText = hashWithoutPrefix.includes('?')
    ? hashWithoutPrefix.slice(hashWithoutPrefix.indexOf('?') + 1)
    : hashWithoutPrefix;
  const hashParams = new URLSearchParams(hashQueryText);
  const hashType = (hashParams.get('type') || '').trim().toLowerCase();
  const hashResetToken = (
    hashParams.get('token_hash') || hashParams.get('access_token') || hashParams.get('resetToken') || ''
  ).trim();
  const hashEmail = (hashParams.get('email') || '').trim().toLowerCase();

  const resetToken = queryResetToken || (hashType === 'recovery' ? hashResetToken : '');
  const email = queryEmail || hashEmail;

  if (!resetToken && hashType !== 'recovery') {
    return undefined;
  }

  return {
    screen: 'ForgotPassword',
    params: {
      resetToken,
      ...(email ? { email } : {}),
    },
  };
}

function clearWebQueryString(): void {
  if (Platform.OS !== 'web') {
    return;
  }

  const webWindow = globalThis as {
    location?: WebLocationSnapshot;
    history?: {
      replaceState?: (data: unknown, unused: string, url?: string) => void;
    };
  };

  const pathname = webWindow.location?.pathname;
  const hash = webWindow.location?.hash || '';
  if (!pathname || typeof webWindow.history?.replaceState !== 'function') {
    return;
  }

  webWindow.history.replaceState({}, '', `${pathname}${hash}`);
}

// Create navigators
const RootStack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const DriveStack = createNativeStackNavigator<DriveStackParamList>();
const WebDriveStack = createNativeStackNavigator<DriveStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

// Auth Navigator
const AuthNavigator: React.FC = () => {
  const { theme } = useTheme();
  
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
        animation: 'slide_from_right',
      }}
    >
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="SignUp" component={SignUpScreen} />
      <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
    </AuthStack.Navigator>
  );
};

// Drive Stack Navigator (for folder navigation)
const DriveNavigator: React.FC = () => {
  const { theme } = useTheme();

  return (
    <DriveStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
        animation: 'slide_from_right',
      }}
    >
      <DriveStack.Screen name="DriveHome">
        {() => <DriveScreen />}
      </DriveStack.Screen>
      <DriveStack.Screen name="Folder">
        {(props) => (
          <DriveScreen
            folderId={props.route.params.folderId}
            folderName={props.route.params.folderName}
          />
        )}
      </DriveStack.Screen>
      <DriveStack.Screen
        name="ItemDetails"
        component={ItemDetailsScreen}
      />
    </DriveStack.Navigator>
  );
};

const WebDriveNavigator: React.FC = () => {
  const { theme } = useTheme();

  return (
    <WebDriveStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
        animation: 'slide_from_right',
      }}
    >
      <WebDriveStack.Screen name="DriveHome">
        {(props) => <WebDriveScreen driveView={props.route.params?.view || 'drive'} />}
      </WebDriveStack.Screen>
      <WebDriveStack.Screen name="Folder">
        {(props) => (
          <WebDriveScreen
            folderId={props.route.params.folderId}
            folderName={props.route.params.folderName}
          />
        )}
      </WebDriveStack.Screen>
      <WebDriveStack.Screen
        name="ItemDetails"
        component={ItemDetailsScreen}
      />
    </WebDriveStack.Navigator>
  );
};

// Tab Navigator
const TabNavigator: React.FC = () => {
  const { user, activeOrgView } = useAuth();
  const isDeptHead = activeOrgView === 'dept_head';
  const isBacSecretariat = normalizeOrgRole(user?.orgRole) === 'bac_secretariat';

  return (
    <Tab.Navigator
      key={`mobile-tabs-${isDeptHead ? 'head' : 'standard'}-${isBacSecretariat ? 'bac' : 'non-bac'}`}
      initialRouteName={isDeptHead ? 'DeptOverview' : 'Drive'}
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      {isDeptHead ? (
        <>
          <Tab.Screen name="Drive" component={DriveNavigator} />
          <Tab.Screen name="Checklists" component={MyChecklistsScreen} />
          {isBacSecretariat ? <Tab.Screen name="BacChecklists" component={BacChecklistsScreen} /> : null}
          <Tab.Screen name="Recent" component={RecentScreen} />
          <Tab.Screen name="Trash" component={TrashScreen} />
          <Tab.Screen name="Notifications" component={NotificationsScreen} />
          <Tab.Screen name="DeptOverview" component={DeptHeadOverviewScreen} />
          <Tab.Screen name="DeptChecklists" component={DeptHeadChecklistsScreen} />
          <Tab.Screen name="DeptQrInvites" component={DeptHeadQrInvitesScreen} />
          <Tab.Screen name="DeptUsers" component={DeptHeadUsersScreen} />
        </>
      ) : (
        <>
          <Tab.Screen name="Drive" component={DriveNavigator} />
          <Tab.Screen name="Recent" component={RecentScreen} />
          <Tab.Screen name="Trash" component={TrashScreen} />
          <Tab.Screen name="Notifications" component={NotificationsScreen} />
        </>
      )}
    </Tab.Navigator>
  );
};

const DesktopTabNavigator: React.FC<{
  startupDriveView: DesktopStartupDriveView;
  isDeptHead: boolean;
}> = ({ startupDriveView, isDeptHead }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const isBacSecretariat = normalizeOrgRole(user?.orgRole) === 'bac_secretariat';

  return (
    <Tab.Navigator
      key={`desktop-tabs-${startupDriveView}-${isDeptHead ? 'head' : 'standard'}-${isBacSecretariat ? 'bac' : 'non-bac'}`}
      initialRouteName={isDeptHead ? 'DeptOverview' : 'Drive'}
      tabBar={(props) => <DesktopSidebarTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          marginLeft: DESKTOP_SIDEBAR_WIDTH,
          backgroundColor: theme.colors.background,
        },
      }}
    >
      {isDeptHead ? (
        <>
          <Tab.Screen
            name="Drive"
            component={WebDriveNavigator}
            initialParams={{
              screen: 'DriveHome',
              params: { view: startupDriveView },
            }}
          />
          <Tab.Screen name="Checklists" component={MyChecklistsScreen} />
          {isBacSecretariat ? <Tab.Screen name="BacChecklists" component={BacChecklistsScreen} /> : null}
          <Tab.Screen name="Recent" component={WebRecentScreen} />
          <Tab.Screen name="Trash" component={WebTrashScreen} />
          <Tab.Screen name="Notifications" component={WebNotificationsScreen} />
          <Tab.Screen name="Storage" component={WebStorageScreen} />
          <Tab.Screen name="DeptOverview" component={DeptHeadOverviewScreen} />
          <Tab.Screen name="DeptChecklists" component={DeptHeadChecklistsScreen} />
          <Tab.Screen name="DeptQrInvites" component={DeptHeadQrInvitesScreen} />
          <Tab.Screen name="DeptUsers" component={DeptHeadUsersScreen} />
        </>
      ) : (
        <>
          <Tab.Screen
            name="Drive"
            component={WebDriveNavigator}
            initialParams={{
              screen: 'DriveHome',
              params: { view: startupDriveView },
            }}
          />
          <Tab.Screen name="Checklists" component={MyChecklistsScreen} />
          {isBacSecretariat ? <Tab.Screen name="BacChecklists" component={BacChecklistsScreen} /> : null}
          <Tab.Screen name="Recent" component={WebRecentScreen} />
          <Tab.Screen name="Trash" component={WebTrashScreen} />
          <Tab.Screen name="Notifications" component={WebNotificationsScreen} />
          <Tab.Screen name="Storage" component={WebStorageScreen} />
        </>
      )}
    </Tab.Navigator>
  );
};

const AdaptiveMainNavigator: React.FC = () => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { user, activeOrgView, setActiveOrgView } = useAuth();
  const { width } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === 'web' && width >= DESKTOP_WEB_BREAKPOINT;
  const canSwitchOrgView = user?.orgRole === 'dept_head';
  const isBacSecretariat = normalizeOrgRole(user?.orgRole) === 'bac_secretariat';
  const [isOrgViewMenuOpen, setIsOrgViewMenuOpen] = useState(false);

  const [desktopStartupDriveView, setDesktopStartupDriveView] =
    useState<DesktopStartupDriveView>('drive');
  const [isDesktopStartupReady, setIsDesktopStartupReady] = useState(!isDesktopWeb);

  useEffect(() => {
    setIsOrgViewMenuOpen(false);
  }, [activeOrgView]);

  useEffect(() => {
    let isActive = true;

    if (!isDesktopWeb) {
      setDesktopStartupDriveView('drive');
      setIsDesktopStartupReady(true);

      return () => {
        isActive = false;
      };
    }

    if (!user?.email) {
      setDesktopStartupDriveView('drive');
      setIsDesktopStartupReady(true);

      return () => {
        isActive = false;
      };
    }

    setIsDesktopStartupReady(false);

    getDesktopStartupDriveViewPreference(user.email)
      .then((value) => {
        if (isActive) {
          setDesktopStartupDriveView(value);
        }
      })
      .catch(() => {
        if (isActive) {
          setDesktopStartupDriveView('drive');
        }
      })
      .finally(() => {
        if (isActive) {
          setIsDesktopStartupReady(true);
        }
      });

    return () => {
      isActive = false;
    };
  }, [isDesktopWeb, user?.email]);

  if (isDesktopWeb && !isDesktopStartupReady) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.background,
        }}
      >
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  const handleSelectOrgView = (nextView: 'employee' | 'dept_head') => {
    setIsOrgViewMenuOpen(false);
    if (activeOrgView === nextView) {
      return;
    }

    void setActiveOrgView(nextView);
  };

  const workspaceLabel = activeOrgView === 'dept_head' ? 'Dept Head' : 'Employee';

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      {isDesktopWeb ? (
        <DesktopTabNavigator
          key={`desktop-shell-${activeOrgView}-${desktopStartupDriveView}-${isBacSecretariat ? 'bac' : 'non-bac'}`}
          startupDriveView={desktopStartupDriveView}
          isDeptHead={activeOrgView === 'dept_head'}
        />
      ) : (
        <TabNavigator />
      )}

      {canSwitchOrgView && !isDesktopWeb ? (
        <View pointerEvents="box-none" style={styles.orgSwitcherLayer}>
          {isOrgViewMenuOpen ? (
            <Pressable style={styles.orgSwitcherBackdrop} onPress={() => setIsOrgViewMenuOpen(false)} />
          ) : null}

          <View
            style={[
              styles.orgSwitcherAnchor,
              {
                top: isDesktopWeb
                  ? insets.top + spacing.sm
                  : insets.top + spacing.xxxxl + spacing.xs,
                right: isDesktopWeb ? spacing.xl : spacing.lg,
              },
            ]}
          >
            <Pressable
              onPress={() => setIsOrgViewMenuOpen((previous) => !previous)}
              style={({ pressed }) => [
                styles.orgSwitcherButton,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
                pressed && { opacity: 0.84 },
              ]}
            >
              <Ionicons name="swap-horizontal-outline" size={15} color={theme.colors.primary} />
              <Text style={[styles.orgSwitcherButtonText, { color: theme.colors.text }]}>View: {workspaceLabel}</Text>
              <Ionicons
                name={isOrgViewMenuOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
                size={14}
                color={theme.colors.textSecondary}
              />
            </Pressable>

            {isOrgViewMenuOpen ? (
              <View
                style={[
                  styles.orgSwitcherMenu,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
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
                      onPress={() => handleSelectOrgView(option.key)}
                      style={({ pressed }) => [
                        styles.orgSwitcherOption,
                        selected && {
                          backgroundColor: theme.dark
                            ? theme.colors.primary + '2A'
                            : theme.colors.primaryLight,
                        },
                        pressed && { opacity: 0.86 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.orgSwitcherOptionText,
                          {
                            color: selected ? theme.colors.primary : theme.colors.text,
                          },
                        ]}
                      >
                        {option.label}
                      </Text>
                      {selected ? (
                        <Ionicons name="checkmark-circle" size={16} color={theme.colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
};

// Root Navigator
export const AppNavigator: React.FC = () => {
  const { theme, isDark } = useTheme();
  const { user, isAdmin, isInitialized } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
  const [authInitialParams] = useState<RootStackParamList['Auth'] | undefined>(() =>
    parseAuthResetParamsFromWebUrl()
  );
  const shouldForceAuthForResetLink = authInitialParams?.screen === 'ForgotPassword' && !user;

  useEffect(() => {
    if (!authInitialParams) {
      return;
    }

    clearWebQueryString();
  }, [authInitialParams]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const webDocument = (globalThis as { document?: Document }).document;
    if (!webDocument?.head) {
      return;
    }

    const styleElementId = 'fileflow-keyboard-focus-ring';
    const existingStyle = webDocument.getElementById(styleElementId) as HTMLStyleElement | null;
    if (existingStyle) {
      return;
    }

    const styleElement = webDocument.createElement('style');
    styleElement.id = styleElementId;
    styleElement.textContent = `
      [tabindex]:focus-visible,
      button:focus-visible,
      input:focus-visible,
      textarea:focus-visible,
      [role="button"]:focus-visible,
      [role="switch"]:focus-visible,
      [data-kb-focusable="true"]:focus-visible {
        outline: 2px solid #2D6A4F !important;
        outline-offset: 2px !important;
      }
    `;

    webDocument.head.appendChild(styleElement);

    return () => {
      styleElement.remove();
    };
  }, []);

  // Custom navigation theme
  const navigationTheme = isDark
    ? {
        ...DarkTheme,
        colors: {
          ...DarkTheme.colors,
          background: theme.colors.background,
          card: theme.colors.surface,
          text: theme.colors.text,
          border: theme.colors.border,
          primary: theme.colors.primary,
        },
      }
    : {
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          background: theme.colors.background,
          card: theme.colors.surface,
          text: theme.colors.text,
          border: theme.colors.border,
          primary: theme.colors.primary,
        },
      };

  // Handle splash screen finish
  const handleSplashFinish = () => {
    setShowSplash(false);
  };

  // Show splash screen on initial load
  if (showSplash || !isInitialized) {
    return <SplashScreen onFinish={handleSplashFinish} />;
  }

  return (
    <NavigationContainer theme={navigationTheme}>
      <RootStack.Navigator
        screenOptions={{
          headerShown: false,
          animation: 'fade',
        }}
      >
        {user && !shouldForceAuthForResetLink ? (
          isAdmin ? (
            <>
              <RootStack.Screen
                name="Admin"
                component={AdminScreen}
                options={{
                  animationTypeForReplace: 'push',
                }}
              />
              <RootStack.Screen name="FilePreview">
                {(props) => (
                  <FilePreviewScreen
                    item={props.route.params.item}
                    onClose={() => props.navigation.goBack()}
                  />
                )}
              </RootStack.Screen>
              <RootStack.Screen
                name="AdminUserDetails"
                component={AdminUserDetailsScreen}
                options={{
                  animation: 'slide_from_right',
                }}
              />
            </>
          ) : (
            <>
              <RootStack.Screen
                name="Main"
                component={AdaptiveMainNavigator}
                options={{
                  animationTypeForReplace: 'push',
                }}
              />
              <RootStack.Screen
                name="Profile"
                component={ProfileScreen}
                options={{
                  animation: 'slide_from_right',
                }}
              />
              <RootStack.Screen
                name="Settings"
                component={SettingsScreen}
                options={{
                  animation: 'slide_from_right',
                }}
              />
              <RootStack.Screen
                name="Notifications"
                component={NotificationsScreen}
                options={{
                  animation: 'slide_from_right',
                }}
              />
              <RootStack.Screen
                name="StorageCleanup"
                component={StorageCleanupScreen}
                options={{
                  animation: 'slide_from_right',
                }}
              />
              <RootStack.Screen name="FilePreview">
                {(props) => (
                  <FilePreviewScreen
                    item={props.route.params.item}
                    onClose={() => props.navigation.goBack()}
                  />
                )}
              </RootStack.Screen>
            </>
          )
        ) : (
          <RootStack.Screen 
            name="Auth" 
            component={AuthNavigator}
            initialParams={authInitialParams}
            options={{
              animationTypeForReplace: 'pop',
            }}
          />
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  orgSwitcherLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 90,
  },
  orgSwitcherBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  orgSwitcherAnchor: {
    position: 'absolute',
    minWidth: 196,
  },
  orgSwitcherButton: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    ...shadow.md,
  },
  orgSwitcherButtonText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  orgSwitcherMenu: {
    marginTop: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    ...shadow.md,
  },
  orgSwitcherOption: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  orgSwitcherOptionText: {
    fontSize: 12,
    fontWeight: '600',
  },
});

export default AppNavigator;
