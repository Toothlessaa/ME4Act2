/**
 * Share Modal for FileFlow
 * Share one file/folder with email permissions
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Modal,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme, spacing, borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../theme';
import { useToast } from './Toast';
import type { Permission, ShareEntry } from '@/types/sharing';
import type { ShareModalProps } from '@/types/ui/ShareModalProps';
import {
  createInAppNotification,
  listInviteableUsers,
  shareAnyItem,
  type InviteableUser,
} from '../api/filesApi';
import { notificationService } from '../services/NotificationService';
import { getCurrentUser } from '../config/mockServer';

const PERMISSION_OPTIONS: Array<{ value: Permission; label: string; description: string }> = [
  { value: 'viewer', label: 'Viewer', description: 'Can view only' },
  { value: 'owner', label: 'Owner', description: 'Full access' },
];

function getPermissionLabel(permission: Permission): string {
  return PERMISSION_OPTIONS.find((option) => option.value === permission)?.label || 'Viewer';
}

function getNextPermission(permission: Permission): Permission {
  return permission === 'viewer' ? 'owner' : 'viewer';
}

export const ShareModal: React.FC<ShareModalProps> = ({
  visible,
  item,
  onClose,
  onShareComplete,
}) => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();

  const isDesktopWeb = Platform.OS === 'web' && viewportWidth >= 1024;
  const isCompactLayout = viewportWidth <= 390;
  const overlayHorizontalPadding = isCompactLayout ? spacing.sm : isDesktopWeb ? spacing.xl : spacing.lg;
  const maxModalHeight = Math.max(
    320,
    viewportHeight - insets.top - insets.bottom - spacing.sm * 2
  );

  const [email, setEmail] = useState('');
  const [selectedPermission, setSelectedPermission] = useState<Permission>('viewer');
  const [sharedWith, setSharedWith] = useState<ShareEntry[]>(item?.sharedWith || []);
  const [isSaving, setIsSaving] = useState(false);
  const [showPermissionPicker, setShowPermissionPicker] = useState(false);
  const [inviteOptions, setInviteOptions] = useState<InviteableUser[]>([]);
  const [isLoadingInviteOptions, setIsLoadingInviteOptions] = useState(false);

  const desktopModalHeight = sharedWith.length > 0 ? 650 : 540;
  const modalHeight = isDesktopWeb ? Math.min(maxModalHeight, desktopModalHeight) : maxModalHeight;
  const modalMaxWidth = isDesktopWeb ? 640 : 520;

  const inviteNamesByEmail = useMemo(() => {
    const map = new Map<string, string>();
    for (const candidate of inviteOptions) {
      map.set(candidate.email.toLowerCase(), candidate.name);
    }
    return map;
  }, [inviteOptions]);

  const sharedEmails = useMemo(
    () => new Set(sharedWith.map((entry) => entry.email.toLowerCase())),
    [sharedWith]
  );

  const filteredInviteOptions = useMemo(() => {
    const query = email.trim().toLowerCase();
    if (!query) {
      return [];
    }

    return inviteOptions
      .filter((candidate) => {
        const candidateEmail = candidate.email.toLowerCase();
        return (
          !sharedEmails.has(candidateEmail) &&
          (candidate.name.toLowerCase().includes(query) || candidateEmail.includes(query))
        );
      })
      .slice(0, 6);
  }, [email, inviteOptions, sharedEmails]);

  useEffect(() => {
    if (!item) {
      setSharedWith([]);
      return;
    }

    setSharedWith(item.sharedWith || []);
    setEmail('');
    setSelectedPermission('viewer');
    setShowPermissionPicker(false);
  }, [item]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    let isActive = true;
    setIsLoadingInviteOptions(true);

    void listInviteableUsers()
      .then((users) => {
        if (!isActive) {
          return;
        }

        const currentUserEmail = getCurrentUser().trim().toLowerCase();
        setInviteOptions(users.filter((candidate) => candidate.email !== currentUserEmail));
      })
      .catch(() => {
        if (isActive) {
          setInviteOptions([]);
        }
      })
      .finally(() => {
        if (isActive) {
          setIsLoadingInviteOptions(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [visible]);

  const validateEmail = (value: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(value);
  };

  const handleAddPerson = () => {
    const rawInput = email.trim();

    if (!rawInput) {
      showToast('Please enter an email address', 'warning');
      return;
    }

    const candidates = Array.from(
      new Set(
        rawInput
          .split(/[\n,;]+/)
          .map((entry) => entry.trim().toLowerCase())
          .filter(Boolean)
      )
    );

    const existingEmails = new Set(sharedWith.map((entry) => entry.email.toLowerCase()));
    const invalidEmails = candidates.filter((candidate) => !validateEmail(candidate));
    const duplicateEmails = candidates.filter((candidate) => existingEmails.has(candidate));
    const emailsToAdd = candidates.filter(
      (candidate) => validateEmail(candidate) && !existingEmails.has(candidate)
    );

    if (emailsToAdd.length === 0) {
      if (invalidEmails.length > 0) {
        showToast('Please enter a valid email address', 'warning');
        return;
      }

      if (duplicateEmails.length > 0) {
        showToast('Already shared with this person', 'warning');
        return;
      }

      showToast('Please enter an email address', 'warning');
      return;
    }

    setSharedWith((previous) => [
      ...previous,
      ...emailsToAdd.map((recipientEmail) => ({
        email: recipientEmail,
        permission: selectedPermission,
      })),
    ]);

    if (emailsToAdd.length > 1) {
      showToast(`${emailsToAdd.length} people added`, 'success');
    } else if (invalidEmails.length > 0 || duplicateEmails.length > 0) {
      showToast('Added with some entries skipped', 'info');
    }

    setEmail('');
    setSelectedPermission('viewer');
    setShowPermissionPicker(false);
  };

  const handleSelectInviteOption = (candidate: InviteableUser) => {
    const normalizedEmail = candidate.email.trim().toLowerCase();
    if (!validateEmail(normalizedEmail)) {
      return;
    }

    if (sharedWith.some((entry) => entry.email.toLowerCase() === normalizedEmail)) {
      showToast('Already shared with this person', 'warning');
      return;
    }

    setSharedWith((previous) => [
      ...previous,
      {
        email: normalizedEmail,
        permission: selectedPermission,
      },
    ]);

    setEmail('');
    setSelectedPermission('viewer');
    setShowPermissionPicker(false);
  };

  const handleRemovePerson = (emailToRemove: string) => {
    setSharedWith((previous) => previous.filter((entry) => entry.email !== emailToRemove));
  };

  const handleUpdatePermission = (targetEmail: string, permission: Permission) => {
    setSharedWith((previous) =>
      previous.map((entry) =>
        entry.email === targetEmail ? { ...entry, permission } : entry
      )
    );
  };

  const handleShare = async () => {
    if (!item) {
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const nextSharedWith = [...sharedWith];

    if (normalizedEmail) {
      if (!validateEmail(normalizedEmail)) {
        showToast('Please enter a valid email address', 'warning');
        return;
      }

      const existingShareIndex = nextSharedWith.findIndex(
        (entry) => entry.email.toLowerCase() === normalizedEmail
      );

      if (existingShareIndex >= 0) {
        nextSharedWith[existingShareIndex] = {
          ...nextSharedWith[existingShareIndex],
          permission: selectedPermission,
        };
      } else {
        nextSharedWith.push({
          email: normalizedEmail,
          permission: selectedPermission,
        });
      }
    }

    if (nextSharedWith.length === 0 && (item.sharedWith?.length || 0) === 0) {
      showToast('Enter an email before sharing', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      await shareAnyItem(item.id, nextSharedWith);

      const previousShareEmails = new Set(
        (item.sharedWith || []).map((entry) => entry.email.toLowerCase())
      );

      for (const share of nextSharedWith) {
        const shareEmail = share.email.toLowerCase();
        if (previousShareEmails.has(shareEmail)) {
          continue;
        }

        void createInAppNotification({
          recipientEmail: shareEmail,
          actorEmail: item.owner,
          type: 'item_shared',
          title: 'A file was shared with you',
          message: `"${item.name}" was shared with you as ${share.permission}.`,
          itemId: item.id,
          itemName: item.name,
        }).catch(() => undefined);
      }

      showToast(
        nextSharedWith.length > 0
          ? `Shared with ${nextSharedWith.length} ${nextSharedWith.length === 1 ? 'person' : 'people'}`
          : 'Sharing removed',
        'success'
      );

      onShareComplete();
      onClose();
    } catch {
      showToast('Failed to share item', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  if (!item) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={[
            styles.overlay,
            {
              paddingTop: insets.top + spacing.sm,
              paddingBottom: insets.bottom + spacing.sm,
              paddingHorizontal: overlayHorizontalPadding,
            },
          ]}
          onPress={onClose}
        >
          <Pressable
            style={[
              styles.modal,
              {
                backgroundColor: theme.colors.surface,
                height: modalHeight,
                maxWidth: modalMaxWidth,
              },
            ]}
            onPress={(event) => event.stopPropagation()}
          >
            <View
              style={[
                styles.header,
                isCompactLayout && styles.headerCompact,
                { borderBottomColor: theme.colors.divider },
              ]}
            > 
              <View style={styles.headerLeft}>
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={theme.colors.primary} strokeWidth={2}>
                  <Path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <Path d="M16 6l-4-4-4 4" />
                  <Path d="M12 2v13" />
                </Svg>
                <View style={styles.headerText}>
                  <Text style={[styles.title, { color: theme.colors.text }]}>Share</Text>
                  <View style={styles.subtitleRow}>
                    <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
                      {item.type === 'folder' ? 'Folder' : 'File'}
                    </Text>
                    <Text style={[styles.subtitleDivider, { color: theme.colors.textTertiary }]}>•</Text>
                    <Text
                      style={[styles.subtitleName, { color: theme.colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                  </View>
                </View>
              </View>

              <Pressable onPress={onClose} style={styles.closeButton}>
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textSecondary} strokeWidth={2}>
                  <Path d="M18 6L6 18M6 6l12 12" />
                </Svg>
              </Pressable>
            </View>

            <ScrollView
              style={styles.content}
              contentContainerStyle={styles.contentContainer}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              nestedScrollEnabled
            >
              <View style={[styles.section, isCompactLayout && styles.sectionCompact]}>
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Share with</Text>

                <View style={[styles.addPersonRow, isCompactLayout && styles.addPersonRowCompact]}>
                  <View
                    style={[
                      styles.emailInput,
                      {
                        backgroundColor: theme.colors.inputBackground,
                        borderColor: theme.colors.inputBorder,
                      },
                    ]}
                  >
                    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
                      <Path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                      <Path d="M22 6l-10 7L2 6" />
                    </Svg>
                    <TextInput
                      style={[styles.input, { color: theme.colors.text }]}
                      placeholder="Enter email address"
                      placeholderTextColor={theme.colors.inputPlaceholder}
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      onSubmitEditing={handleAddPerson}
                    />
                  </View>

                  <Pressable
                    onPress={() => setShowPermissionPicker((current) => !current)}
                    style={[
                      styles.permissionButton,
                      isCompactLayout && styles.permissionButtonCompact,
                      {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.permissionText, { color: theme.colors.text }]}> 
                      {getPermissionLabel(selectedPermission)}
                    </Text>
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textSecondary} strokeWidth={2}>
                      <Path d="M6 9l6 6 6-6" />
                    </Svg>
                  </Pressable>

                  {isDesktopWeb ? (
                    <Pressable
                      onPress={handleAddPerson}
                      style={[styles.addInlineButton, { backgroundColor: theme.colors.primary }]}
                    >
                      <Text style={styles.addInlineButtonText}>Add</Text>
                    </Pressable>
                  ) : null}
                </View>

                {showPermissionPicker && (
                  <View
                    style={[
                      styles.permissionPicker,
                      {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    {PERMISSION_OPTIONS.map((option) => (
                      <Pressable
                        key={option.value}
                        onPress={() => {
                          setSelectedPermission(option.value);
                          setShowPermissionPicker(false);
                        }}
                        style={[
                          styles.permissionOption,
                          selectedPermission === option.value && {
                            backgroundColor: theme.colors.primaryLight + '20',
                          },
                        ]}
                      >
                        <Text style={[styles.permissionOptionLabel, { color: theme.colors.text }]}>
                          {option.label}
                        </Text>
                        <Text style={[styles.permissionOptionDesc, { color: theme.colors.textSecondary }]}>
                          {option.description}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                {!showPermissionPicker && email.trim().length > 0 && (
                  <View
                    style={[
                      styles.inviteDropdown,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surfaceElevated,
                      },
                    ]}
                  >
                    {isLoadingInviteOptions ? (
                      <Text style={[styles.inviteDropdownHint, { color: theme.colors.textSecondary }]}>Loading users...</Text>
                    ) : filteredInviteOptions.length > 0 ? (
                      filteredInviteOptions.map((candidate, index) => (
                        <Pressable
                          key={candidate.email}
                          onPress={() => handleSelectInviteOption(candidate)}
                          style={({ pressed }) => [
                            styles.inviteOption,
                            {
                              borderBottomColor: theme.colors.border,
                              borderBottomWidth:
                                index === filteredInviteOptions.length - 1
                                  ? 0
                                  : StyleSheet.hairlineWidth,
                            },
                            pressed && { backgroundColor: theme.colors.cardHover },
                          ]}
                        >
                          <Text style={[styles.inviteOptionName, { color: theme.colors.text }]} numberOfLines={1}>
                            {candidate.name}
                          </Text>
                          <Text style={[styles.inviteOptionEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                            {candidate.email}
                          </Text>
                        </Pressable>
                      ))
                    ) : (
                      <Text style={[styles.inviteDropdownHint, { color: theme.colors.textSecondary }]}>No matching users</Text>
                    )}
                  </View>
                )}

                {!isDesktopWeb ? (
                  <Pressable onPress={handleAddPerson} style={[styles.addButton, { backgroundColor: theme.colors.primary }]}> 
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2}>
                      <Path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <Circle cx="8.5" cy="7" r="4" />
                      <Path d="M20 8v6M23 11h-6" />
                    </Svg>
                    <Text style={styles.addButtonText}>Add</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={[styles.section, isCompactLayout && styles.sectionCompact]}>
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>People with Access</Text>

                {sharedWith.length === 0 ? (
                  <View
                    style={[
                      styles.emptyState,
                      {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  > 
                    <Svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={1.5}>
                      <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <Circle cx="9" cy="7" r="4" />
                      <Path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </Svg>
                    <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}> 
                      Not shared with anyone yet
                    </Text>
                    <Text style={[styles.emptyHint, { color: theme.colors.textTertiary }]}>Add email addresses above to grant access</Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.peopleChipWrap}>
                      {sharedWith.map((share) => {
                        const permissionColor =
                          share.permission === 'owner' ? theme.colors.success : theme.colors.warning;
                        const label =
                          inviteNamesByEmail.get(share.email.toLowerCase()) ||
                          share.email.split('@')[0] ||
                          share.email;

                        return (
                          <View
                            key={share.email}
                            style={[
                              styles.peopleChip,
                              {
                                backgroundColor: permissionColor + '18',
                                borderColor: permissionColor + '55',
                              },
                            ]}
                          >
                            <View style={styles.peopleChipTextWrap}>
                              <Text style={[styles.peopleChipName, { color: theme.colors.text }]} numberOfLines={1}>
                                {label}
                              </Text>
                              <Text style={[styles.peopleChipEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                                {share.email}
                              </Text>
                            </View>

                            <Pressable
                              onPress={() =>
                                handleUpdatePermission(share.email, getNextPermission(share.permission))
                              }
                              style={[styles.peopleChipRole, { backgroundColor: permissionColor }]}
                            >
                              <Text style={styles.peopleChipRoleText}>
                                {getPermissionLabel(share.permission)}
                              </Text>
                            </Pressable>

                            <Pressable
                              onPress={() => handleRemovePerson(share.email)}
                              style={styles.peopleChipRemove}
                            >
                              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={theme.colors.danger} strokeWidth={2}>
                                <Path d="M18 6L6 18M6 6l12 12" />
                              </Svg>
                            </Pressable>
                          </View>
                        );
                      })}
                    </View>
                    <Text style={[styles.peopleChipHint, { color: theme.colors.textTertiary }]}> 
                      Tap role to switch access between viewer and owner
                    </Text>
                  </>
                )}
              </View>
            </ScrollView>

            <View
              style={[
                styles.footer,
                isCompactLayout && styles.footerCompact,
                isDesktopWeb && styles.footerDesktop,
                {
                  borderTopColor: theme.colors.divider,
                  paddingBottom:
                    Platform.OS === 'ios'
                      ? spacing.md + Math.min(insets.bottom, spacing.lg)
                      : undefined,
                },
              ]}
            > 
              <Pressable
                onPress={onClose}
                disabled={isSaving}
                style={[
                  styles.footerButton,
                  isCompactLayout && styles.footerButtonCompact,
                  isDesktopWeb && styles.footerButtonDesktop,
                  { borderColor: theme.colors.border },
                  isSaving && { opacity: 0.7 },
                ]}
              >
                <Text style={[styles.footerButtonText, { color: theme.colors.text }]}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={handleShare}
                disabled={isSaving}
                style={[
                  styles.footerButton,
                  isCompactLayout && styles.footerButtonCompact,
                  isDesktopWeb && styles.footerButtonDesktop,
                  styles.shareButton,
                  { backgroundColor: theme.colors.primary },
                  isSaving && { opacity: 0.7 },
                ]}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.shareButtonText}>Share</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  keyboardAvoiding: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modal: {
    width: '100%',
    maxWidth: 520,
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
    ...MODAL_SURFACE_SHADOW,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    borderBottomWidth: 1,
  },
  headerCompact: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  subtitleRow: {
    marginTop: 3,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  subtitleDivider: {
    marginHorizontal: 6,
    fontSize: 12,
  },
  subtitleName: {
    flex: 1,
    fontSize: 13,
  },
  closeButton: {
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
  content: {
    flex: 1,
    minHeight: 0,
  },
  contentContainer: {
    paddingBottom: spacing.sm,
  },
  section: {
    padding: spacing.lg,
  },
  sectionCompact: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  addPersonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  addPersonRowCompact: {
    flexDirection: 'column',
  },
  emailInput: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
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
  permissionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    gap: spacing.xs,
  },
  permissionButtonCompact: {
    justifyContent: 'space-between',
  },
  permissionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  permissionPicker: {
    marginBottom: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  permissionOption: {
    padding: spacing.md,
  },
  permissionOptionLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  permissionOptionDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  inviteDropdown: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    maxHeight: 220,
    overflow: 'hidden',
  },
  inviteDropdownHint: {
    fontSize: 13,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  inviteOption: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  inviteOptionName: {
    fontSize: 14,
    fontWeight: '500',
  },
  inviteOptionEmail: {
    fontSize: 12,
    marginTop: 2,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: borderRadius.md,
    gap: spacing.sm,
  },
  addInlineButton: {
    minWidth: 92,
    height: 48,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  addInlineButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  addButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    padding: spacing.xl,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  emptyText: {
    marginTop: spacing.md,
    fontSize: 14,
  },
  emptyHint: {
    marginTop: spacing.xs,
    fontSize: 12,
  },
  peopleChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  peopleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    maxWidth: '100%',
  },
  peopleChipTextWrap: {
    minWidth: 0,
    maxWidth: 210,
    marginRight: spacing.sm,
  },
  peopleChipName: {
    fontSize: 13,
    fontWeight: '600',
  },
  peopleChipEmail: {
    fontSize: 11,
    marginTop: 1,
  },
  peopleChipRole: {
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  peopleChipRoleText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  peopleChipRemove: {
    marginLeft: spacing.xs,
    padding: spacing.xs,
  },
  peopleChipHint: {
    fontSize: 11,
    marginTop: spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    padding: spacing.lg,
    borderTopWidth: 1,
    gap: spacing.md,
  },
  footerCompact: {
    flexDirection: 'column',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  footerDesktop: {
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  footerButton: {
    flex: 1,
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerButtonCompact: {
    flex: 0,
    width: '100%',
  },
  footerButtonDesktop: {
    flex: 0,
    minWidth: 132,
    height: 44,
    paddingHorizontal: spacing.md,
  },
  footerButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  shareButton: {
    borderWidth: 0,
  },
  shareButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});

export default ShareModal;
