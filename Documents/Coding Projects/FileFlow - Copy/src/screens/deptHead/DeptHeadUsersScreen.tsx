import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW, shadow, spacing, useTheme } from '../../theme';
import { useAuth } from '../../context/AuthContext';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import { useToast } from '../../components/Toast';
import {
  getAnyItemDetails,
} from '../../api/filesApi';
import {
  getAdminDashboardData,
  setDeptHeadManagedUserDelegatedPermissions,
  type AdminDashboardData,
  type AdminUser,
  type AdminUserInsight,
} from '../../api/adminApi';
import type { DeptHeadAccessMode } from '@/types/auth';

const DEPT_HEAD_REQUEST_POLL_INTERVAL_MS = 3000;

const formatDate = (value?: string): string => {
  if (!value) {
    return 'Unknown';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown';
  }

  return parsed.toLocaleDateString();
};

const formatDateTime = (value?: string): string => {
  if (!value) {
    return 'Unknown';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown';
  }

  return parsed.toLocaleString();
};

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const decimals = value >= 10 || unitIndex === 0 ? 0 : 1;
  return `${value.toFixed(decimals)} ${units[unitIndex]}`;
};

const getInitials = (value?: string): string => {
  if (!value) {
    return 'U';
  }

  const tokens = value.trim().split(' ').filter(Boolean);
  if (tokens.length >= 2) {
    return `${tokens[0][0]}${tokens[1][0]}`.toUpperCase();
  }

  return tokens[0]?.slice(0, 2).toUpperCase() || 'U';
};

const hasSuspendedAt = (value?: string | null): boolean => {
  return typeof value === 'string' && value.trim().length > 0;
};

const resolveDeptHeadAccessModeLabel = (value?: DeptHeadAccessMode): string => {
  return value === 'uploader' ? 'Uploader' : 'View';
};

type DelegatedPermissionDraft = {
  deptHeadAccessMode: DeptHeadAccessMode;
  deptHeadCanRename: boolean;
  deptHeadCanDelete: boolean;
};

const normalizeDelegatedPermissionDraft = (input: Partial<DelegatedPermissionDraft>): DelegatedPermissionDraft => {
  const deptHeadAccessMode = input.deptHeadAccessMode === 'uploader' ? 'uploader' : 'view_only';
  let deptHeadCanRename = input.deptHeadCanRename === true;
  let deptHeadCanDelete = input.deptHeadCanDelete === true;

  if (deptHeadAccessMode !== 'uploader') {
    deptHeadCanRename = false;
    deptHeadCanDelete = false;
  }

  if (deptHeadCanDelete) {
    deptHeadCanRename = true;
  }

  if (!deptHeadCanRename) {
    deptHeadCanDelete = false;
  }

  return {
    deptHeadAccessMode,
    deptHeadCanRename,
    deptHeadCanDelete,
  };
};

const getDelegatedPermissionSummary = (input: Partial<DelegatedPermissionDraft>): string => {
  const normalized = normalizeDelegatedPermissionDraft(input);
  if (normalized.deptHeadAccessMode !== 'uploader') {
    return 'Can view files only.';
  }

  if (normalized.deptHeadCanDelete) {
    return 'Can upload, rename, delete, and restore files.';
  }

  if (normalized.deptHeadCanRename) {
    return 'Can upload and rename files, but cannot delete or restore them.';
  }

  return 'Can upload files, but cannot rename, delete, or restore them.';
};

const isDelegatableAssignedUser = (candidate?: Pick<AdminUser, 'role' | 'orgRole'> | null): boolean => {
  if (!candidate) {
    return false;
  }

  return candidate.role === 'user' && (!candidate.orgRole || candidate.orgRole === 'employee');
};

