/**
 * Profile Screen for FileFlow
 * Allows users to view and edit their profile
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Animated,
  Platform,
  Alert,
  Image,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import QRCode from 'react-native-qrcode-svg';
import { useTheme, spacing, borderRadius, shadow } from '../theme';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';
import { dataFetch } from '../config/dataApi';
import { getDepartmentHeadAssignmentQrInvite } from '../api/filesApi';
import {
  getDesktopStartupDriveViewPreference,
  type DesktopStartupDriveView,
} from '../services/UserPreferences';
import type { RootStackParamList } from '@/types/navigation';
import type { CreateQrInviteResult } from '@/types/qr';
import type { DbUser } from '@/types/auth/DbUser';

function normalizeOrgRoleValue(
  value: unknown
): 'admin' | 'dept_head' | 'bac_secretariat' | 'employee' | null {
  if (
    value === 'admin' ||
    value === 'dept_head' ||
    value === 'bac_secretariat' ||
    value === 'employee'
  ) {
    return value;
  }

  if (value === 'head_admin') {
    return 'dept_head';
  }

  if (value === 'registrar') {
    return 'employee';
  }

  return null;
}

function hasSuspendedAt(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function fallbackNameFromEmail(email: string): string {
  const localPart = email.trim().toLowerCase().split('@')[0] || '';
  if (!localPart) {
    return 'Unassigned';
  }

  const normalized = localPart.replace(/[._-]+/g, ' ').trim();
  if (!normalized) {
    return 'Unassigned';
  }

  return normalized.replace(/\b\w/g, (token) => token.toUpperCase());
}

export const ProfileScreen: React.FC = () => {
  const { theme, mode } = useTheme();
  const { user, updateProfile, signOut, changePassword, activeOrgView } = useAuth();
  const { showToast } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;

  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [startupDriveView, setStartupDriveView] = useState<DesktopStartupDriveView>('drive');
  const [isStartupDriveViewLoading, setIsStartupDriveViewLoading] = useState(false);
  const [departmentAssignmentInvite, setDepartmentAssignmentInvite] =
    useState<CreateQrInviteResult | null>(null);
  const [isDepartmentQrLoading, setIsDepartmentQrLoading] = useState(false);
  const [isDepartmentQrRegenerating, setIsDepartmentQrRegenerating] = useState(false);
  const [profileDepartment, setProfileDepartment] = useState('');
  const [profileDepartmentHeadName, setProfileDepartmentHeadName] = useState('');
  const [profileDepartmentHeadEmail, setProfileDepartmentHeadEmail] = useState('');

  const isDepartmentHeadAccount = user?.orgRole === 'dept_head';
  const isDepartmentHead = isDepartmentHeadAccount && activeOrgView === 'dept_head';
  const canScanDepartmentHeadQr = (user?.orgRole === 'employee' || !user?.orgRole) && !isDepartmentHead;

  // Animation
  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.spring(slideUp, {
        toValue: 0,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  useEffect(() => {
    let isActive = true;

    if (!isDesktopWeb) {
      setIsStartupDriveViewLoading(false);
      setStartupDriveView('drive');
      return () => {
        isActive = false;
      };
    }

    setIsStartupDriveViewLoading(true);

    getDesktopStartupDriveViewPreference(user?.email)
      .then((value) => {
        if (isActive) {
          setStartupDriveView(value);
        }
      })
      .catch(() => {
        if (isActive) {
          setStartupDriveView('drive');
        }
      })
      .finally(() => {
        if (isActive) {
          setIsStartupDriveViewLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [isDesktopWeb, user?.email]);

  const loadDepartmentAssignmentQr = useCallback(
    async (regenerate: boolean = false) => {
      if (!isDepartmentHead) {
        setDepartmentAssignmentInvite(null);
        return;
      }

      if (regenerate) {
        setIsDepartmentQrRegenerating(true);
      } else {
        setIsDepartmentQrLoading(true);
      }

      try {
        const result = await getDepartmentHeadAssignmentQrInvite({ regenerate });
        setDepartmentAssignmentInvite(result);
      } catch (error: any) {
        showToast(
          error?.message || 'Failed to load department assignment QR invite',
          'error'
        );
      } finally {
        setIsDepartmentQrLoading(false);
        setIsDepartmentQrRegenerating(false);
      }
    },
    [isDepartmentHead, showToast]
  );

  useEffect(() => {
    if (!isDepartmentHead) {
      setDepartmentAssignmentInvite(null);
      setIsDepartmentQrLoading(false);
      setIsDepartmentQrRegenerating(false);
      return;
    }

    void loadDepartmentAssignmentQr(false);
  }, [isDepartmentHead, loadDepartmentAssignmentQr]);

  useEffect(() => {
    const normalizedEmail = user?.email?.trim().toLowerCase();
    if (!normalizedEmail) {
      setProfileDepartment('');
      setProfileDepartmentHeadName('');
      setProfileDepartmentHeadEmail('');
      return;
    }

    let isMounted = true;

    const loadProfileAssignment = async () => {
      try {
        const response = await dataFetch(`/users?email=${encodeURIComponent(normalizedEmail)}`);
        if (!response.ok) {
          return;
        }

        const users = (await response.json()) as DbUser[];
        const profile = users[0];
        if (!profile || !isMounted) {
          return;
        }

        const normalizedDepartment = profile.department?.trim() || '';
        let resolvedDepartmentHeadName = profile.departmentHeadName?.trim() || '';
        let resolvedDepartmentHeadEmail = profile.departmentHeadEmail?.trim().toLowerCase() || '';

        const resolveActiveHeadInDepartment = async (): Promise<DbUser | null> => {
          if (!normalizedDepartment) {
            return null;
          }

          const lookupResponse = await dataFetch(
            `/users?department=${encodeURIComponent(normalizedDepartment)}&_limit=200`
          );
          if (!lookupResponse.ok) {
            return null;
          }

          const payload = (await lookupResponse.json()) as DbUser[];
          return (
            payload.find((candidate) => {
              if (hasSuspendedAt(candidate.suspendedAt)) {
                return false;
              }

              const orgRole = normalizeOrgRoleValue(candidate.orgRole);
              if (orgRole === 'dept_head') {
                return true;
              }

              const roleValue = String(candidate.role || '').trim().toLowerCase();
              return roleValue === 'dept_head' || roleValue === 'head_admin';
            }) || null
          );
        };

        if (normalizedDepartment && profile.orgRole !== 'dept_head') {
          const activeHead = await resolveActiveHeadInDepartment();

          if (activeHead) {
            const activeHeadEmail = activeHead.email?.trim().toLowerCase() || '';
            const activeHeadName = activeHead.name?.trim() || fallbackNameFromEmail(activeHeadEmail);

            resolvedDepartmentHeadName = activeHeadName || resolvedDepartmentHeadName;
            resolvedDepartmentHeadEmail = activeHeadEmail || resolvedDepartmentHeadEmail;

            const profileId =
              profile.id !== undefined && profile.id !== null ? String(profile.id).trim() : '';
            if (profileId) {
              const currentHeadName = profile.departmentHeadName?.trim() || '';
              const currentHeadEmail = profile.departmentHeadEmail?.trim().toLowerCase() || '';
              const needsHeadNameSync = activeHeadName && currentHeadName !== activeHeadName;
              const needsHeadEmailSync = activeHeadEmail && currentHeadEmail !== activeHeadEmail;

              if (needsHeadNameSync || needsHeadEmailSync) {
                await dataFetch(`/users/${encodeURIComponent(profileId)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    departmentHeadName: activeHeadName,
                    departmentHeadEmail: activeHeadEmail,
                    departmentHeadUserId:
                      activeHead.id !== undefined && activeHead.id !== null
                        ? String(activeHead.id)
                        : undefined,
                    departmentHeadAssignedAt: new Date().toISOString(),
                  }),
                }).catch(() => undefined);
              }
            }
          }
        }

        if (!isMounted) {
          return;
        }

        setProfileDepartment(normalizedDepartment);
        setProfileDepartmentHeadName(resolvedDepartmentHeadName);
        setProfileDepartmentHeadEmail(resolvedDepartmentHeadEmail);
      } catch {
        // Keep existing in-memory values from auth context on transient failures.
      }
    };

    void loadProfileAssignment();

    return () => {
      isMounted = false;
    };
  }, [user?.email]);

  const handleSave = async () => {
    if (!name.trim()) {
      showToast('Please enter your name', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      await updateProfile({ name: name.trim() });
      showToast('Profile updated successfully', 'success');
      setIsEditing(false);
    } catch (error) {
      showToast('Failed to update profile', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSignOut = () => {
    setShowLogoutModal(true);
  };

  const handleConfirmSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
      setShowLogoutModal(false);
    }
  };

  const handleChangePassword = async (currentPassword: string, newPassword: string) => {
    try {
      await changePassword({ currentPassword, newPassword });
      showToast('Password changed successfully', 'success');
    } catch (error: any) {
      throw error; // Let the modal handle the error display
    }
  };

  const handleCopyDepartmentQrValue = useCallback(async () => {
    const value = departmentAssignmentInvite?.qrValue?.trim();
    if (!value) {
      showToast('Department assignment QR is not available yet', 'warning');
      return;
    }

    if (Platform.OS === 'web') {
      try {
        await navigator.clipboard.writeText(value);
        showToast('Copied to clipboard', 'success');
        return;
      } catch {
        // Fall back to info message below.
      }
    }

    showToast('Copy is only automatic on web right now', 'info');
  }, [departmentAssignmentInvite?.qrValue, showToast]);

  const handleChangePhoto = async () => {
    try {
      // Request permission to access the media library
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      
      if (status !== 'granted') {
        Alert.alert(
          'Permission Required',
          'Please allow access to your photo library to change your profile picture.',
          [{ text: 'OK' }]
        );
        return;
      }

      // Launch the image picker
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1], // Square aspect ratio for profile photos
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setIsUploadingPhoto(true);
        
        const selectedImage = result.assets[0];
        
        // Update profile with the new photo URI
        // In a real app, you would upload this to your server and get back a URL
        // For now, we'll use the local URI
        try {
          await updateProfile({ photoUrl: selectedImage.uri });
          showToast('Profile photo updated successfully', 'success');
        } catch (error) {
          showToast('Failed to update profile photo', 'error');
        } finally {
          setIsUploadingPhoto(false);
        }
      }
    } catch (error) {
      console.log('Error picking image:', error);
      showToast('Failed to open photo library', 'error');
    }
  };

  const getInitials = () => {
    if (!user?.name) return 'U';
    const names = user.name.split(' ');
    if (names.length >= 2) {
      return `${names[0][0]}${names[1][0]}`.toUpperCase();
    }
    return user.name[0].toUpperCase();
  };

  const appearanceLabel = mode === 'system' ? 'System' : mode === 'dark' ? 'Dark' : 'Light';
  const startupPageLabel = startupDriveView === 'home' ? 'Home' : 'My Drive';
  const profileDisplayName = user?.name || 'Google User';
  const profileDisplayEmail = user?.email || 'user@gmail.com';
  const roleLabel =
    user?.role === 'super_admin'
      ? 'Super Admin'
      : user?.orgRole === 'dept_head'
      ? 'Department Head'
      : user?.orgRole === 'bac_secretariat'
        ? 'BAC Secretariat'
      : user?.orgRole === 'admin' || user?.role === 'admin'
        ? 'Administrator'
        : 'Employee';
  const roleIcon: keyof typeof Ionicons.glyphMap =
    user?.role === 'super_admin'
      ? 'shield'
      : user?.orgRole === 'dept_head'
      ? 'people-outline'
      : user?.orgRole === 'bac_secretariat'
        ? 'briefcase-outline'
      : user?.orgRole === 'admin' || user?.role === 'admin'
        ? 'shield-checkmark-outline'
        : 'person-outline';
  const roleAccentColor =
    user?.role === 'super_admin'
      ? theme.colors.warning
      : user?.orgRole === 'dept_head'
      ? theme.colors.info
      : user?.orgRole === 'bac_secretariat'
        ? theme.colors.success
      : user?.orgRole === 'admin' || user?.role === 'admin'
        ? theme.colors.success
        : theme.colors.primary;
  const roleAccentSurface =
    user?.role === 'super_admin'
      ? theme.colors.warningLight
      : user?.orgRole === 'dept_head'
      ? theme.colors.infoLight
      : user?.orgRole === 'admin' || user?.role === 'admin'
        ? theme.colors.successLight
        : theme.colors.primaryLight;
  const departmentLabel = profileDepartment || 'Unassigned';
  const assignedDepartmentHeadLabel = isDepartmentHeadAccount
    ? 'You are the department head'
    : profileDepartmentHeadName ||
      (profileDepartmentHeadEmail ? fallbackNameFromEmail(profileDepartmentHeadEmail) : '') ||
      user?.departmentHeadName ||
      (user?.departmentHeadEmail ? fallbackNameFromEmail(user.departmentHeadEmail) : '') ||
      'Unassigned';

  const personalInformationSection = (
    <View
      style={[
        styles.section,
        isDesktopWeb && styles.desktopMainSection,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isDesktopWeb ? theme.colors.border : 'transparent',
        },
      ]}
    >
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Personal Information</Text>
        {!isEditing && (
          <Pressable onPress={() => setIsEditing(true)}>
            <Text style={[styles.editButton, { color: theme.colors.primary }]}>Edit</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.inputGroup}>
        <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Full Name</Text>
        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: isEditing ? theme.colors.inputBackground : theme.colors.surfaceElevated,
              borderColor: isEditing ? theme.colors.primary : theme.colors.border,
            },
          ]}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
            <Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <Circle cx="12" cy="7" r="4" />
          </Svg>
          <TextInput
            style={[styles.input, { color: theme.colors.text }]}
            value={name}
            onChangeText={setName}
            editable={isEditing}
            placeholder="Enter your name"
            placeholderTextColor={theme.colors.inputPlaceholder}
          />
        </View>
      </View>

      <View style={styles.inputGroup}>
        <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Email Address</Text>
        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
            <Path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
            <Path d="M22 6l-10 7L2 6" />
          </Svg>
          <TextInput
            style={[styles.input, { color: theme.colors.textSecondary }]}
            value={email}
            editable={false}
            placeholder="Email"
            placeholderTextColor={theme.colors.inputPlaceholder}
          />
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
            <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </Svg>
        </View>
        <Text style={[styles.helperText, { color: theme.colors.textTertiary }]}>Email cannot be changed</Text>
      </View>

      <View style={styles.inputGroup}>
        <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Role</Text>
        <View
          style={[
            styles.roleInfoBadge,
            {
              backgroundColor: roleAccentSurface,
              borderColor: roleAccentColor,
            },
          ]}
        >
          <Ionicons name={roleIcon} size={16} color={roleAccentColor} />
          <Text style={[styles.roleInfoText, { color: roleAccentColor }]}>{roleLabel}</Text>
        </View>
      </View>

      <View style={styles.inputGroup}>
        <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Department</Text>
        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Ionicons name="business-outline" size={19} color={theme.colors.textTertiary} />
          <Text style={[styles.staticInfoText, { color: theme.colors.text }]} numberOfLines={1}>
            {departmentLabel}
          </Text>
        </View>
      </View>

      <View style={styles.inputGroup}>
        <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Department Head</Text>
        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Ionicons name="person-outline" size={19} color={theme.colors.textTertiary} />
          <Text style={[styles.staticInfoText, { color: theme.colors.text }]} numberOfLines={1}>
            {assignedDepartmentHeadLabel}
          </Text>
        </View>
      </View>

      {isEditing && (
        <View style={styles.buttonRow}>
          <Pressable
            onPress={() => {
              setName(user?.name || '');
              setIsEditing(false);
            }}
            style={[styles.cancelButton, { borderColor: theme.colors.border }]}
          >
            <Text style={[styles.cancelButtonText, { color: theme.colors.text }]}>Cancel</Text>
          </Pressable>
          <Pressable
            onPress={handleSave}
            disabled={isSaving}
            style={[styles.saveButton, { backgroundColor: theme.colors.primary }]}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.saveButtonText}>Save Changes</Text>
            )}
          </Pressable>
        </View>
      )}
    </View>
  );

  const preferencesSection = (
    <View
      style={[
        styles.section,
        isDesktopWeb && styles.desktopMainSection,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isDesktopWeb ? theme.colors.border : 'transparent',
        },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Preferences & Storage</Text>

      <View style={[styles.preferenceSummaryRow, { borderBottomColor: theme.colors.divider }]}> 
        <Text style={[styles.preferenceSummaryLabel, { color: theme.colors.textSecondary }]}>Appearance</Text>
        <Text style={[styles.preferenceSummaryValue, { color: theme.colors.text }]}>{appearanceLabel}</Text>
      </View>

      {isDesktopWeb && (
        <View style={[styles.preferenceSummaryRow, { borderBottomColor: theme.colors.divider }]}> 
          <Text style={[styles.preferenceSummaryLabel, { color: theme.colors.textSecondary }]}>Startup page</Text>
          <Text style={[styles.preferenceSummaryValue, { color: theme.colors.text }]}>
            {isStartupDriveViewLoading ? 'Loading...' : startupPageLabel}
          </Text>
        </View>
      )}

      <Pressable
        onPress={() => navigation.navigate('Settings')}
        style={[styles.accountAction, { borderBottomColor: theme.colors.divider }]}
      >
        <Ionicons name="settings-outline" size={20} color={theme.colors.text} />
        <View style={styles.preferenceActionInfo}>
          <Text style={[styles.preferenceActionTitle, { color: theme.colors.text }]}>Open Settings</Text>
          <Text style={[styles.preferenceActionSubtitle, { color: theme.colors.textSecondary }]}> 
            Appearance, startup page, notifications, and storage overview
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
      </Pressable>

      <Pressable onPress={() => navigation.navigate('StorageCleanup')} style={styles.accountAction}>
        <Ionicons name="sparkles-outline" size={20} color={theme.colors.primary} />
        <View style={styles.preferenceActionInfo}>
          <Text style={[styles.preferenceActionTitle, { color: theme.colors.text }]}>Cleanup assistant</Text>
          <Text style={[styles.preferenceActionSubtitle, { color: theme.colors.textSecondary }]}> 
            Review large, old, and duplicate files quickly
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textTertiary} />
      </Pressable>
    </View>
  );

  const departmentAssignmentSection = isDepartmentHead ? (
    <View
      style={[
        styles.section,
        isDesktopWeb && styles.desktopMainSection,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isDesktopWeb ? theme.colors.border : 'transparent',
        },
      ]}
    >
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Department Assignment QR</Text>
        <Pressable
          onPress={() => void loadDepartmentAssignmentQr(true)}
          disabled={isDepartmentQrLoading || isDepartmentQrRegenerating}
          style={({ pressed }) => [
            styles.deptQrRegenerateButton,
            {
              borderColor: theme.colors.primary,
              opacity: pressed || isDepartmentQrLoading || isDepartmentQrRegenerating ? 0.78 : 1,
            },
          ]}
        >
          <Ionicons name="refresh-outline" size={14} color={theme.colors.primary} />
          <Text style={[styles.deptQrRegenerateText, { color: theme.colors.primary }]}>
            {isDepartmentQrRegenerating ? 'Regenerating...' : 'Regenerate'}
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.preferenceActionSubtitle, { color: theme.colors.textSecondary }]}> 
        Employees scan this QR to send a department assignment request for your approval.
      </Text>

      {isDepartmentQrLoading ? (
        <View style={styles.deptQrLoadingWrap}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
        </View>
      ) : departmentAssignmentInvite ? (
        <>
          <View
            style={[
              styles.deptQrCard,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceElevated,
              },
            ]}
          >
            <QRCode
              value={departmentAssignmentInvite.qrValue}
              size={isDesktopWeb ? 190 : 220}
              color={theme.colors.text}
              backgroundColor={theme.colors.surfaceElevated}
            />
          </View>

          <Text
            style={[styles.deptQrValue, { color: theme.colors.textSecondary }]}
            numberOfLines={1}
            ellipsizeMode="middle"
          >
            {departmentAssignmentInvite.qrValue}
          </Text>

          <Pressable
            onPress={() => void handleCopyDepartmentQrValue()}
            style={[styles.deptQrCopyButton, { borderColor: theme.colors.primary }]}
          >
            <Ionicons name="copy-outline" size={16} color={theme.colors.primary} />
            <Text style={[styles.deptQrCopyText, { color: theme.colors.primary }]}>Copy invite value</Text>
          </Pressable>
        </>
      ) : (
        <Text style={[styles.preferenceActionSubtitle, { color: theme.colors.textSecondary }]}> 
          Unable to load a department assignment QR invite right now.
        </Text>
      )}
    </View>
  ) : null;

  const employeeDepartmentScanSection = canScanDepartmentHeadQr ? (
    <View
      style={[
        styles.section,
        isDesktopWeb && styles.desktopMainSection,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isDesktopWeb ? theme.colors.border : 'transparent',
        },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Join a Department</Text>
      <Text style={[styles.preferenceActionSubtitle, { color: theme.colors.textSecondary }]}> 
        Department assignments are managed by BAC administrators and department heads.
      </Text>

      <View style={styles.assignmentSummaryWrap}>
        <Text style={[styles.assignedHeadText, { color: theme.colors.textSecondary }]}> 
          Department: {departmentLabel}
        </Text>
        <Text style={[styles.assignedHeadText, { color: theme.colors.textSecondary }]}> 
          Dept head: {assignedDepartmentHeadLabel}
        </Text>
      </View>

    </View>
  ) : null;

  const accountActionsSection = (
    <View style={[styles.section, { backgroundColor: theme.colors.surface }]}> 
      <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Account</Text>

      <Pressable
        onPress={() => setShowChangePasswordModal(true)}
        style={[styles.accountAction, { borderBottomColor: theme.colors.divider }]}
      >
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.text} strokeWidth={2}>
          <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </Svg>
        <Text style={[styles.accountActionText, { color: theme.colors.text }]}>Change Password</Text>
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
          <Path d="M9 18l6-6-6-6" />
        </Svg>
      </Pressable>

      <Pressable onPress={handleSignOut} style={styles.accountAction}>
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.danger} strokeWidth={2}>
          <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <Path d="M16 17l5-5-5-5" />
          <Path d="M21 12H9" />
        </Svg>
        <Text style={[styles.accountActionText, { color: theme.colors.danger }]}>Sign Out</Text>
      </Pressable>
    </View>
  );

  const desktopProfileCard = (
    <View
      style={[
        styles.section,
        styles.desktopSidebarCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <View style={[styles.avatarSection, styles.desktopAvatarSection]}>
        <View style={[styles.avatarLarge, { backgroundColor: theme.colors.primary }]}> 
          {user?.photoUrl ? (
            <Image source={{ uri: user.photoUrl }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarText}>{getInitials()}</Text>
          )}
          {isUploadingPhoto && (
            <View style={styles.avatarOverlay}>
              <ActivityIndicator size="large" color="#fff" />
            </View>
          )}
        </View>

        <Text style={[styles.desktopProfileName, { color: theme.colors.text }]} numberOfLines={1}>
          {profileDisplayName}
        </Text>
        <Text style={[styles.desktopProfileEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {profileDisplayEmail}
        </Text>

        <Pressable
          onPress={handleChangePhoto}
          disabled={isUploadingPhoto}
          style={[
            styles.changePhotoButton,
            styles.desktopChangePhotoButton,
            { borderColor: theme.colors.primary },
            isUploadingPhoto && { opacity: 0.5 },
          ]}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={theme.colors.primary} strokeWidth={2}>
            <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <Circle cx="12" cy="13" r="4" />
          </Svg>
          <Text style={[styles.changePhotoText, { color: theme.colors.primary }]}>
            {isUploadingPhoto ? 'Uploading...' : 'Change Photo'}
          </Text>
        </Pressable>
      </View>

      <View style={[styles.desktopMetaRow, { borderBottomColor: theme.colors.divider }]}> 
        <Text style={[styles.desktopMetaLabel, { color: theme.colors.textSecondary }]}>Appearance</Text>
        <Text style={[styles.desktopMetaValue, { color: theme.colors.text }]}>{appearanceLabel}</Text>
      </View>

      <View style={[styles.desktopMetaRow, { borderBottomColor: theme.colors.divider }]}> 
        <Text style={[styles.desktopMetaLabel, { color: theme.colors.textSecondary }]}>Startup page</Text>
        <Text style={[styles.desktopMetaValue, { color: theme.colors.text }]}>
          {isStartupDriveViewLoading ? 'Loading...' : startupPageLabel}
        </Text>
      </View>

      <Pressable
        onPress={() => setShowChangePasswordModal(true)}
        style={({ hovered, pressed }: any) => [
          styles.desktopQuickAction,
          { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated },
          hovered && { backgroundColor: theme.colors.cardHover },
          pressed && { opacity: 0.84 },
        ]}
      >
        <Ionicons name="shield-checkmark-outline" size={16} color={theme.colors.text} />
        <Text style={[styles.desktopQuickActionText, { color: theme.colors.text }]}>Change Password</Text>
      </Pressable>

      <Pressable
        onPress={handleSignOut}
        style={({ hovered, pressed }: any) => [
          styles.desktopSignOut,
          {
            borderColor: theme.colors.danger,
            backgroundColor: theme.colors.dangerLight,
          },
          hovered && { opacity: 0.9 },
          pressed && { opacity: 0.78 },
        ]}
      >
        <Ionicons name="log-out-outline" size={16} color={theme.colors.danger} />
        <Text style={[styles.desktopSignOutText, { color: theme.colors.danger }]}>Sign Out</Text>
      </Pressable>
    </View>
  );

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
        <View style={[styles.headerInner, isDesktopWeb && styles.desktopHeaderInner]}>
          <Pressable onPress={() => navigation.goBack()} style={styles.backButton}>
            <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={theme.colors.text} strokeWidth={2}>
              <Path d="M19 12H5M12 19l-7-7 7-7" />
            </Svg>
          </Pressable>

          <View style={[styles.headerTitleWrap, isDesktopWeb && styles.desktopHeaderTitleWrap]}>
            <Text style={[styles.headerTitle, isDesktopWeb && styles.desktopHeaderTitle, { color: theme.colors.text }]}>Profile</Text>
            {isDesktopWeb ? (
              <Text style={[styles.headerSubtitle, isDesktopWeb && styles.desktopHeaderSubtitle, { color: theme.colors.textSecondary }]}>Manage account details</Text>
            ) : null}
          </View>

          {!isDesktopWeb ? <View style={styles.headerSpacer} /> : null}
        </View>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktopWeb && styles.desktopScrollContent,
          { paddingBottom: insets.bottom + spacing.xxl },
        ]}
      >
        <Animated.View
          style={[
            {
              opacity: fadeIn,
              transform: [{ translateY: slideUp }],
            },
            isDesktopWeb && styles.desktopAnimatedContent,
          ]}
        >
          {isDesktopWeb ? (
            <View style={styles.desktopLayout}>
              <View style={styles.desktopSidebar}>{desktopProfileCard}</View>
              <View style={styles.desktopMain}>
                {employeeDepartmentScanSection}
                {personalInformationSection}
                {preferencesSection}
                {departmentAssignmentSection}
              </View>
            </View>
          ) : (
            <>
              <View style={styles.avatarSection}>
                <View style={[styles.avatarLarge, { backgroundColor: theme.colors.primary }]}> 
                  {user?.photoUrl ? (
                    <Image source={{ uri: user.photoUrl }} style={styles.avatarImage} />
                  ) : (
                    <Text style={styles.avatarText}>{getInitials()}</Text>
                  )}
                  {isUploadingPhoto && (
                    <View style={styles.avatarOverlay}>
                      <ActivityIndicator size="large" color="#fff" />
                    </View>
                  )}
                </View>
                <Pressable
                  onPress={handleChangePhoto}
                  disabled={isUploadingPhoto}
                  style={[
                    styles.changePhotoButton,
                    { borderColor: theme.colors.primary },
                    isUploadingPhoto && { opacity: 0.5 },
                  ]}
                >
                  <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={theme.colors.primary} strokeWidth={2}>
                    <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <Circle cx="12" cy="13" r="4" />
                  </Svg>
                  <Text style={[styles.changePhotoText, { color: theme.colors.primary }]}> 
                    {isUploadingPhoto ? 'Uploading...' : 'Change Photo'}
                  </Text>
                </Pressable>
              </View>

              {employeeDepartmentScanSection}
              {personalInformationSection}
              {preferencesSection}
              {departmentAssignmentSection}
              {accountActionsSection}
            </>
          )}
        </Animated.View>
      </ScrollView>

      {/* Change Password Modal */}
      <ChangePasswordModal
        visible={showChangePasswordModal}
        onClose={() => setShowChangePasswordModal(false)}
        onSubmit={handleChangePassword}
      />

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
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
  },
  desktopHeader: {
    paddingHorizontal: spacing.lg,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  desktopHeaderInner: {
    width: '100%',
  },
  backButton: {
    padding: spacing.sm,
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  desktopHeaderTitleWrap: {
    alignItems: 'flex-start',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  desktopHeaderTitle: {
    textAlign: 'left',
  },
  headerSubtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  desktopHeaderSubtitle: {
    textAlign: 'left',
  },
  headerSpacer: {
    width: 40,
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
  },
  desktopAnimatedContent: {
    width: '100%',
  },
  desktopLayout: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.lg,
  },
  desktopSidebar: {
    width: 320,
    flexShrink: 0,
  },
  desktopMain: {
    flex: 1,
    minWidth: 0,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  desktopAvatarSection: {
    marginBottom: spacing.lg,
  },
  avatarLarge: {
    width: 100,
    height: 100,
    borderRadius: 50,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    ...shadow.lg,
  },
  avatarImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  avatarOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 50,
  },
  avatarText: {
    fontSize: 36,
    fontWeight: '700',
    color: '#fff',
  },
  changePhotoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  desktopChangePhotoButton: {
    marginTop: spacing.sm,
  },
  changePhotoText: {
    fontSize: 14,
    fontWeight: '600',
  },
  section: {
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.lg,
    ...shadow.sm,
  },
  desktopMainSection: {
    borderWidth: 1,
  },
  desktopSidebarCard: {
    borderWidth: 1,
  },
  desktopProfileName: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  desktopProfileEmail: {
    marginTop: 2,
    fontSize: 13,
    textAlign: 'center',
  },
  desktopMetaRow: {
    minHeight: 38,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  desktopMetaLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  desktopMetaValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  desktopQuickAction: {
    marginTop: spacing.md,
    minHeight: 38,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  desktopQuickActionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  desktopSignOut: {
    marginTop: spacing.sm,
    minHeight: 38,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  desktopSignOutText: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  editButton: {
    fontSize: 14,
    fontWeight: '600',
  },
  inputGroup: {
    marginBottom: spacing.lg,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    height: 50,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
  },
  input: {
    flex: 1,
    fontSize: 15,
    marginLeft: spacing.sm,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  helperText: {
    fontSize: 12,
    marginTop: spacing.xs,
  },
  roleInfoBadge: {
    minHeight: 40,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  roleInfoText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  preferenceSummaryRow: {
    minHeight: 40,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  preferenceSummaryLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  preferenceSummaryValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  preferenceActionInfo: {
    flex: 1,
  },
  preferenceActionTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  preferenceActionSubtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  deptQrRegenerateButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  staticInfoText: {
    flex: 1,
    fontSize: 15,
    marginLeft: spacing.sm,
  },
  deptQrRegenerateText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deptQrLoadingWrap: {
    marginTop: spacing.md,
    alignItems: 'flex-start',
  },
  deptQrCard: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptQrValue: {
    marginTop: spacing.sm,
    fontSize: 12,
  },
  deptQrCopyButton: {
    marginTop: spacing.md,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: borderRadius.md,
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
  deptQrCopyText: {
    fontSize: 13,
    fontWeight: '700',
  },
  assignedHeadText: {
    fontSize: 12,
    fontWeight: '600',
  },
  assignmentSummaryWrap: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  employeeScanButton: {
    marginTop: spacing.md,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: borderRadius.md,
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
  employeeScanButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  cancelButton: {
    flex: 1,
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  saveButton: {
    flex: 1,
    height: 48,
    borderRadius: borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  accountAction: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
    gap: spacing.md,
  },
  accountActionText: {
    flex: 1,
    fontSize: 15,
  },
});

export default ProfileScreen;
