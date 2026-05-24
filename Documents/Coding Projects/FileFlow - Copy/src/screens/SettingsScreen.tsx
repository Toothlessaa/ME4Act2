/**
 * Settings Screen for FileFlow
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Platform,
  Switch,
  ActivityIndicator,
  useWindowDimensions,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, ThemeMode, spacing, borderRadius, shadow } from '../theme';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';
import type { RootStackParamList } from '@/types/navigation';
import {
  DEFAULT_STORAGE_LIMIT_BYTES,
  formatFileSize,
  getCurrentUserStorageUsage,
} from '../api/filesApi';
import type { StorageTypeId, UserStorageUsage } from '../api/filesApi';
import { API_BASE_URL } from '../config/mockServer';
import {
  defaultNotificationSettings,
  notificationService,
} from '../services/NotificationService';
import type { NotificationSettings } from '@/types/notification';
import {
  getDesktopStartupDriveViewPreference,
  setDesktopStartupDriveViewPreference,
  type DesktopStartupDriveView,
} from '../services/UserPreferences';
import { getPdfSigningApiBaseUrl, getPdfSigningHeaders } from '../services/PdfSigningClient';

type RootNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const STORAGE_TYPE_COLORS: Record<StorageTypeId, string> = {
  image: '#F4A261',
  video: '#E76F51',
  audio: '#457B9D',
  pdf: '#D62828',
  document: '#2A9D8F',
  spreadsheet: '#2B9348',
  presentation: '#F77F00',
  archive: '#6C757D',
  code: '#4361EE',
  other: '#8D99AE',
};

const NOTIFICATION_CHANNELS: Array<{
  key: keyof Omit<NotificationSettings, 'enabled'>;
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    key: 'fileUpdates',
    label: 'File Updates',
    description: 'Changes on files and folders you follow',
    icon: 'document-text-outline',
  },
  {
    key: 'commentNotifications',
    label: 'Comments',
    description: 'Replies and comments on your files',
    icon: 'chatbubble-ellipses-outline',
  },
  {
    key: 'weeklyDigest',
    label: 'Weekly Digest',
    description: 'Summary of your activity each week',
    icon: 'calendar-outline',
  },
];

const STARTUP_DRIVE_OPTIONS: Array<{
  value: DesktopStartupDriveView;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { value: 'home', label: 'Home', icon: 'home-outline' },
  { value: 'drive', label: 'My Drive', icon: 'folder-outline' },
];

type SignatureStatus = {
  hasSignature: boolean;
  signatureKey: string | null;
  signatureUrl: string | null;
};

const PDF_SIGNING_API_BASE_URL = getPdfSigningApiBaseUrl();

const formatPdfSigningError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : 'Failed to reach PDF signing service';

  if (/failed to fetch|network request failed/i.test(message)) {
    return `Cannot reach PDF signing API at ${PDF_SIGNING_API_BASE_URL}. Please check backend and CORS.`;
  }

  return message;
};

const appendAssetToFormData = (
  formData: FormData,
  fieldName: string,
  asset: DocumentPicker.DocumentPickerAsset,
  fallbackMimeType: string
): void => {
  const fileName = asset.name || `${fieldName}-${Date.now()}`;
  const mimeType = asset.mimeType || fallbackMimeType;
  const webAsset = asset as DocumentPicker.DocumentPickerAsset & { file?: File };

  if (Platform.OS === 'web' && webAsset.file) {
    formData.append(fieldName, webAsset.file, fileName);
    return;
  }

  formData.append(fieldName, {
    uri: asset.uri,
    name: fileName,
    type: mimeType,
  } as any);
};

export const SettingsScreen: React.FC = () => {
  const { theme, mode, setMode, isDark } = useTheme();
  const { user, isAdmin, signOut } = useAuth();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const navigation = useNavigation<RootNavigationProp>();
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationSettings>(defaultNotificationSettings);
  const [hasNotificationPermission, setHasNotificationPermission] = useState<boolean | null>(null);
  const [isNotificationLoading, setIsNotificationLoading] = useState(true);
  const [isSavingNotificationSettings, setIsSavingNotificationSettings] = useState(false);
  const [storageUsage, setStorageUsage] = useState<UserStorageUsage | null>(null);
  const [isStorageLoading, setIsStorageLoading] = useState(true);
  const [signatureStatus, setSignatureStatus] = useState<SignatureStatus | null>(null);
  const [isSignatureLoading, setIsSignatureLoading] = useState(true);
  const [isUploadingSignature, setIsUploadingSignature] = useState(false);
  const [startupDriveView, setStartupDriveView] = useState<DesktopStartupDriveView>('drive');
  const [isStartupDriveViewLoading, setIsStartupDriveViewLoading] = useState(false);
  const [isSavingStartupDriveView, setIsSavingStartupDriveView] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const themeModes: { value: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
    { value: 'light', label: 'Light', icon: 'sunny-outline' },
    { value: 'dark', label: 'Dark', icon: 'moon-outline' },
  ];

  const loadSignatureStatus = useCallback(async (silent = false) => {
    const pdfSigningHeaders = await getPdfSigningHeaders();
    if (!Object.keys(pdfSigningHeaders).length) {
      setSignatureStatus(null);
      setIsSignatureLoading(false);
      return;
    }

    setIsSignatureLoading(true);

    try {
      const response = await fetch(`${PDF_SIGNING_API_BASE_URL}/api/signatures/me`, {
        method: 'GET',
        headers: pdfSigningHeaders,
      });

      const payload = (await response.json()) as SignatureStatus & { message?: string };

      if (!response.ok) {
        throw new Error(payload.message || 'Failed to load signature status');
      }

      setSignatureStatus(payload);
    } catch (error) {
      setSignatureStatus(null);
      if (!silent) {
        showToast(formatPdfSigningError(error), 'error');
      }
    } finally {
      setIsSignatureLoading(false);
    }
  }, [showToast, user?.email]);

  const handleUploadSignature = useCallback(async () => {
    const pdfSigningHeaders = await getPdfSigningHeaders();
    if (!Object.keys(pdfSigningHeaders).length) {
      showToast('Sign in first before uploading your signature', 'warning');
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: false,
        type: 'image/png',
        copyToCacheDirectory: true,
      });

      if (result.canceled || result.assets.length === 0) {
        return;
      }

      const signatureAsset = result.assets[0];
      const formData = new FormData();
      appendAssetToFormData(formData, 'signature', signatureAsset, 'image/png');

      setIsUploadingSignature(true);

      const response = await fetch(`${PDF_SIGNING_API_BASE_URL}/api/signatures/register`, {
        method: 'POST',
        headers: pdfSigningHeaders,
        body: formData,
      });

      const payload = (await response.json()) as { message?: string };

      if (!response.ok) {
        throw new Error(payload.message || 'Failed to upload signature');
      }

      showToast(payload.message || 'Signature uploaded successfully', 'success');
      await loadSignatureStatus();
    } catch (error) {
      showToast(formatPdfSigningError(error), 'error');
    } finally {
      setIsUploadingSignature(false);
    }
  }, [loadSignatureStatus, showToast, user?.email]);

  const handleOpenSignaturePreview = useCallback(() => {
    const signatureUrl = signatureStatus?.signatureUrl;
    if (!signatureUrl || Platform.OS !== 'web' || typeof globalThis.open !== 'function') {
      return;
    }

    globalThis.open(`${PDF_SIGNING_API_BASE_URL}${signatureUrl}`, '_blank', 'noopener,noreferrer');
  }, [signatureStatus?.signatureUrl]);

  const loadSettingsData = useCallback(async () => {
    setIsNotificationLoading(true);
    setIsStorageLoading(true);
    setIsSignatureLoading(true);

    if (isDesktopWeb) {
      setIsStartupDriveViewLoading(true);
    } else {
      setIsStartupDriveViewLoading(false);
    }

    const [notificationSettingsResult, permissionResult, storageResult] =
      await Promise.allSettled([
        notificationService.getNotificationSettings(),
        notificationService.checkNotificationPermission(),
        getCurrentUserStorageUsage(),
      ]);

    if (notificationSettingsResult.status === 'fulfilled') {
      setNotificationSettings(notificationSettingsResult.value);
    } else {
      setNotificationSettings(defaultNotificationSettings);
    }

    if (permissionResult.status === 'fulfilled') {
      setHasNotificationPermission(permissionResult.value);
    } else {
      setHasNotificationPermission(false);
    }

    if (storageResult.status === 'fulfilled') {
      setStorageUsage(storageResult.value);
    } else {
      setStorageUsage(null);
    }

    setIsNotificationLoading(false);
    setIsStorageLoading(false);

    if (isDesktopWeb) {
      try {
        const startupView = await getDesktopStartupDriveViewPreference(user?.email);
        setStartupDriveView(startupView);
      } catch {
        setStartupDriveView('drive');
      } finally {
        setIsStartupDriveViewLoading(false);
      }
    }

    await loadSignatureStatus(true);
  }, [isDesktopWeb, loadSignatureStatus, user?.email]);

  useFocusEffect(
    useCallback(() => {
      loadSettingsData();
    }, [loadSettingsData])
  );

  const persistNotificationSettings = useCallback(
    async (nextSettings: NotificationSettings) => {
      if (isSavingNotificationSettings) {
        return;
      }

      const previousSettings = notificationSettings;
      setNotificationSettings(nextSettings);
      setIsSavingNotificationSettings(true);

      try {
        await notificationService.saveNotificationSettings(nextSettings);
      } catch {
        setNotificationSettings(previousSettings);
        showToast('Failed to save notification settings', 'error');
      } finally {
        setIsSavingNotificationSettings(false);
      }
    },
    [isSavingNotificationSettings, notificationSettings, showToast]
  );

  const handleToggleNotificationsEnabled = useCallback(
    async (enabled: boolean) => {
      if (isSavingNotificationSettings) {
        return;
      }

      if (enabled && hasNotificationPermission !== true) {
        try {
          const granted = await notificationService.requestNotificationPermission();
          setHasNotificationPermission(granted);

          if (!granted) {
            showToast('Enable notification permission on your device first', 'warning');
            return;
          }
        } catch {
          showToast('Unable to request notification permission', 'error');
          return;
        }
      }

      await persistNotificationSettings({
        ...notificationSettings,
        enabled,
      });
    },
    [
      hasNotificationPermission,
      isSavingNotificationSettings,
      notificationSettings,
      persistNotificationSettings,
      showToast,
    ]
  );

  const handleToggleNotificationChannel = useCallback(
    async (channel: keyof Omit<NotificationSettings, 'enabled'>, enabled: boolean) => {
      await persistNotificationSettings({
        ...notificationSettings,
        [channel]: enabled,
      });
    },
    [notificationSettings, persistNotificationSettings]
  );

  const handleSetStartupDriveView = useCallback(
    async (nextView: DesktopStartupDriveView) => {
      if (!isDesktopWeb || isSavingStartupDriveView || isStartupDriveViewLoading) {
        return;
      }

      if (nextView === startupDriveView) {
        return;
      }

      const previousView = startupDriveView;
      setStartupDriveView(nextView);
      setIsSavingStartupDriveView(true);

      try {
        await setDesktopStartupDriveViewPreference(nextView, user?.email);
        showToast(
          `Startup page set to ${nextView === 'home' ? 'Home' : 'My Drive'} (desktop)`,
          'success'
        );
      } catch {
        setStartupDriveView(previousView);
        showToast('Failed to update startup page preference', 'error');
      } finally {
        setIsSavingStartupDriveView(false);
      }
    },
    [
      isDesktopWeb,
      isSavingStartupDriveView,
      isStartupDriveViewLoading,
      showToast,
      startupDriveView,
      user?.email,
    ]
  );

  const handleConfirmSignOut = useCallback(async () => {
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
      setShowLogoutModal(false);
    }
  }, [signOut]);

  const storageUsagePercent = storageUsage?.usagePercentage || 0;
  const storageProgressWidth: `${number}%` = `${Math.min(
    Math.max(storageUsagePercent, 0),
    100
  )}%`;
  const desktopSectionBackground = theme.colors.surface;
  const desktopSectionBorder = theme.colors.divider;
  const desktopRowBackground = theme.dark ? '#161616' : theme.colors.surfaceElevated;
  const userDisplayName = user?.name?.trim() || 'Google User';
  const userDisplayEmail = user?.email?.trim() || 'user@gmail.com';
  const userInitial = userDisplayName.charAt(0).toUpperCase() || 'G';
  const appearanceLabel = mode === 'system' ? 'System' : mode === 'dark' ? 'Dark' : 'Light';
  const startupLabel = startupDriveView === 'home' ? 'Home' : 'My Drive';
  const storageSummaryText = isStorageLoading
    ? 'Calculating usage'
    : `${formatFileSize(storageUsage?.usedBytes || 0)} of ${formatFileSize(
        storageUsage?.limitBytes || DEFAULT_STORAGE_LIMIT_BYTES
      )}`;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.md,
            backgroundColor: theme.colors.surface,
            borderBottomColor: theme.colors.divider,
          },
          isDesktopWeb && styles.desktopHeader,
        ]}
      >
        <View
          style={[
            styles.headerRow,
            isDesktopWeb && styles.desktopHeaderRow,
          ]}
        >
          <View style={styles.headerLeftGroup}>
            {navigation.canGoBack() ? (
              <Pressable
                onPress={() => navigation.goBack()}
                style={[
                  styles.headerBackButton,
                  isDesktopWeb && styles.desktopHeaderBackButton,
                ]}
              >
                <Ionicons
                  name="chevron-back"
                  size={isDesktopWeb ? 28 : 26}
                  color={isDesktopWeb ? theme.colors.textSecondary : theme.colors.primary}
                />
              </Pressable>
            ) : null}

            <View style={styles.headerTitleWrap}>
              <Text
                style={[
                  styles.title,
                  isDesktopWeb && styles.desktopTitle,
                  { color: isDesktopWeb ? theme.colors.text : theme.colors.primary },
                ]}
              > 
                Settings
              </Text>
            </View>
          </View>

          {isDesktopWeb && (
            <View style={styles.desktopHeaderRightGroup}>
              <View
                style={[
                  styles.desktopAppsIcon,
                  {
                    backgroundColor: desktopRowBackground,
                    borderColor: desktopSectionBorder,
                  },
                ]}
              >
                <Ionicons name="apps" size={20} color={theme.colors.textSecondary} />
              </View>

              <Pressable
                onPress={() => navigation.navigate('Profile')}
                style={({ hovered, pressed }: any) => [
                  styles.desktopHeaderUser,
                  {
                    backgroundColor: desktopRowBackground,
                    borderColor: desktopSectionBorder,
                  },
                  hovered && { opacity: 0.95 },
                  pressed && { opacity: 0.82 },
                ]}
              >
                {user?.photoUrl ? (
                  <Image source={{ uri: user.photoUrl }} style={styles.desktopHeaderUserAvatarImage} />
                ) : (
                  <View style={[styles.desktopHeaderUserAvatar, { backgroundColor: theme.colors.primary }]}> 
                    <Text style={[styles.desktopHeaderUserAvatarText, { color: theme.colors.textInverse }]}> 
                      {userInitial}
                    </Text>
                  </View>
                )}

                <View style={styles.desktopHeaderUserMeta}>
                  <Text style={[styles.desktopHeaderUserName, { color: theme.colors.text }]} numberOfLines={1}>
                    {userDisplayName}
                  </Text>
                  <Text
                    style={[styles.desktopHeaderUserEmail, { color: theme.colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {userDisplayEmail}
                  </Text>
                </View>
              </Pressable>
            </View>
          )}
        </View>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktopWeb && styles.desktopScrollContent,
          { paddingBottom: insets.bottom + 100 },
        ]}
      >
        {isDesktopWeb && (
          <View
            style={[
              styles.section,
              {
                backgroundColor: desktopSectionBackground,
                borderColor: desktopSectionBorder,
              },
              styles.desktopSection,
              styles.desktopSectionFull,
            ]}
          >
            <View style={styles.desktopOverviewRow}>
              <Pressable
                onPress={() => navigation.navigate('Profile')}
                style={({ hovered, pressed }: any) => [
                  styles.desktopOverviewUser,
                  {
                    backgroundColor: desktopRowBackground,
                    borderColor: desktopSectionBorder,
                  },
                  hovered && { opacity: 0.95 },
                  pressed && { opacity: 0.84 },
                ]}
              >
                {user?.photoUrl ? (
                  <Image source={{ uri: user.photoUrl }} style={styles.desktopOverviewAvatarImage} />
                ) : (
                  <View style={[styles.desktopOverviewAvatar, { backgroundColor: theme.colors.primary }]}> 
                    <Text style={[styles.desktopOverviewAvatarText, { color: theme.colors.textInverse }]}>
                      {userInitial}
                    </Text>
                  </View>
                )}
                <View style={styles.desktopOverviewUserMeta}>
                  <Text style={[styles.desktopOverviewName, { color: theme.colors.text }]} numberOfLines={1}>
                    {userDisplayName}
                  </Text>
                  <Text style={[styles.desktopOverviewEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {userDisplayEmail}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
              </Pressable>

              <View style={styles.desktopOverviewStats}>
                <View style={[styles.desktopOverviewStatCard, { backgroundColor: desktopRowBackground }]}> 
                  <View style={styles.desktopOverviewStatTop}>
                    <Ionicons name="color-palette-outline" size={14} color={theme.colors.primary} />
                    <Text style={[styles.desktopOverviewStatValue, { color: theme.colors.text }]}>{appearanceLabel}</Text>
                  </View>
                  <Text style={[styles.desktopOverviewStatLabel, { color: theme.colors.textSecondary }]}>Appearance</Text>
                </View>

                <View style={[styles.desktopOverviewStatCard, { backgroundColor: desktopRowBackground }]}> 
                  <View style={styles.desktopOverviewStatTop}>
                    <Ionicons name="home-outline" size={14} color={theme.colors.primary} />
                    <Text style={[styles.desktopOverviewStatValue, { color: theme.colors.text }]}>{startupLabel}</Text>
                  </View>
                  <Text style={[styles.desktopOverviewStatLabel, { color: theme.colors.textSecondary }]}>Startup</Text>
                </View>

                <View style={[styles.desktopOverviewStatCard, { backgroundColor: desktopRowBackground }]}> 
                  <View style={styles.desktopOverviewStatTop}>
                    <Ionicons name="cloud-outline" size={14} color={theme.colors.primary} />
                    <Text style={[styles.desktopOverviewStatValue, { color: theme.colors.text }]}>
                      {isStorageLoading ? 'Loading' : `${Math.round(storageUsagePercent)}% used`}
                    </Text>
                  </View>
                  <Text style={[styles.desktopOverviewStatLabel, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {storageSummaryText}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        )}

        {!isDesktopWeb && (
          <Pressable
            onPress={() => navigation.navigate('Profile')}
            style={({ pressed, hovered }: any) => [
              styles.section,
              {
                backgroundColor: theme.colors.surface,
              },
              hovered && { backgroundColor: theme.colors.cardHover },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={styles.profileRow}>
              <View style={[styles.avatar, { backgroundColor: theme.colors.primary }]}> 
                <Text style={[styles.avatarText, { color: theme.colors.textInverse }]}> 
                  {userInitial}
                </Text>
              </View>
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: theme.colors.text }]}> 
                  {userDisplayName}
                </Text>
                <Text style={[styles.profileEmail, { color: theme.colors.textSecondary }]}> 
                  {userDisplayEmail}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors.textTertiary} />
            </View>
          </Pressable>
        )}

        {/* Theme Section */}
        <View
          style={[
            styles.section,
            {
              backgroundColor: isDesktopWeb ? desktopSectionBackground : theme.colors.surface,
              borderColor: isDesktopWeb ? desktopSectionBorder : 'transparent',
            },
            isDesktopWeb && styles.desktopSection,
            isDesktopWeb && styles.desktopSectionHalf,
          ]}
        > 
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Appearance
          </Text>
          <Text style={[styles.sectionSubtitle, { color: theme.colors.textSecondary }]}>
            Current: {isDark ? 'Dark' : 'Light'} mode
          </Text>

          <View style={styles.themeOptions}>
            {themeModes.map((option) => (
              <Pressable
                key={option.value}
                onPress={() => setMode(option.value)}
                style={({ pressed, hovered }: any) => [
                  styles.themeOption,
                  {
                    backgroundColor: mode === option.value
                      ? theme.colors.primary
                      : theme.colors.surfaceElevated,
                    borderColor: mode === option.value
                      ? theme.colors.primary
                      : theme.colors.border,
                  },
                  hovered && mode !== option.value && { backgroundColor: theme.colors.cardHover },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons
                  name={option.icon}
                  size={24}
                  color={mode === option.value ? theme.colors.textInverse : theme.colors.text}
                />
                <Text
                  style={[
                    styles.themeOptionText,
                    {
                      color: mode === option.value
                        ? theme.colors.textInverse
                        : theme.colors.text,
                    },
                  ]}
                >
                  {option.label}
                </Text>
                {mode === option.value && (
                  <Ionicons
                    name="checkmark-circle"
                    size={18}
                    color={theme.colors.textInverse}
                    style={styles.checkIcon}
                  />
                )}
              </Pressable>
            ))}
          </View>
        </View>

        {isDesktopWeb && (
          <View
            style={[
              styles.section,
              {
                backgroundColor: isDesktopWeb ? desktopSectionBackground : theme.colors.surface,
                borderColor: isDesktopWeb ? desktopSectionBorder : 'transparent',
              },
              isDesktopWeb && styles.desktopSection,
              isDesktopWeb && styles.desktopSectionHalf,
            ]}
          > 
            <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Startup page</Text>
            <Text style={[styles.sectionSubtitle, { color: theme.colors.textSecondary }]}> 
              Choose where Drive opens when FileFlow starts on desktop web.
            </Text>

            {isStartupDriveViewLoading ? (
              <View style={styles.notificationLoadingRow}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                <Text style={[styles.notificationLoadingText, { color: theme.colors.textSecondary }]}> 
                  Loading startup preference...
                </Text>
              </View>
            ) : (
              <View style={styles.themeOptions}>
                {STARTUP_DRIVE_OPTIONS.map((option) => {
                  const isActive = startupDriveView === option.value;

                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => void handleSetStartupDriveView(option.value)}
                      disabled={isSavingStartupDriveView}
                      style={({ pressed, hovered }: any) => [
                        styles.themeOption,
                        {
                          backgroundColor: isActive
                            ? theme.colors.primary
                            : theme.colors.surfaceElevated,
                          borderColor: isActive ? theme.colors.primary : theme.colors.border,
                        },
                        hovered && !isActive && { backgroundColor: theme.colors.cardHover },
                        pressed && { opacity: 0.8 },
                        isSavingStartupDriveView && { opacity: 0.7 },
                      ]}
                    >
                      <Ionicons
                        name={option.icon}
                        size={22}
                        color={isActive ? theme.colors.textInverse : theme.colors.text}
                      />
                      <Text
                        style={[
                          styles.themeOptionText,
                          {
                            color: isActive
                              ? theme.colors.textInverse
                              : theme.colors.text,
                          },
                        ]}
                      >
                        {option.label}
                      </Text>
                      {isActive && (
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color={theme.colors.textInverse}
                          style={styles.checkIcon}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Text style={[styles.startupHint, { color: theme.colors.textTertiary }]}> 
              Applies on next app launch in desktop web.
            </Text>
          </View>
        )}

        {/* Notification Section */}
        <View
          style={[
            styles.section,
            {
              backgroundColor: isDesktopWeb ? desktopSectionBackground : theme.colors.surface,
              borderColor: isDesktopWeb ? desktopSectionBorder : 'transparent',
            },
            isDesktopWeb && styles.desktopSection,
            isDesktopWeb && styles.desktopSectionFull,
          ]}
        >
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Notifications</Text>
          <Text style={[styles.sectionSubtitle, { color: theme.colors.textSecondary }]}>
            Choose which updates you want to receive.
          </Text>

          {isNotificationLoading ? (
            <View style={styles.notificationLoadingRow}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[styles.notificationLoadingText, { color: theme.colors.textSecondary }]}>
                Loading notification preferences...
              </Text>
            </View>
          ) : (
            <>
              <View style={[styles.notificationRow, { borderBottomColor: theme.colors.divider }]}>
                <View style={styles.notificationInfo}>
                  <Text style={[styles.notificationTitle, { color: theme.colors.text }]}>Enable notifications</Text>
                  <Text style={[styles.notificationSubtitle, { color: theme.colors.textSecondary }]}>
                    {hasNotificationPermission
                      ? 'Device permission granted'
                      : 'Device permission is off'}
                  </Text>
                </View>
                <Switch
                  value={notificationSettings.enabled}
                  onValueChange={handleToggleNotificationsEnabled}
                  disabled={isSavingNotificationSettings}
                  trackColor={{
                    false: theme.colors.border,
                    true: theme.colors.primaryLight,
                  }}
                  thumbColor={notificationSettings.enabled ? theme.colors.primary : theme.colors.surfaceElevated}
                />
              </View>

              {NOTIFICATION_CHANNELS.map((channel) => {
                const isDisabled = !notificationSettings.enabled || isSavingNotificationSettings;

                return (
                  <View
                    key={channel.key}
                    style={[styles.notificationRow, { borderBottomColor: theme.colors.divider }]}
                  >
                    <View style={styles.notificationInfo}>
                      <View style={styles.notificationTitleRow}>
                        <Ionicons
                          name={channel.icon}
                          size={16}
                          color={isDisabled ? theme.colors.textTertiary : theme.colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.notificationTitle,
                            {
                              color: isDisabled
                                ? theme.colors.textTertiary
                                : theme.colors.text,
                            },
                          ]}
                        >
                          {channel.label}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.notificationSubtitle,
                          {
                            color: isDisabled
                              ? theme.colors.textTertiary
                              : theme.colors.textSecondary,
                          },
                        ]}
                      >
                        {channel.description}
                      </Text>
                    </View>
                    <Switch
                      value={notificationSettings[channel.key]}
                      onValueChange={(enabled) => handleToggleNotificationChannel(channel.key, enabled)}
                      disabled={isDisabled}
                      trackColor={{
                        false: theme.colors.border,
                        true: theme.colors.primaryLight,
                      }}
                      thumbColor={
                        notificationSettings[channel.key] && !isDisabled
                          ? theme.colors.primary
                          : theme.colors.surfaceElevated
                      }
                    />
                  </View>
                );
              })}

              {!hasNotificationPermission && (
                <Text style={[styles.notificationPermissionHint, { color: theme.colors.warning }]}> 
                  Turn on device notification permission to receive alerts.
                </Text>
              )}
            </>
          )}
        </View>

        {/* Storage Section */}
        <View
          style={[
            styles.section,
            {
              backgroundColor: isDesktopWeb ? desktopSectionBackground : theme.colors.surface,
              borderColor: isDesktopWeb ? desktopSectionBorder : 'transparent',
            },
            isDesktopWeb && styles.desktopSection,
            isDesktopWeb && styles.desktopSectionFull,
          ]}
        > 
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Storage</Text>

          <View style={styles.storageRow}>
            <Text style={[styles.storageLabel, { color: theme.colors.textSecondary }]}>Used</Text>
            <Text style={[styles.storageValue, { color: theme.colors.text }]}>
              {isStorageLoading
                ? 'Calculating...'
                : `${formatFileSize(storageUsage?.usedBytes || 0)} of ${formatFileSize(
                    storageUsage?.limitBytes || DEFAULT_STORAGE_LIMIT_BYTES
                  )}`}
            </Text>
          </View>

          <View style={[styles.storageBar, { backgroundColor: theme.colors.border }]}> 
            <View
              style={[
                styles.storageUsed,
                {
                  backgroundColor: theme.colors.primary,
                  width: storageProgressWidth,
                },
              ]}
            />
          </View>

          <Text style={[styles.storageHint, { color: theme.colors.textTertiary }]}> 
            {isStorageLoading
              ? 'Preparing your storage insights...'
              : storageUsage
              ? `${formatFileSize(storageUsage.remainingBytes)} free space left`
              : 'Storage insights are unavailable right now'}
          </Text>

          <Pressable
            onPress={() => navigation.navigate('StorageCleanup')}
            style={({ pressed, hovered }: any) => [
              styles.navigationRow,
              isDesktopWeb && styles.desktopNavigationRow,
              {
                borderColor: theme.colors.border,
                backgroundColor: isDesktopWeb ? desktopRowBackground : theme.colors.surfaceElevated,
              },
              hovered && { opacity: 0.95 },
              pressed && { opacity: 0.82 },
            ]}
          >
            <View style={styles.navigationRowLeft}>
              <Ionicons name="sparkles-outline" size={18} color={theme.colors.primary} />
              <View>
                <Text style={[styles.navigationRowTitle, { color: theme.colors.text }]}>Cleanup assistant</Text>
                <Text style={[styles.navigationRowSubtitle, { color: theme.colors.textSecondary }]}> 
                  Find large, old, and duplicate files quickly
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
          </Pressable>

          {!isStorageLoading && storageUsage && (
            <>
              <View style={styles.storageSplitRow}>
                <Text style={[styles.storageSplitText, { color: theme.colors.textSecondary }]}> 
                  My Drive: {formatFileSize(storageUsage.personalBytes)}
                </Text>
                <Text style={[styles.storageSplitText, { color: theme.colors.textSecondary }]}> 
                  Archive Total: {formatFileSize(storageUsage.usedBytes)}
                </Text>
              </View>

              {storageUsage.typeBreakdown.length > 0 ? (
                <View style={styles.storageMixSection}>
                  <Text style={[styles.storageMixTitle, { color: theme.colors.text }]}>Storage mix by file type</Text>

                  <View style={[styles.storageMixBar, { backgroundColor: theme.colors.border }]}> 
                    {storageUsage.typeBreakdown.map((bucket) => (
                      <View
                        key={bucket.id}
                        style={[
                          styles.storageMixSegment,
                          {
                            width: `${bucket.percentage}%` as `${number}%`,
                            backgroundColor: STORAGE_TYPE_COLORS[bucket.id],
                          },
                        ]}
                      />
                    ))}
                  </View>

                  {storageUsage.largestType && (
                    <Text style={[styles.storageBiggestType, { color: theme.colors.textSecondary }]}> 
                      Biggest type: {storageUsage.largestType.label} ({formatFileSize(storageUsage.largestType.bytes)})
                    </Text>
                  )}

                  <View style={styles.storageMixLegend}>
                    {storageUsage.typeBreakdown.map((bucket) => (
                      <View key={`legend-${bucket.id}`} style={styles.storageMixLegendRow}>
                        <View style={styles.storageMixLegendLeft}>
                          <View
                            style={[
                              styles.storageMixLegendDot,
                              { backgroundColor: STORAGE_TYPE_COLORS[bucket.id] },
                            ]}
                          />
                          <Text style={[styles.storageMixLegendLabel, { color: theme.colors.text }]}>
                            {bucket.label}
                          </Text>
                        </View>
                        <Text style={[styles.storageMixLegendValue, { color: theme.colors.textSecondary }]}>
                          {bucket.percentage.toFixed(1)}% • {formatFileSize(bucket.bytes)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : (
                <Text style={[styles.storageHint, { color: theme.colors.textTertiary }]}> 
                  No uploaded files yet.
                </Text>
              )}
            </>
          )}

          <Text style={[styles.storageHint, { color: theme.colors.textTertiary }]}>Upload limit: 250 MB per file</Text>
        </View>

        <View
          style={[
            styles.section,
            {
              backgroundColor: isDesktopWeb ? desktopSectionBackground : theme.colors.surface,
              borderColor: isDesktopWeb ? desktopSectionBorder : 'transparent',
            },
            isDesktopWeb && styles.desktopSection,
            isDesktopWeb && styles.desktopSectionHalf,
          ]}
        >
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Signature</Text>

          <Text style={[styles.signatureHintText, { color: theme.colors.textSecondary }]}>
            Used when "Stamp PDF signature" is enabled in the upload modal.
          </Text>

          <View
            style={[
              styles.signatureStatusRow,
              {
                borderColor: theme.colors.border,
                backgroundColor: isDesktopWeb ? desktopRowBackground : theme.colors.surfaceElevated,
              },
            ]}
          >
            <View style={styles.signatureStatusTextWrap}>
              <Text style={[styles.signatureStatusTitle, { color: theme.colors.text }]}>Current signature status</Text>
              <Text style={[styles.signatureStatusMeta, { color: theme.colors.textSecondary }]}>
                {isSignatureLoading
                  ? 'Checking...'
                  : signatureStatus?.hasSignature
                    ? 'Registered'
                    : 'Not registered yet'}
              </Text>
            </View>
            {isSignatureLoading ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Ionicons
                name={signatureStatus?.hasSignature ? 'checkmark-circle' : 'alert-circle-outline'}
                size={18}
                color={signatureStatus?.hasSignature ? theme.colors.success : theme.colors.warning}
              />
            )}
          </View>

          <View style={styles.signatureActionsRow}>
            <Pressable
              onPress={() => void handleUploadSignature()}
              disabled={isUploadingSignature}
              style={({ pressed, hovered }: any) => [
                styles.signatureActionButton,
                {
                  borderColor: theme.colors.primary,
                  backgroundColor: theme.colors.primary,
                },
                isUploadingSignature && { opacity: 0.7 },
                hovered && { opacity: 0.92 },
                pressed && { opacity: 0.8 },
              ]}
            >
              {isUploadingSignature ? (
                <ActivityIndicator size="small" color={theme.colors.textInverse} />
              ) : (
                <>
                  <Ionicons name="cloud-upload-outline" size={16} color={theme.colors.textInverse} />
                  <Text style={[styles.signatureActionButtonText, { color: theme.colors.textInverse }]}>
                    {signatureStatus?.hasSignature ? 'Replace signature' : 'Upload signature'}
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={() => void loadSignatureStatus()}
              disabled={isSignatureLoading}
              style={({ pressed, hovered }: any) => [
                styles.signatureActionButton,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: isDesktopWeb ? desktopRowBackground : theme.colors.surfaceElevated,
                },
                isSignatureLoading && { opacity: 0.7 },
                hovered && { opacity: 0.94 },
                pressed && { opacity: 0.82 },
              ]}
            >
              {isSignatureLoading ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <>
                  <Ionicons name="refresh-outline" size={16} color={theme.colors.primary} />
                  <Text style={[styles.signatureActionButtonText, { color: theme.colors.primary }]}>Refresh</Text>
                </>
              )}
            </Pressable>
          </View>

          {Platform.OS === 'web' && signatureStatus?.signatureUrl ? (
            <Pressable
              onPress={handleOpenSignaturePreview}
              style={({ pressed, hovered }: any) => [
                styles.signaturePreviewButton,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: isDesktopWeb ? desktopRowBackground : theme.colors.surfaceElevated,
                },
                hovered && { opacity: 0.94 },
                pressed && { opacity: 0.82 },
              ]}
            >
              <Ionicons name="image-outline" size={16} color={theme.colors.primary} />
              <Text style={[styles.signaturePreviewButtonText, { color: theme.colors.primary }]}>View current signature</Text>
            </Pressable>
          ) : null}

          <Text style={[styles.signatureFootnote, { color: theme.colors.textTertiary }]}>
            PNG only. The signature is reused automatically for future PDF stamps.
          </Text>
        </View>

        {/* About Section */}
        <View
          style={[
            styles.section,
            {
              backgroundColor: isDesktopWeb ? desktopSectionBackground : theme.colors.surface,
              borderColor: isDesktopWeb ? desktopSectionBorder : 'transparent',
            },
            isDesktopWeb && styles.desktopSection,
            isDesktopWeb && styles.desktopSectionHalf,
          ]}
        > 
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            About
          </Text>

          <View style={styles.aboutRow}>
            <Text style={[styles.aboutLabel, { color: theme.colors.textSecondary }]}>
              Version
            </Text>
            <Text style={[styles.aboutValue, { color: theme.colors.text }]}>
              1.0.0
            </Text>
          </View>

          <View style={styles.aboutRow}>
            <Text style={[styles.aboutLabel, { color: theme.colors.textSecondary }]}>
              Platform
            </Text>
            <Text style={[styles.aboutValue, { color: theme.colors.text }]}>
              {Platform.OS === 'web' ? 'Web' : Platform.OS === 'ios' ? 'iOS' : 'Android'}
            </Text>
          </View>
        </View>

        {isAdmin && (
          <Pressable
            onPress={() => navigation.navigate('Admin')}
            style={({ pressed, hovered }: any) => [
              styles.adminButton,
              {
                backgroundColor: theme.colors.primary,
                borderColor: isDesktopWeb ? desktopSectionBorder : 'transparent',
                borderWidth: isDesktopWeb ? 1 : 0,
              },
              isDesktopWeb && styles.desktopSectionFull,
              hovered && { opacity: 0.9 },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={styles.adminButtonLeft}>
              <Ionicons name="shield-checkmark-outline" size={20} color={theme.colors.textInverse} />
              <View>
                <Text style={[styles.adminButtonTitle, { color: theme.colors.textInverse }]}>Admin Dashboard</Text>
                <Text style={[styles.adminButtonSubtitle, { color: theme.colors.textInverse }]}>Manage users, analytics, and drives</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textInverse} />
          </Pressable>
        )}

        {/* Sign Out */}
        <Pressable
          onPress={() => setShowLogoutModal(true)}
          style={({ pressed, hovered }: any) => [
            styles.signOutButton,
            {
              backgroundColor: theme.colors.dangerLight,
              borderColor: theme.colors.danger,
            },
            isDesktopWeb && styles.desktopSectionFull,
            hovered && { opacity: 0.9 },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons name="log-out-outline" size={20} color={theme.colors.danger} />
          <Text style={[styles.signOutText, { color: theme.colors.danger }]}>
            Sign Out
          </Text>
        </Pressable>

        {/* Footer */}
        <Text style={[styles.footer, isDesktopWeb && styles.desktopSectionFull, { color: theme.colors.textTertiary }]}> 
          FileFlow - Your files, anywhere
        </Text>
      </ScrollView>

      <LogoutConfirmModal
        visible={showLogoutModal}
        onCancel={() => {
          if (!isSigningOut) {
            setShowLogoutModal(false);
          }
        }}
        onConfirm={() => void handleConfirmSignOut()}
        isLoading={isSigningOut}
      />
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
  desktopHeader: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  desktopHeaderRow: {
    width: '100%',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerBackButton: {
    marginLeft: -spacing.sm,
    padding: spacing.xs,
  },
  desktopHeaderBackButton: {
    marginLeft: 0,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  desktopHeaderRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  desktopAppsIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopHeaderUser: {
    minWidth: 250,
    maxWidth: 360,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  desktopHeaderUserAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopHeaderUserAvatarImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  desktopHeaderUserAvatarText: {
    fontSize: 19,
    fontWeight: '700',
  },
  desktopHeaderUserMeta: {
    flex: 1,
    minWidth: 0,
  },
  desktopHeaderUserName: {
    fontSize: 15,
    fontWeight: '700',
  },
  desktopHeaderUserEmail: {
    marginTop: 1,
    fontSize: 12,
  },
  headerTitleWrap: {
    flex: 1,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  desktopTitle: {
    fontSize: 34,
    fontWeight: '500',
    letterSpacing: -0.4,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
  },
  desktopScrollContent: {
    width: '100%',
    maxWidth: 1240,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
  },
  desktopOverviewRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  desktopOverviewUser: {
    flexGrow: 1,
    flexBasis: 320,
    maxWidth: 420,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  desktopOverviewAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopOverviewAvatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  desktopOverviewAvatarText: {
    fontSize: 18,
    fontWeight: '700',
  },
  desktopOverviewUserMeta: {
    flex: 1,
    minWidth: 0,
  },
  desktopOverviewName: {
    fontSize: 16,
    fontWeight: '700',
  },
  desktopOverviewEmail: {
    marginTop: 2,
    fontSize: 12,
  },
  desktopOverviewStats: {
    flexGrow: 2,
    flexBasis: 560,
    minWidth: 260,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  desktopOverviewStatCard: {
    flex: 1,
    minWidth: 180,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  desktopOverviewStatTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  desktopOverviewStatValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  desktopOverviewStatLabel: {
    marginTop: spacing.xs,
    fontSize: 12,
  },
  section: {
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.lg,
    ...shadow.sm,
  },
  desktopSection: {
    marginBottom: 0,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  desktopSectionFull: {
    width: '100%',
  },
  desktopSectionHalf: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 460,
    minWidth: 360,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  sectionSubtitle: {
    fontSize: 13,
    marginBottom: spacing.lg,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '600',
  },
  profileInfo: {
    flex: 1,
    marginLeft: spacing.lg,
  },
  profileName: {
    fontSize: 18,
    fontWeight: '600',
  },
  profileEmail: {
    fontSize: 14,
    marginTop: 2,
  },
  themeOptions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  themeOption: {
    flex: 1,
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  themeOptionText: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: spacing.xs,
  },
  checkIcon: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
  },
  startupHint: {
    marginTop: spacing.sm,
    fontSize: 12,
  },
  notificationLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  notificationLoadingText: {
    fontSize: 13,
  },
  notificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  notificationInfo: {
    flex: 1,
    marginRight: spacing.md,
  },
  notificationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  notificationTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  notificationSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  notificationPermissionHint: {
    fontSize: 12,
    marginTop: spacing.md,
  },
  navigationRow: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  desktopNavigationRow: {
    borderRadius: 16,
  },
  navigationRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  navigationRowTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  navigationRowSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  storageRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  storageLabel: {
    fontSize: 14,
  },
  storageValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  storageBar: {
    height: 8,
    backgroundColor: '#E0E0E0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  storageUsed: {
    height: '100%',
    borderRadius: 4,
  },
  storageHint: {
    fontSize: 12,
    marginTop: spacing.sm,
  },
  storageSplitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    gap: spacing.md,
  },
  storageSplitText: {
    fontSize: 12,
    fontWeight: '500',
  },
  storageMixSection: {
    marginTop: spacing.lg,
  },
  storageMixTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  storageMixBar: {
    height: 10,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  storageMixSegment: {
    height: '100%',
  },
  storageBiggestType: {
    fontSize: 12,
    marginTop: spacing.sm,
    fontWeight: '500',
  },
  storageMixLegend: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  storageMixLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  storageMixLegendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  storageMixLegendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  storageMixLegendLabel: {
    fontSize: 13,
  },
  storageMixLegendValue: {
    fontSize: 12,
    fontWeight: '500',
  },
  signatureHintText: {
    fontSize: 12,
    marginBottom: spacing.sm,
  },
  signatureStatusRow: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  signatureStatusTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  signatureStatusTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  signatureStatusMeta: {
    marginTop: 2,
    fontSize: 12,
  },
  signatureActionsRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  signatureActionButton: {
    minHeight: 40,
    minWidth: 138,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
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
  signatureActionButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  signaturePreviewButton: {
    marginTop: spacing.sm,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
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
  signaturePreviewButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  signatureFootnote: {
    marginTop: spacing.sm,
    fontSize: 12,
  },
  aboutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  aboutLabel: {
    fontSize: 14,
  },
  aboutValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  signOutText: {
    fontSize: 16,
    fontWeight: '600',
  },
  adminButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  adminButtonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  adminButtonTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  adminButtonSubtitle: {
    fontSize: 12,
    marginTop: 2,
    opacity: 0.9,
  },
  footer: {
    textAlign: 'center',
    marginTop: spacing.xxl,
    fontSize: 13,
  },
});

export default SettingsScreen;