export const DeptHeadUsersScreen: React.FC = () => {
  const { theme } = useTheme();
  const { user, activeOrgView } = useAuth();
  const { showToast } = useToast();
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const silentPollInFlightRef = useRef(false);

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectedUserId, setInspectedUserId] = useState<string | null>(null);
  const [previewingFileId, setPreviewingFileId] = useState<string | null>(null);
  const [accessModeUserId, setAccessModeUserId] = useState<string | null>(null);
  const [delegatedPermissionDraft, setDelegatedPermissionDraft] = useState<DelegatedPermissionDraft>({
    deptHeadAccessMode: 'view_only',
    deptHeadCanRename: false,
    deptHeadCanDelete: false,
  });

  const isDeptHeadAccount = user?.orgRole === 'dept_head';
  const isDeptHeadView = isDeptHeadAccount && activeOrgView === 'dept_head';
  const isWideLayout = width >= 1024;

  const loadWorkspace = useCallback(
    async (isPullRefresh: boolean) => {
      if (!isDeptHeadView) {
        setIsLoading(false);
        setIsRefreshing(false);
        setDashboard(null);
        return;
      }

      if (isPullRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const payload = await getAdminDashboardData();

        setDashboard(payload);
        setInspectedUserId((previous) => {
          const nextInspectedId = previous?.trim();
          if (!nextInspectedId) {
            return previous;
          }

          const exists = payload.users.some((candidate) => candidate.id === nextInspectedId);
          return exists ? previous : null;
        });
      } catch (error: any) {
        showToast(error?.message || 'Failed to load department workspace', 'error');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isDeptHeadView, showToast]
  );

  useFocusEffect(
    useCallback(() => {
      void loadWorkspace(false);
    }, [loadWorkspace])
  );

  const refreshWorkspaceSilently = useCallback(async () => {
    if (!isDeptHeadView || silentPollInFlightRef.current) {
      return;
    }

    silentPollInFlightRef.current = true;

    try {
      const payload = await getAdminDashboardData();

      setDashboard(payload);
      setInspectedUserId((previous) => {
        const nextInspectedId = previous?.trim();
        if (!nextInspectedId) {
          return previous;
        }

        const exists = payload.users.some((candidate) => candidate.id === nextInspectedId);
        return exists ? previous : null;
      });
    } catch {
      // Avoid noisy errors during automatic background polling.
    } finally {
      silentPollInFlightRef.current = false;
    }
  }, [isDeptHeadView]);

  useEffect(() => {
    if (!isFocused || !isDeptHeadView) {
      return;
    }

    const intervalId = setInterval(() => {
      void refreshWorkspaceSilently();
    }, DEPT_HEAD_REQUEST_POLL_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [isDeptHeadView, isFocused, refreshWorkspaceSilently]);

  const currentHeadUser = useMemo(() => {
    if (!dashboard || !user?.email) {
      return null;
    }

    const currentEmail = user.email.trim().toLowerCase();
    return (
      dashboard.users.find((candidate) => candidate.email.trim().toLowerCase() === currentEmail) || null
    );
  }, [dashboard, user?.email]);

  const assignedUsers = useMemo(() => {
    if (!dashboard || !user?.email) {
      return [];
    }

    const currentEmail = user.email.trim().toLowerCase();
    const currentHeadId = currentHeadUser?.id;

    return dashboard.users
      .filter((candidate) => {
        if (candidate.role === 'admin' || candidate.role === 'super_admin' || candidate.orgRole === 'dept_head') {
          return false;
        }

        const assignedHeadId = String(candidate.departmentHeadUserId || '').trim();
        const assignedHeadEmail = candidate.departmentHeadEmail?.trim().toLowerCase();

        if (currentHeadId && assignedHeadId === currentHeadId) {
          return true;
        }

        return Boolean(currentEmail && assignedHeadEmail === currentEmail);
      })
      .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
  }, [currentHeadUser?.id, dashboard, user?.email]);

  const filteredAssignedUsers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return assignedUsers;
    }

    return assignedUsers.filter((candidate) => {
      return (
        candidate.name.toLowerCase().includes(query) ||
        candidate.email.toLowerCase().includes(query) ||
        (candidate.department || '').toLowerCase().includes(query)
      );
    });
  }, [assignedUsers, searchQuery]);

  const suspendedAssignedCount = useMemo(() => {
    return assignedUsers.filter((candidate) => hasSuspendedAt(candidate.suspendedAt)).length;
  }, [assignedUsers]);

  const inspectedUser = useMemo(() => {
    if (!dashboard) {
      return null;
    }

    if (inspectedUserId) {
      const explicit = dashboard.users.find((candidate) => candidate.id === inspectedUserId);
      if (explicit) {
        return explicit;
      }
    }

    return filteredAssignedUsers[0] || assignedUsers[0] || null;
  }, [assignedUsers, dashboard, filteredAssignedUsers, inspectedUserId]);

  const inspectedUserInsight = useMemo<AdminUserInsight | null>(() => {
    if (!dashboard || !inspectedUser) {
      return null;
    }

    return dashboard.userInsights[inspectedUser.id] || null;
  }, [dashboard, inspectedUser]);

  const assignedUserIds = useMemo(() => {
    return new Set(assignedUsers.map((candidate) => candidate.id));
  }, [assignedUsers]);

  const canManageInspectedUserAccess = Boolean(
    inspectedUser && assignedUserIds.has(inspectedUser.id) && isDelegatableAssignedUser(inspectedUser)
  );
  const inspectedUserAccess = useMemo<DelegatedPermissionDraft>(() => {
    return normalizeDelegatedPermissionDraft({
      deptHeadAccessMode: inspectedUser?.deptHeadAccessMode,
      deptHeadCanRename: inspectedUser?.deptHeadCanRename,
      deptHeadCanDelete: inspectedUser?.deptHeadCanDelete,
    });
  }, [inspectedUser?.deptHeadAccessMode, inspectedUser?.deptHeadCanDelete, inspectedUser?.deptHeadCanRename]);
  const inspectedUserAccessMode = inspectedUserAccess.deptHeadAccessMode;
  const hasDelegatedPermissionChanges =
    delegatedPermissionDraft.deptHeadAccessMode !== inspectedUserAccess.deptHeadAccessMode ||
    delegatedPermissionDraft.deptHeadCanRename !== inspectedUserAccess.deptHeadCanRename ||
    delegatedPermissionDraft.deptHeadCanDelete !== inspectedUserAccess.deptHeadCanDelete;

  const isInspectedUserSuspended = useMemo(() => {
    return hasSuspendedAt(inspectedUser?.suspendedAt);
  }, [inspectedUser?.suspendedAt]);

  useEffect(() => {
    setDelegatedPermissionDraft(inspectedUserAccess);
  }, [inspectedUserAccess]);

  const handlePreviewOwnedFile = useCallback(
    async (fileId: string) => {
      const normalizedFileId = fileId.trim();
      if (!normalizedFileId) {
        return;
      }

      setPreviewingFileId(normalizedFileId);
      try {
        const item = await getAnyItemDetails(normalizedFileId);
        const parentNavigation = navigation.getParent?.();
        const rootNavigation = parentNavigation?.getParent?.() || parentNavigation || navigation;
        rootNavigation.navigate('FilePreview', { item });
      } catch {
        showToast('Unable to open file preview for this item.', 'warning');
      } finally {
        setPreviewingFileId((current) => (current === normalizedFileId ? null : current));
      }
    },
    [navigation, showToast]
  );

  const handleSaveDelegatedPermissions = useCallback(async () => {
      if (!inspectedUser || !canManageInspectedUserAccess || accessModeUserId) {
        return false;
      }

      setAccessModeUserId(inspectedUser.id);
      try {
        await setDeptHeadManagedUserDelegatedPermissions(inspectedUser.id, delegatedPermissionDraft, user?.email);
        showToast(`${inspectedUser.name} now has ${getDelegatedPermissionSummary(delegatedPermissionDraft).toLowerCase()}`, 'success');
        await loadWorkspace(true);
        return true;
      } catch (error: any) {
        showToast(error?.message || 'Failed to update delegated access', 'error');
        return false;
      } finally {
        setAccessModeUserId((current) => (current === inspectedUser.id ? null : current));
      }
    },
    [accessModeUserId, canManageInspectedUserAccess, delegatedPermissionDraft, inspectedUser, loadWorkspace, showToast, user?.email]
  );

  const setDelegatedAccessMode = useCallback((accessMode: DeptHeadAccessMode) => {
    setDelegatedPermissionDraft((current) =>
      normalizeDelegatedPermissionDraft({
        ...current,
        deptHeadAccessMode: accessMode,
      })
    );
  }, []);

  const setDelegatedRenameAccess = useCallback((canRename: boolean) => {
    setDelegatedPermissionDraft((current) =>
      normalizeDelegatedPermissionDraft({
        ...current,
        deptHeadCanRename: canRename,
      })
    );
  }, []);

  const setDelegatedDeleteAccess = useCallback((canDelete: boolean) => {
    setDelegatedPermissionDraft((current) =>
      normalizeDelegatedPermissionDraft({
        ...current,
        deptHeadCanDelete: canDelete,
      })
    );
  }, []);

  if (!isDeptHeadAccount) {
    return (
      <View style={[styles.blockedWrap, { backgroundColor: theme.colors.background }]}> 
        <View style={[styles.blockedCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
          <Ionicons name="lock-closed-outline" size={24} color={theme.colors.warning} />
          <Text style={[styles.blockedTitle, { color: theme.colors.text }]}>Department workspace unavailable</Text>
          <Text style={[styles.blockedText, { color: theme.colors.textSecondary }]}>This account is not a department head.</Text>
        </View>
      </View>
    );
  }

  if (!isDeptHeadView) {
    return (
      <View style={[styles.blockedWrap, { backgroundColor: theme.colors.background }]}> 
        <View style={[styles.blockedCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
          <Ionicons name="swap-horizontal-outline" size={24} color={theme.colors.info} />
          <Text style={[styles.blockedTitle, { color: theme.colors.text }]}>Employee view is active</Text>
          <Text style={[styles.blockedText, { color: theme.colors.textSecondary }]}>Use the view dropdown at the top to switch back to Department Head mode.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}> 
      <ScrollView
        style={styles.content}
        contentContainerStyle={{
          paddingTop: insets.top + spacing.md,
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.lg,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadWorkspace(true)}
            tintColor={theme.colors.primary}
          />
        }
      >
        <View style={styles.headerWrap}>
          <Text style={[styles.title, { color: theme.colors.text }]}>Department Team Workspace</Text>
          <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Monitor users currently under your department and manage delegated access.</Text>
        </View>

        <View style={styles.metricRow}>
          <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
            <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Assigned users</Text>
            <Text style={[styles.metricValue, { color: theme.colors.success }]}>{assignedUsers.length}</Text>
            <Text style={[styles.metricCaption, { color: suspendedAssignedCount > 0 ? theme.colors.danger : theme.colors.textSecondary }]}> 
              {suspendedAssignedCount > 0
                ? `${suspendedAssignedCount} suspended account${suspendedAssignedCount === 1 ? '' : 's'}`
                : 'No suspended accounts'}
            </Text>
          </View>
        </View>

        {isLoading ? (
          <View style={[styles.loadingWrap, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
            <LoadingSkeleton variant="panel" count={5} style={styles.loadingSkeletonInset} />
          </View>
        ) : (
          <View style={[styles.mainLayout, isWideLayout && styles.mainLayoutWide]}>
            <View style={[styles.primaryColumn, isWideLayout && styles.primaryColumnWide]}>
              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
                <View style={styles.cardHeader}>
                  <Text style={[styles.cardTitle, { color: theme.colors.text }]}>Assigned users</Text>
                  <Text style={[styles.cardHint, { color: theme.colors.textSecondary }]}>Users currently under your department scope.</Text>
                </View>

                <View style={[styles.searchWrap, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder }]}> 
                  <Ionicons name="search-outline" size={16} color={theme.colors.textTertiary} />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search by name, email, or department"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                    style={[styles.searchInput, { color: theme.colors.text }]}
                  />
                </View>

                {filteredAssignedUsers.length === 0 ? (
                  <View style={styles.emptyWrap}>
                    <Ionicons name="people-outline" size={20} color={theme.colors.textTertiary} />
                    <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No assigned users found.</Text>
                  </View>
                ) : (
                  filteredAssignedUsers.map((assignedUser) => {
                    const isSelected = inspectedUser?.id === assignedUser.id;
                    const isSuspended = hasSuspendedAt(assignedUser.suspendedAt);
                    const canManageAssignedUserAccess = isDelegatableAssignedUser(assignedUser);

                    return (
                      <Pressable
                        key={assignedUser.id}
                        onPress={() => setInspectedUserId(assignedUser.id)}
                        style={[
                          styles.assignedRow,
                          {
                            borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                            backgroundColor: isSelected
                              ? theme.colors.primaryLight + '22'
                              : isSuspended
                                ? theme.colors.dangerLight
                                : theme.colors.surfaceElevated,
                          },
                        ]}
                      >
                        <View style={[styles.avatar, { backgroundColor: theme.colors.primaryLight }]}>
                          <Text style={[styles.avatarText, { color: theme.colors.primary }]}>{getInitials(assignedUser.name)}</Text>
                        </View>
                        <View style={styles.assignedRowMain}>
                          <View style={styles.requestMeta}>
                            <View style={styles.assignedNameRow}>
                              <Text style={[styles.requestName, { color: theme.colors.text }]}>{assignedUser.name}</Text>
                              <View
                                style={[
                                  styles.statusBadge,
                                  {
                                    backgroundColor:
                                      assignedUser.deptHeadAccessMode === 'uploader'
                                        ? theme.colors.successLight
                                        : theme.colors.surface,
                                    borderColor:
                                      assignedUser.deptHeadAccessMode === 'uploader'
                                        ? theme.colors.success
                                        : theme.colors.border,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name={assignedUser.deptHeadAccessMode === 'uploader' ? 'cloud-upload-outline' : 'eye-outline'}
                                  size={11}
                                  color={
                                    assignedUser.deptHeadAccessMode === 'uploader'
                                      ? theme.colors.success
                                      : theme.colors.textSecondary
                                  }
                                />
                                <Text
                                  style={[
                                    styles.statusBadgeText,
                                    {
                                      color:
                                        assignedUser.deptHeadAccessMode === 'uploader'
                                          ? theme.colors.success
                                          : theme.colors.textSecondary,
                                    },
                                  ]}
                                >
                                  {resolveDeptHeadAccessModeLabel(assignedUser.deptHeadAccessMode)}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.statusBadge,
                                  {
                                    backgroundColor: assignedUser.deptHeadCanRename ? theme.colors.infoLight : theme.colors.surface,
                                    borderColor: assignedUser.deptHeadCanRename ? theme.colors.info : theme.colors.border,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name="create-outline"
                                  size={11}
                                  color={assignedUser.deptHeadCanRename ? theme.colors.info : theme.colors.textSecondary}
                                />
                                <Text
                                  style={[
                                    styles.statusBadgeText,
                                    {
                                      color: assignedUser.deptHeadCanRename ? theme.colors.info : theme.colors.textSecondary,
                                    },
                                  ]}
                                >
                                  {assignedUser.deptHeadCanRename ? 'Rename' : 'No rename'}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.statusBadge,
                                  {
                                    backgroundColor: assignedUser.deptHeadCanDelete ? theme.colors.warningLight : theme.colors.surface,
                                    borderColor: assignedUser.deptHeadCanDelete ? theme.colors.warning : theme.colors.border,
                                  },
                                ]}
                              >
                                <Ionicons
                                  name="trash-outline"
                                  size={11}
                                  color={assignedUser.deptHeadCanDelete ? theme.colors.warning : theme.colors.textSecondary}
                                />
                                <Text
                                  style={[
                                    styles.statusBadgeText,
                                    {
                                      color: assignedUser.deptHeadCanDelete ? theme.colors.warning : theme.colors.textSecondary,
                                    },
                                  ]}
                                >
                                  {assignedUser.deptHeadCanDelete ? 'Delete' : 'No delete'}
                                </Text>
                              </View>
                              {isSuspended ? (
                                <View style={[styles.statusBadge, { backgroundColor: theme.colors.dangerLight, borderColor: theme.colors.danger }]}> 
                                  <Ionicons name="ban-outline" size={11} color={theme.colors.danger} />
                                <Text style={[styles.statusBadgeText, { color: theme.colors.danger }]}>Suspended</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={[styles.requestEmail, { color: theme.colors.textSecondary }]}>{assignedUser.email}</Text>
                          <Text style={[styles.requestTime, { color: theme.colors.textTertiary }]}> 
                            Department: {assignedUser.department?.trim() || 'Unassigned'}
                            {isSuspended ? ' - Suspended account' : ''}
                          </Text>
                        </View>
                        </View>
                        <View style={styles.assignedRowActions}>
                          {canManageAssignedUserAccess ? (
                            <Pressable
                              onPress={() => setInspectedUserId(assignedUser.id)}
                              style={[
                                styles.manageAccessButton,
                                {
                                  borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                                  backgroundColor: isSelected ? theme.colors.primaryLight : theme.colors.surface,
                                },
                              ]}
                            >
                              <Ionicons name="options-outline" size={14} color={theme.colors.primary} />
                              <Text style={[styles.manageAccessButtonText, { color: theme.colors.text }]}>Edit access</Text>
                            </Pressable>
                          ) : (
                            <View
                              style={[
                                styles.accessModeBadge,
                                {
                                  borderColor: theme.colors.border,
                                  backgroundColor: theme.colors.surface,
                                },
                              ]}
                            >
                              <Ionicons name="shield-checkmark-outline" size={13} color={theme.colors.textSecondary} />
                              <Text style={[styles.accessModeBadgeText, { color: theme.colors.textSecondary }]}>Org role</Text>
                            </View>
                          )}
                          <Ionicons name="chevron-forward" size={18} color={theme.colors.textTertiary} />
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </View>
            </View>

            <View style={[styles.inspectorColumn, isWideLayout && styles.inspectorColumnWide]}>
              <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
                <View style={styles.cardHeader}>
                  <Text style={[styles.cardTitle, { color: theme.colors.text }]}>User inspector</Text>
                  <Text style={[styles.cardHint, { color: theme.colors.textSecondary }]}>Review profile and recent activity before decision.</Text>
                </View>

                {inspectedUser ? (
                  <>
                    <View style={styles.inspectorIdentity}>
                      <View style={[styles.inspectorAvatar, { backgroundColor: theme.colors.primaryLight }]}> 
                        <Text style={[styles.inspectorAvatarText, { color: theme.colors.primary }]}>{getInitials(inspectedUser.name)}</Text>
                      </View>
                      <View style={styles.inspectorMeta}>
                        <View style={styles.inspectorNameRow}>
                          <Text style={[styles.inspectorName, { color: theme.colors.text }]}>{inspectedUser.name}</Text>
                          {isInspectedUserSuspended ? (
                            <View style={[styles.statusBadge, { backgroundColor: theme.colors.dangerLight, borderColor: theme.colors.danger }]}> 
                              <Ionicons name="ban-outline" size={11} color={theme.colors.danger} />
                              <Text style={[styles.statusBadgeText, { color: theme.colors.danger }]}>Suspended</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={[styles.inspectorEmail, { color: theme.colors.textSecondary }]}>{inspectedUser.email}</Text>
                        <Text style={[styles.inspectorSubtext, { color: theme.colors.textTertiary }]}>Joined {formatDate(inspectedUser.createdAt)}</Text>
                        <Text style={[styles.inspectorSubtext, { color: theme.colors.textSecondary }]}> 
                          {canManageInspectedUserAccess
                            ? `Department access: ${resolveDeptHeadAccessModeLabel(inspectedUserAccessMode)}`
                            : `Organization role: ${inspectedUser.orgRole || 'employee'}`}
                        </Text>
                        {isInspectedUserSuspended ? (
                          <Text style={[styles.suspendedNote, { color: theme.colors.danger }]}>This account is currently suspended by admin. Upload and write actions are blocked.</Text>
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.statGrid}>
                      <View style={[styles.statCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                        <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>Files owned</Text>
                        <Text style={[styles.statValue, { color: theme.colors.text }]}>{inspectedUserInsight?.filesOwnedCount ?? 0}</Text>
                      </View>
                      <View style={[styles.statCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                        <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>Folders owned</Text>
                        <Text style={[styles.statValue, { color: theme.colors.text }]}>{inspectedUserInsight?.foldersOwnedCount ?? 0}</Text>
                      </View>
                      <View style={[styles.statCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                        <Text style={[styles.statLabel, { color: theme.colors.textSecondary }]}>Storage owned</Text>
                        <Text style={[styles.statValue, { color: theme.colors.text }]}>{formatBytes(inspectedUserInsight?.totalOwnedBytes ?? 0)}</Text>
                      </View>
                    </View>

                    {canManageInspectedUserAccess ? (
                      <View
                        style={[
                          styles.accessSummaryCard,
                          {
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surfaceElevated,
                          },
                        ]}
                      >
                        <View style={styles.accessSummaryHeader}>
                          <View style={styles.accessSummaryTextWrap}>
                            <Text style={[styles.activityTitle, { color: theme.colors.text }]}>Delegated archive access</Text>
                            <Text style={[styles.permissionHint, { color: theme.colors.textSecondary }]}>Choose the pills below to control upload, rename, and delete access, then save the change.</Text>
                          </View>
                        </View>

                        <View style={styles.permissionSection}>
                          <Text style={[styles.permissionSectionTitle, { color: theme.colors.text }]}>Access</Text>
                          <View style={styles.permissionPillGroup}>
                            <Pressable
                              onPress={() => setDelegatedAccessMode('view_only')}
                              disabled={Boolean(accessModeUserId)}
                              style={[
                                styles.permissionPill,
                                {
                                  borderColor:
                                    delegatedPermissionDraft.deptHeadAccessMode === 'view_only'
                                      ? theme.colors.primary
                                      : theme.colors.border,
                                  backgroundColor:
                                    delegatedPermissionDraft.deptHeadAccessMode === 'view_only'
                                      ? theme.colors.primaryLight
                                      : theme.colors.surface,
                                },
                              ]}
                            >
                              <Ionicons name="eye-outline" size={14} color={theme.colors.primary} />
                              <Text style={[styles.permissionPillText, { color: theme.colors.text }]}>View</Text>
                            </Pressable>
                            <Pressable
                              onPress={() => setDelegatedAccessMode('uploader')}
                              disabled={Boolean(accessModeUserId)}
                              style={[
                                styles.permissionPill,
                                {
                                  borderColor:
                                    delegatedPermissionDraft.deptHeadAccessMode === 'uploader'
                                      ? theme.colors.success
                                      : theme.colors.border,
                                  backgroundColor:
                                    delegatedPermissionDraft.deptHeadAccessMode === 'uploader'
                                      ? theme.colors.successLight
                                      : theme.colors.surface,
                                },
                              ]}
                            >
                              <Ionicons name="cloud-upload-outline" size={14} color={theme.colors.success} />
                              <Text style={[styles.permissionPillText, { color: theme.colors.text }]}>Uploader</Text>
                            </Pressable>
                          </View>
                        </View>

                        <View style={styles.permissionSection}>
                          <Text style={[styles.permissionSectionTitle, { color: theme.colors.text }]}>Rename</Text>
                          <View style={styles.permissionPillGroup}>
                            <Pressable
                              onPress={() => setDelegatedRenameAccess(false)}
                              disabled={Boolean(accessModeUserId) || delegatedPermissionDraft.deptHeadAccessMode !== 'uploader'}
                              style={[
                                styles.permissionPill,
                                {
                                  borderColor:
                                    !delegatedPermissionDraft.deptHeadCanRename ? theme.colors.primary : theme.colors.border,
                                  backgroundColor:
                                    !delegatedPermissionDraft.deptHeadCanRename ? theme.colors.primaryLight : theme.colors.surface,
                                },
                                delegatedPermissionDraft.deptHeadAccessMode !== 'uploader' && styles.disabledButton,
                              ]}
                            >
                              <Ionicons name="remove-circle-outline" size={14} color={theme.colors.textSecondary} />
                              <Text style={[styles.permissionPillText, { color: theme.colors.text }]}>Can't rename</Text>
                            </Pressable>
                            <Pressable
                              onPress={() => setDelegatedRenameAccess(true)}
                              disabled={Boolean(accessModeUserId) || delegatedPermissionDraft.deptHeadAccessMode !== 'uploader'}
                              style={[
                                styles.permissionPill,
                                {
                                  borderColor:
                                    delegatedPermissionDraft.deptHeadCanRename ? theme.colors.info : theme.colors.border,
                                  backgroundColor:
                                    delegatedPermissionDraft.deptHeadCanRename ? theme.colors.infoLight : theme.colors.surface,
                                },
                                delegatedPermissionDraft.deptHeadAccessMode !== 'uploader' && styles.disabledButton,
                              ]}
                            >
                              <Ionicons name="create-outline" size={14} color={theme.colors.info} />
                              <Text style={[styles.permissionPillText, { color: theme.colors.text }]}>Can rename</Text>
                            </Pressable>
                          </View>
                        </View>

                        <View style={styles.permissionSection}>
                          <Text style={[styles.permissionSectionTitle, { color: theme.colors.text }]}>Delete</Text>
                          <View style={styles.permissionPillGroup}>
                            <Pressable
                              onPress={() => setDelegatedDeleteAccess(false)}
                              disabled={Boolean(accessModeUserId) || delegatedPermissionDraft.deptHeadAccessMode !== 'uploader'}
                              style={[
                                styles.permissionPill,
                                {
                                  borderColor:
                                    !delegatedPermissionDraft.deptHeadCanDelete ? theme.colors.primary : theme.colors.border,
                                  backgroundColor:
                                    !delegatedPermissionDraft.deptHeadCanDelete ? theme.colors.primaryLight : theme.colors.surface,
                                },
                                delegatedPermissionDraft.deptHeadAccessMode !== 'uploader' && styles.disabledButton,
                              ]}
                            >
                              <Ionicons name="remove-circle-outline" size={14} color={theme.colors.textSecondary} />
                              <Text style={[styles.permissionPillText, { color: theme.colors.text }]}>Can't delete</Text>
                            </Pressable>
                            <Pressable
                              onPress={() => setDelegatedDeleteAccess(true)}
                              disabled={Boolean(accessModeUserId) || delegatedPermissionDraft.deptHeadAccessMode !== 'uploader'}
                              style={[
                                styles.permissionPill,
                                {
                                  borderColor:
                                    delegatedPermissionDraft.deptHeadCanDelete ? theme.colors.warning : theme.colors.border,
                                  backgroundColor:
                                    delegatedPermissionDraft.deptHeadCanDelete ? theme.colors.warningLight : theme.colors.surface,
                                },
                                delegatedPermissionDraft.deptHeadAccessMode !== 'uploader' && styles.disabledButton,
                              ]}
                            >
                              <Ionicons name="trash-outline" size={14} color={theme.colors.warning} />
                              <Text style={[styles.permissionPillText, { color: theme.colors.text }]}>Can delete</Text>
                            </Pressable>
                          </View>
                        </View>

                        <Text style={[styles.accessSummaryCaption, { color: theme.colors.textSecondary }]}> 
                          {getDelegatedPermissionSummary(delegatedPermissionDraft)}
                        </Text>

                        <View style={styles.accessSummaryActions}>
                          <Pressable
                            onPress={() => setDelegatedPermissionDraft(inspectedUserAccess)}
                            disabled={Boolean(accessModeUserId) || !hasDelegatedPermissionChanges}
                            style={[
                              styles.accessModalSecondaryButton,
                              { borderColor: theme.colors.border },
                              (accessModeUserId || !hasDelegatedPermissionChanges) && styles.disabledButton,
                            ]}
                          >
                            <Text style={[styles.accessModalSecondaryButtonText, { color: theme.colors.textSecondary }]}>Reset</Text>
                          </Pressable>
                          <Pressable
                            onPress={() => void handleSaveDelegatedPermissions()}
                            disabled={Boolean(accessModeUserId) || !hasDelegatedPermissionChanges}
                            style={[
                              styles.accessModalPrimaryButton,
                              {
                                backgroundColor: theme.colors.primary,
                                borderColor: theme.colors.primary,
                              },
                              (accessModeUserId || !hasDelegatedPermissionChanges) && styles.disabledButton,
                            ]}
                          >
                            {accessModeUserId ? (
                              <ActivityIndicator size="small" color={theme.colors.textInverse} />
                            ) : (
                                <Text style={[styles.accessModalPrimaryButtonText, { color: theme.colors.textInverse }]}>Save access</Text>
                            )}
                          </Pressable>
                        </View>
                      </View>
                    ) : assignedUserIds.has(inspectedUser.id) ? (
                      <View
                        style={[
                          styles.accessSummaryCard,
                          {
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surfaceElevated,
                          },
                        ]}
                      >
                        <Text style={[styles.activityTitle, { color: theme.colors.text }]}>Delegated archive access</Text>
                        <Text style={[styles.permissionHint, { color: theme.colors.textSecondary }]}>This user already uses their organization role permissions and cannot be switched with the department access control.</Text>
                      </View>
                    ) : null}

                    <View style={[styles.activityWrap, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}> 
                      <Text style={[styles.activityTitle, { color: theme.colors.text }]}>Owned files</Text>
                      {inspectedUserInsight?.ownedFiles?.length ? (
                        inspectedUserInsight.ownedFiles.slice(0, 6).map((file) => (
                          <Pressable
                            key={file.id}
                            onPress={() => void handlePreviewOwnedFile(file.id)}
                            disabled={previewingFileId === file.id}
                            style={({ pressed, hovered }: any) => [
                              styles.activityRow,
                              { borderBottomColor: theme.colors.divider },
                              hovered && { backgroundColor: theme.colors.cardHover },
                              pressed && { opacity: 0.82 },
                            ]}
                          >
                            <Text style={[styles.activityAction, { color: theme.colors.text }]} numberOfLines={1}>
                              {file.name}
                            </Text>
                            <View style={styles.inlineRow}>
                              <Text style={[styles.activityMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                                {formatBytes(file.size)} - Personal archive
                              </Text>
                              {previewingFileId === file.id ? (
                                <ActivityIndicator size="small" color={theme.colors.primary} />
                              ) : (
                                <Ionicons name="eye-outline" size={14} color={theme.colors.textTertiary} />
                              )}
                            </View>
                          </Pressable>
                        ))
                      ) : (
                        <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No owned files for this user yet.</Text>
                      )}
                    </View>

                    <View style={[styles.activityWrap, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}> 
                      <Text style={[styles.activityTitle, { color: theme.colors.text }]}>Recent activity</Text>
                      {inspectedUserInsight?.recentActivity?.length ? (
                        inspectedUserInsight.recentActivity.slice(0, 6).map((entry) => (
                          <View key={entry.id} style={[styles.activityRow, { borderBottomColor: theme.colors.divider }]}> 
                            <Text style={[styles.activityAction, { color: theme.colors.text }]}>{entry.action}</Text>
                            <Text style={[styles.activityMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                              {entry.itemName} - {formatDateTime(entry.timestamp)}
                            </Text>
                          </View>
                        ))
                      ) : (
                        <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No recent activity for this user yet.</Text>
                      )}
                    </View>
                  </>
                ) : (
                  <View style={styles.emptyWrap}>
                    <Ionicons name="person-outline" size={20} color={theme.colors.textTertiary} />
                    <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>Select a user or pending request to inspect details.</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  headerWrap: {
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
    lineHeight: 18,
  },
  metricRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  metricCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    ...shadow.sm,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  metricValue: {
    marginTop: spacing.xs,
    fontSize: 24,
    fontWeight: '700',
  },
  metricCaption: {
    marginTop: spacing.xs,
    fontSize: 12,
    fontWeight: '600',
  },
  loadingWrap: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    minHeight: 220,
    overflow: 'hidden',
  },
  loadingSkeletonInset: {
    padding: spacing.md,
  },
  loadingText: {
    fontSize: 13,
  },
  mainLayout: {
    gap: spacing.md,
  },
  mainLayoutWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  primaryColumn: {
    gap: spacing.md,
  },
  primaryColumnWide: {
    flex: 1.2,
  },
  inspectorColumn: {
    gap: spacing.md,
  },
  inspectorColumnWide: {
    flex: 1,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    ...shadow.sm,
  },
  cardHeader: {
    marginBottom: spacing.sm,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  cardHint: {
    marginTop: 2,
    fontSize: 12,
  },
  emptyWrap: {
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  emptyText: {
    fontSize: 12,
    textAlign: 'center',
  },
  requestCard: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginTop: spacing.sm,
  },
  requestHeader: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '700',
  },
  requestMeta: {
    flex: 1,
    minWidth: 0,
  },
  assignedNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  requestName: {
    fontSize: 14,
    fontWeight: '700',
  },
  statusBadge: {
    minHeight: 20,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  requestEmail: {
    marginTop: 1,
    fontSize: 12,
  },
  requestTime: {
    marginTop: 2,
    fontSize: 11,
  },
  requestActions: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  ghostButton: {
    minHeight: 34,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  ghostButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  approveButton: {
    minHeight: 34,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  approveButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.5,
  },
  rejectButton: {
    minHeight: 34,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  rejectButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchWrap: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
  },
  assignedRow: {
    minHeight: 64,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  assignedRowMain: {
    flex: 1,
    minWidth: 0,
  },
  assignedRowActions: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  inspectorIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  inspectorAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inspectorAvatarText: {
    fontSize: 16,
    fontWeight: '700',
  },
  inspectorMeta: {
    flex: 1,
    minWidth: 0,
  },
  inspectorName: {
    fontSize: 16,
    fontWeight: '700',
  },
  inspectorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  inspectorEmail: {
    marginTop: 1,
    fontSize: 12,
  },
  inspectorSubtext: {
    marginTop: 1,
    fontSize: 11,
  },
  suspendedNote: {
    marginTop: spacing.xs,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  statCard: {
    minWidth: 120,
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  statValue: {
    marginTop: spacing.xs,
    fontSize: 17,
    fontWeight: '700',
  },
  activityWrap: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  permissionHint: {
    marginTop: spacing.xs,
    fontSize: 12,
    lineHeight: 17,
  },
  accessSummaryCard: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  accessSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  accessSummaryTextWrap: {
    flex: 1,
  },
  accessSummaryRow: {
    gap: spacing.xs,
  },
  accessSummaryActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  accessSummaryCaption: {
    fontSize: 12,
    lineHeight: 17,
  },
  permissionSection: {
    gap: spacing.xs,
  },
  permissionSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  permissionPillGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  permissionPill: {
    minHeight: 34,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  permissionPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  manageAccessButton: {
    minHeight: 36,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  manageAccessButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  accessModeBadge: {
    alignSelf: 'flex-start',
    minHeight: 28,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  accessModeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  accessModalOverlay: {
    flex: 1,
    padding: spacing.lg,
    backgroundColor: MODAL_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessModalCard: {
    width: '100%',
    maxWidth: 560,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    ...MODAL_SURFACE_SHADOW,
  },
  accessModalHeader: {
    gap: spacing.xs,
  },
  accessModalTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  accessModalSubtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  accessOptionList: {
    gap: spacing.sm,
  },
  accessOptionCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  accessOptionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessOptionContent: {
    flex: 1,
    gap: 4,
  },
  accessOptionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  accessOptionDescription: {
    fontSize: 12,
    lineHeight: 18,
  },
  accessModalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  accessModalSecondaryButton: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessModalSecondaryButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  accessModalPrimaryButton: {
    minHeight: 40,
    minWidth: 132,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessModalPrimaryButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  activityRow: {
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
  },
  activityAction: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  activityMeta: {
    marginTop: 1,
    fontSize: 11,
  },
  inlineRow: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  blockedWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  blockedCard: {
    width: '100%',
    maxWidth: 440,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
    ...shadow.sm,
  },
  blockedTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  blockedText: {
    fontSize: 13,
    textAlign: 'center',
  },
});

export default DeptHeadUsersScreen;
