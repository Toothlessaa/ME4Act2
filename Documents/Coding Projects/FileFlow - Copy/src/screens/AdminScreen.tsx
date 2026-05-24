import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Platform,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useTheme, spacing, borderRadius, shadow, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../theme';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import LoadingSkeleton from '../components/LoadingSkeleton';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';
import {
  AdminDashboardData,
  DepartmentOption,
  AdminUser,
  createDepartmentOption,
  createAdminUser,
  deleteDepartmentOption,
  deleteAdminUser,
  getAdminDashboardData,
  listDepartmentOptions,
  setAdminUsersSuspended,
  updateAdminUser,
} from '../api/adminApi';
import {
  assignChecklistTemplate,
  createChecklistTemplate,
  listChecklistTemplates,
} from '../api/checklistApi';
import {
  approveDepartmentAssignmentRequest,
  clearReadInAppNotifications,
  getAnyItemDetails,
  listMyInAppNotifications,
  listDepartmentAssignmentRequestsForCurrentHead,
  markAllMyInAppNotificationsRead,
  markInAppNotificationRead,
  rejectDepartmentAssignmentRequest,
} from '../api/filesApi';
import type { DepartmentAssignmentRequest } from '@/types/qr';
import type { ActivityLog } from '@/types/activity';
import type { InAppNotification } from '@/types/notification';
import type { ChecklistTemplate, ChecklistWorkflowType } from '@/types/checklists';

type IconName = keyof typeof Ionicons.glyphMap;
type AdminSection = 'overview' | 'users' | 'activity' | 'notifications';
type VisualMode = 'classic' | 'neon';
type AdminNotificationFilter = 'all' | 'sharing' | 'qr' | 'account' | 'storage' | 'other';
type ActivityTimelineFilter = 'all' | 'uploads' | 'sharing' | 'account' | 'changes';
type UserCategoryFilter = 'all' | 'admins' | 'dept_heads' | 'employees';

type NotificationFilterOption = {
  key: string;
  label: string;
  count: number;
};

interface SectionNavItem {
  key: AdminSection;
  title: string;
  subtitle: string;
  icon: IconName;
}

interface UserFormState {
  name: string;
  email: string;
  department: string;
  password: string;
  role: UserRole;
}

interface ChecklistTemplateFormState {
  name: string;
  description: string;
  departmentScope: string;
  workflowType: ChecklistWorkflowType;
  items: Array<{
    id: string;
    label: string;
    instructions: string;
    isRequired: boolean;
  }>;
}

type NewUserKind = 'employee' | 'bac_secretariat' | 'dept_head' | 'admin';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CHART_BASE_HEIGHTS = [52, 68, 84, 60, 72, 94, 78];
const DEFAULT_USERS_PAGE_SIZE = 10;
const USER_PAGE_SIZE_OPTIONS = [10, 15, 25] as const;
const ADMIN_NOTIFICATION_POLL_INTERVAL_MS = 2500;

const sectionNav: SectionNavItem[] = [
  {
    key: 'overview',
    title: 'Overview',
    subtitle: 'Pulse and highlights',
    icon: 'grid-outline',
  },
  {
    key: 'users',
    title: 'Users',
    subtitle: 'Account CRUD controls',
    icon: 'people-outline',
  },
  {
    key: 'activity',
    title: 'Activity',
    subtitle: 'Recent platform signals',
    icon: 'analytics-outline',
  },
  {
    key: 'notifications',
    title: 'Notifications',
    subtitle: 'Inbox alerts and updates',
    icon: 'notifications-outline',
  },
];

const defaultUserForm: UserFormState = {
  name: '',
  email: '',
  department: '',
  password: '',
  role: 'user',
};

const defaultChecklistTemplateForm = (): ChecklistTemplateFormState => ({
  name: '',
  description: '',
  departmentScope: '',
  workflowType: 'normal',
  items: [
    {
      id: `draft-item-${Date.now()}`,
      label: '',
      instructions: '',
      isRequired: true,
    },
  ],
});

const UNASSIGNED_DEPARTMENT_FILTER_KEY = '__unassigned__';

function getUserCategory(account: Pick<AdminUser, 'role' | 'orgRole'>): Exclude<UserCategoryFilter, 'all'> {
  if (account.role === 'super_admin' || account.role === 'admin' || account.orgRole === 'admin') {
    return 'admins';
  }

  if (account.orgRole === 'dept_head') {
    return 'dept_heads';
  }

  return 'employees';
}

function getDepartmentFilterMeta(value?: string): { key: string; label: string } {
  const normalized = normalizeDepartmentOption(value);
  if (!normalized) {
    return {
      key: UNASSIGNED_DEPARTMENT_FILTER_KEY,
      label: 'Unassigned',
    };
  }

  return {
    key: normalized.toLowerCase(),
    label: normalized,
  };
}

function getNewUserKindFromAccount(account: Pick<AdminUser, 'role' | 'orgRole'>): NewUserKind {
  if (account.role === 'admin') {
    return 'admin';
  }

  if (account.orgRole === 'dept_head') {
    return 'dept_head';
  }

  if (account.orgRole === 'bac_secretariat') {
    return 'bac_secretariat';
  }

  return 'employee';
}

function isEmployeeAccount(account: Pick<AdminUser, 'role' | 'orgRole'>): boolean {
  return account.role === 'user' && (!account.orgRole || account.orgRole === 'employee');
}

function normalizeDepartmentOption(value?: string): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function getDepartmentKey(value?: string): string {
  const normalized = normalizeDepartmentOption(value);
  return normalized ? normalized.toLowerCase() : '';
}

function normalizeAdminEmail(value?: string): string {
  return value?.trim().toLowerCase() || '';
}

function getInAppNotificationIcon(type: InAppNotification['type']): IconName {
  if (type.includes('share')) {
    return 'share-social-outline';
  }

  if (type.includes('storage')) {
    return 'sparkles-outline';
  }

  if (type.includes('qr')) {
    return 'qr-code-outline';
  }

  return 'notifications-outline';
}

function getActivityEntryIcon(action: ActivityLog['action']): IconName {
  if (action.includes('upload')) {
    return 'cloud-upload-outline';
  }

  if (action.includes('delete') || action.includes('remove')) {
    return 'trash-outline';
  }

  if (action.includes('create')) {
    return 'add-circle-outline';
  }

  if (action.includes('share')) {
    return 'share-social-outline';
  }

  if (action.includes('suspend')) {
    return 'ban-outline';
  }

  if (action.includes('update') || action.includes('modify')) {
    return 'create-outline';
  }

  return 'sparkles-outline';
}

function getActivityEntryTitle(entry: ActivityLog): string {
  const parsed = parseActivityAuditTag(entry.details);
  if (parsed.message) {
    return parsed.message;
  }

  const normalizedAction = entry.action.replaceAll('_', ' ');
  return `${normalizedAction.charAt(0).toUpperCase()}${normalizedAction.slice(1)} event`;
}

function getActivityEntrySummary(entry: ActivityLog): string {
  const normalizedAction = entry.action.replaceAll('_', ' ');
  return `${entry.actor} ${normalizedAction} ${entry.itemName}`;
}

function isUserActivityEntry(entry: ActivityLog): boolean {
  return String(entry.itemId || '').startsWith('user:');
}

function parseActivityAuditTag(details?: string): { scope?: string; role?: string; message: string } {
  const raw = String(details || '').trim();
  const match = raw.match(/^\[([^:\]]+):([^\]]+)\]\s*(.*)$/);
  if (!match) {
    return { message: raw };
  }

  return {
    scope: match[1]?.trim() || undefined,
    role: match[2]?.trim() || undefined,
    message: match[3]?.trim() || raw,
  };
}

function humanizeActivityValue(value?: string): string {
  const normalized = String(value || '').trim();
  if (!normalized) {
    return 'Not available';
  }

  return normalized
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (token) => token.toUpperCase());
}

function getNotificationCategory(
  entry: InAppNotification
): Exclude<AdminNotificationFilter, 'all'> {
  if (entry.type === 'item_shared' || entry.type.startsWith('share_link_')) {
    return 'sharing';
  }

  if (entry.type.startsWith('qr_invite_')) {
    return 'qr';
  }

  if (entry.type === 'storage_cleanup') {
    return 'storage';
  }

  if (entry.type === 'general') {
    const event = String(entry.metadata?.event || '').trim().toLowerCase();
    if (event === 'account_suspended' || event === 'account_reactivated') {
      return 'account';
    }
  }

  return 'other';
}

function formatNotificationAge(value: string): string {
  const date = new Date(value);
  const diffMs = Date.now() - date.getTime();

  if (diffMs < 60 * 1000) {
    return 'Just now';
  }

  const minutes = Math.floor(diffMs / (60 * 1000));
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(diffMs / (60 * 60 * 1000));
  if (hours < 24) {
    return `${hours}h ago`;
  }

  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days < 7) {
    return `${days}d ago`;
  }

  return date.toLocaleDateString();
}

function isAccountAuditActivity(entry: ActivityLog): boolean {
  const details = String(entry.details || '').trim().toLowerCase();
  return details.startsWith('[account:');
}

function getActivityTimelineCategory(entry: ActivityLog): Exclude<ActivityTimelineFilter, 'all'> {
  if (isAccountAuditActivity(entry)) {
    return 'account';
  }

  if (entry.action === 'uploaded' || entry.action === 'downloaded') {
    return 'uploads';
  }

  if (entry.action === 'shared' || entry.action === 'unshared') {
    return 'sharing';
  }

  return 'changes';
}

const ADMIN_VISUAL_MODE_STORAGE_KEY = '@fileflow_admin_visual_mode';

export const AdminScreen: React.FC = () => {
  const { theme } = useTheme();
  const { user, isAdmin, isSuperAdmin, signOut, activeOrgView } = useAuth();
  const { showToast } = useToast();
  const navigation = useNavigation<any>();
  const isScreenFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [visualMode, setVisualMode] = useState<VisualMode>('classic');
  const [isVisualModeLoaded, setIsVisualModeLoaded] = useState(false);

  const [isUserModalVisible, setIsUserModalVisible] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [userForm, setUserForm] = useState<UserFormState>(defaultUserForm);
  const [newUserKind, setNewUserKind] = useState<NewUserKind>('employee');
  const [departmentOptionsCatalog, setDepartmentOptionsCatalog] = useState<DepartmentOption[]>([]);
  const [isDepartmentDropdownOpen, setIsDepartmentDropdownOpen] = useState(false);
  const [isDepartmentOptionModalVisible, setIsDepartmentOptionModalVisible] = useState(false);
  const [newDepartmentOptionName, setNewDepartmentOptionName] = useState('');
  const [isAddingDepartmentOption, setIsAddingDepartmentOption] = useState(false);
  const [deletingDepartmentOptionId, setDeletingDepartmentOptionId] = useState<string | null>(null);
  const [selectedDepartmentOptionIds, setSelectedDepartmentOptionIds] = useState<string[]>([]);
  const [isDeletingSelectedDepartmentOptions, setIsDeletingSelectedDepartmentOptions] = useState(false);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [suspendingUserId, setSuspendingUserId] = useState<string | null>(null);
  const [isApplyingBulkSuspend, setIsApplyingBulkSuspend] = useState(false);
  const [isApplyingBulkDelete, setIsApplyingBulkDelete] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [userCategoryFilter, setUserCategoryFilter] = useState<UserCategoryFilter>('all');
  const [userDepartmentFilter, setUserDepartmentFilter] = useState<string>('all');
  const [isUserDepartmentFilterOpen, setIsUserDepartmentFilterOpen] = useState(false);
  const [userDepartmentFilterQuery, setUserDepartmentFilterQuery] = useState('');
  const [usersPageSize, setUsersPageSize] = useState(DEFAULT_USERS_PAGE_SIZE);
  const [usersPage, setUsersPage] = useState(1);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [departmentAssignmentRequests, setDepartmentAssignmentRequests] = useState<
    DepartmentAssignmentRequest[]
  >([]);
  const [checklistTemplates, setChecklistTemplates] = useState<ChecklistTemplate[]>([]);
  const [isChecklistModalVisible, setIsChecklistModalVisible] = useState(false);
  const [checklistTemplateForm, setChecklistTemplateForm] = useState<ChecklistTemplateFormState>(
    defaultChecklistTemplateForm
  );
  const [selectedChecklistTemplateId, setSelectedChecklistTemplateId] = useState<string | null>(null);
  const [isSavingChecklistTemplate, setIsSavingChecklistTemplate] = useState(false);
  const [isAssigningChecklistTemplate, setIsAssigningChecklistTemplate] = useState(false);
  const [requestActionById, setRequestActionById] = useState<Record<string, 'approve' | 'reject'>>({});
  const [activityTimelineFilter, setActivityTimelineFilter] = useState<ActivityTimelineFilter>('all');
  const [selectedTimelineEntry, setSelectedTimelineEntry] = useState<ActivityLog | null>(null);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [selectedNotificationEntry, setSelectedNotificationEntry] = useState<InAppNotification | null>(null);
  const [notificationFilter, setNotificationFilter] = useState<AdminNotificationFilter>('all');
  const [notificationDepartmentFilter, setNotificationDepartmentFilter] = useState<string>('all');
  const [isNotificationCategoryOpen, setIsNotificationCategoryOpen] = useState(false);
  const [isNotificationDepartmentOpen, setIsNotificationDepartmentOpen] = useState(false);
  const [notificationDepartmentFilterQuery, setNotificationDepartmentFilterQuery] = useState('');
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(true);
  const [isNotificationBulkActionRunning, setIsNotificationBulkActionRunning] = useState(false);
  const [isOpeningNotificationTarget, setIsOpeningNotificationTarget] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const isDeptHead = !isAdmin && user?.orgRole === 'dept_head' && activeOrgView === 'dept_head';
  const canAccessAdminRoom = isAdmin || isDeptHead;
  const canManageUserAccounts = isAdmin;
  const isManagingDepartmentOptions =
    isAddingDepartmentOption ||
    Boolean(deletingDepartmentOptionId) ||
    isDeletingSelectedDepartmentOptions;

  const [reduceMotion, setReduceMotion] = useState(false);
  const [checkedMotionPreference, setCheckedMotionPreference] = useState(false);

  const revealOpacity = useRef(new Animated.Value(0)).current;
  const revealTranslate = useRef(new Animated.Value(14)).current;
  const notificationRefreshTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isDesktop = width >= 1180;
  const isTablet = width >= 780;
  const isNeonMode = visualMode === 'neon';

  const accentColor = isNeonMode ? '#00F5FF' : theme.colors.primary;
  const accentColorSoft = isNeonMode
    ? theme.dark
      ? 'rgba(0, 245, 255, 0.18)'
      : 'rgba(0, 245, 255, 0.14)'
    : theme.colors.primary + '1A';
  const accentSecondary = isNeonMode ? '#7CFF66' : theme.colors.info;
  const accentSecondarySoft = isNeonMode
    ? theme.dark
      ? 'rgba(124, 255, 102, 0.18)'
      : 'rgba(124, 255, 102, 0.16)'
    : theme.colors.infoLight;
  const panelSurface = isNeonMode
    ? theme.dark
      ? 'rgba(9, 18, 32, 0.64)'
      : 'rgba(255, 255, 255, 0.68)'
    : theme.colors.surface;
  const panelSurfaceElevated = isNeonMode
    ? theme.dark
      ? 'rgba(17, 28, 46, 0.66)'
      : 'rgba(247, 252, 255, 0.76)'
    : theme.colors.surfaceElevated;
  const panelBorder = isNeonMode
    ? theme.dark
      ? 'rgba(0, 245, 255, 0.34)'
      : 'rgba(0, 140, 160, 0.22)'
    : theme.colors.border;
  const panelDivider = isNeonMode
    ? theme.dark
      ? 'rgba(0, 245, 255, 0.22)'
      : 'rgba(0, 140, 160, 0.18)'
    : theme.colors.divider;
  const orbPrimary = isNeonMode ? 'rgba(0, 245, 255, 0.26)' : theme.colors.primary + '22';
  const orbSecondary = isNeonMode ? 'rgba(124, 255, 102, 0.24)' : theme.colors.info + '20';

  const glassWebStyle =
    isNeonMode && Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
        } as any)
      : null;

  const glassShadowStyle =
    isNeonMode
      ? ({
          shadowColor: accentColor,
          shadowOpacity: theme.dark ? 0.3 : 0.14,
          shadowRadius: 22,
          shadowOffset: { width: 0, height: 12 },
          elevation: 12,
        } as const)
      : null;

  const runEntranceAnimation = useCallback(() => {
    if (reduceMotion) {
      revealOpacity.setValue(1);
      revealTranslate.setValue(0);
      return;
    }

    revealOpacity.setValue(0);
    revealTranslate.setValue(14);

    Animated.parallel([
      Animated.timing(revealOpacity, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }),
      Animated.timing(revealTranslate, {
        toValue: 0,
        duration: 260,
        useNativeDriver: true,
      }),
    ]).start();
  }, [reduceMotion, revealOpacity, revealTranslate]);

  const loadDashboard = useCallback(
    async (isPullRefresh: boolean) => {
      if (isPullRefresh) {
        setRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const [payload, assignmentRequests, savedDepartments, fetchedChecklistTemplates] = await Promise.all([
          getAdminDashboardData(),
          isDeptHead
            ? listDepartmentAssignmentRequestsForCurrentHead({ status: 'pending' })
            : Promise.resolve([] as DepartmentAssignmentRequest[]),
          listDepartmentOptions().catch(() => []),
          isAdmin ? listChecklistTemplates().catch(() => [] as ChecklistTemplate[]) : Promise.resolve([] as ChecklistTemplate[]),
        ]);
        setDashboard(payload);
        setDepartmentAssignmentRequests(assignmentRequests);
        setDepartmentOptionsCatalog(savedDepartments);
        setChecklistTemplates(fetchedChecklistTemplates);
        setRequestActionById({});
        runEntranceAnimation();
      } catch (error: any) {
        showToast(error?.message || 'Failed to load admin data', 'error');
        if (isDeptHead) {
          setDepartmentAssignmentRequests([]);
        }
      } finally {
        setIsLoading(false);
        setRefreshing(false);
      }
    },
    [isDeptHead, runEntranceAnimation, showToast]
  );

  const loadNotifications = useCallback(
    async (isSilent: boolean = false) => {
      if (isDeptHead) {
        setNotifications([]);
        setIsLoadingNotifications(false);
        return;
      }

      if (!isSilent) {
        setIsLoadingNotifications(true);
      }

      try {
        const payload = await listMyInAppNotifications();
        setNotifications(payload);
      } catch {
        if (!isSilent) {
          showToast('Failed to load notifications', 'error');
        }
      } finally {
        setIsLoadingNotifications(false);
      }
    },
    [isDeptHead, showToast]
  );

  const scheduleSilentNotificationsRefresh = useCallback(
    (delayMs: number = 180) => {
      if (isDeptHead) {
        return;
      }

      if (notificationRefreshTimeoutRef.current) {
        clearTimeout(notificationRefreshTimeoutRef.current);
      }

      notificationRefreshTimeoutRef.current = setTimeout(() => {
        notificationRefreshTimeoutRef.current = null;
        void loadNotifications(true);
      }, delayMs);
    },
    [isDeptHead, loadNotifications]
  );

  useEffect(() => {
    return () => {
      if (notificationRefreshTimeoutRef.current) {
        clearTimeout(notificationRefreshTimeoutRef.current);
        notificationRefreshTimeoutRef.current = null;
      }
    };
  }, []);

  const handleWorkspaceRefresh = useCallback(() => {
    loadDashboard(true);
    if (!isDeptHead) {
      void loadNotifications(true);
    }
  }, [isDeptHead, loadDashboard, loadNotifications]);

  const visualModeStorageKey = useMemo(() => {
    const normalizedEmail = user?.email?.trim().toLowerCase();
    return normalizedEmail
      ? `${ADMIN_VISUAL_MODE_STORAGE_KEY}:${normalizedEmail}`
      : ADMIN_VISUAL_MODE_STORAGE_KEY;
  }, [user?.email]);

  useEffect(() => {
    let isActive = true;
    setIsVisualModeLoaded(false);

    const loadVisualMode = async () => {
      try {
        const storedMode = await AsyncStorage.getItem(visualModeStorageKey);

        if (!isActive) {
          return;
        }

        if (storedMode === 'classic' || storedMode === 'neon') {
          setVisualMode(storedMode);
        } else {
          setVisualMode('classic');
        }
      } catch {
        if (isActive) {
          setVisualMode('classic');
        }
      } finally {
        if (isActive) {
          setIsVisualModeLoaded(true);
        }
      }
    };

    loadVisualMode();

    return () => {
      isActive = false;
    };
  }, [visualModeStorageKey]);

  useEffect(() => {
    if (!isVisualModeLoaded) {
      return;
    }

    AsyncStorage.setItem(visualModeStorageKey, visualMode).catch(() => {
      // Ignore persistence failures and keep current in-memory mode.
    });
  }, [isVisualModeLoaded, visualMode, visualModeStorageKey]);

  useFocusEffect(
    useCallback(() => {
      if (!checkedMotionPreference) {
        AccessibilityInfo.isReduceMotionEnabled()
          .then((enabled) => setReduceMotion(enabled))
          .catch(() => setReduceMotion(false))
          .finally(() => setCheckedMotionPreference(true));
      }

      loadDashboard(false);
      if (!isDeptHead) {
        void loadNotifications(false);
      }
    }, [checkedMotionPreference, isDeptHead, loadDashboard, loadNotifications])
  );

  useEffect(() => {
    if (!isScreenFocused || isDeptHead) {
      return;
    }

    const normalizedEmail = user?.email?.trim().toLowerCase() || '';
    if (!normalizedEmail) {
      return;
    }

    const pollingIntervalMs = ADMIN_NOTIFICATION_POLL_INTERVAL_MS;

    const pollingTimer = setInterval(() => {
      void loadNotifications(true);
    }, pollingIntervalMs);

    return () => {
      clearInterval(pollingTimer);
    };
  }, [
    isDeptHead,
    isScreenFocused,
    loadNotifications,
    scheduleSilentNotificationsRefresh,
    user?.email,
  ]);

  useEffect(() => {
    if (!dashboard) {
      setSelectedUserIds([]);
      return;
    }

    const validUserIds = new Set(dashboard.users.map((candidate) => candidate.id));

    setSelectedUserIds((previous) => previous.filter((id) => validUserIds.has(id)));
  }, [dashboard]);

  const availableSections = useMemo(() => {
    if (isDeptHead) {
      return sectionNav.filter((item) => item.key === 'users');
    }

    return sectionNav;
  }, [isDeptHead]);

  useEffect(() => {
    if (isDeptHead && activeSection !== 'users') {
      setActiveSection('users');
    }
  }, [activeSection, isDeptHead]);

  useEffect(() => {
    if (!isDeptHead) {
      setDepartmentAssignmentRequests([]);
      setRequestActionById({});
      return;
    }

    setNotifications([]);
    setNotificationFilter('all');
    setNotificationDepartmentFilter('all');
    setIsNotificationCategoryOpen(false);
    setIsNotificationDepartmentOpen(false);
    setNotificationDepartmentFilterQuery('');
    setIsLoadingNotifications(false);
  }, [isDeptHead]);

  const dashboardUsersByEmail = useMemo(() => {
    return new Map(
      (dashboard?.users || []).map((candidate) => [normalizeAdminEmail(candidate.email), candidate] as const)
    );
  }, [dashboard]);

  const selectedTimelineActorAccount = useMemo(() => {
    if (!selectedTimelineEntry) {
      return null;
    }

    return dashboardUsersByEmail.get(normalizeAdminEmail(selectedTimelineEntry.actor)) || null;
  }, [dashboardUsersByEmail, selectedTimelineEntry]);

  const selectedTimelineEntryAudit = useMemo(() => {
    return parseActivityAuditTag(selectedTimelineEntry?.details);
  }, [selectedTimelineEntry]);

  const selectedTimelineTargetAccount = useMemo(() => {
    if (!selectedTimelineEntry || !isUserActivityEntry(selectedTimelineEntry)) {
      return null;
    }

    const targetUserId = String(selectedTimelineEntry.itemId || '').replace(/^user:/, '').trim();
    if (!targetUserId) {
      return null;
    }

    return dashboard?.users.find((candidate) => candidate.id === targetUserId) || null;
  }, [dashboard, selectedTimelineEntry]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((entry) => !entry.read).length,
    [notifications]
  );

  const readNotificationCount = useMemo(
    () => notifications.filter((entry) => entry.read).length,
    [notifications]
  );

  const notificationFilterOptions = useMemo<NotificationFilterOption[]>(() => {
    const counts: Record<Exclude<AdminNotificationFilter, 'all'>, number> = {
      sharing: 0,
      qr: 0,
      account: 0,
      storage: 0,
      other: 0,
    };

    notifications.forEach((entry) => {
      counts[getNotificationCategory(entry)] += 1;
    });

    const options: Array<{ key: AdminNotificationFilter; label: string; count: number }> = [
      { key: 'all', label: 'All', count: notifications.length },
      { key: 'sharing', label: 'Sharing', count: counts.sharing },
      { key: 'qr', label: 'QR', count: counts.qr },
      { key: 'account', label: 'Accounts', count: counts.account },
      { key: 'storage', label: 'Storage', count: counts.storage },
      { key: 'other', label: 'Other', count: counts.other },
    ];

    return options.filter((option) => option.key === 'all' || option.count > 0);
  }, [notifications]);

  const selectedNotificationFilterOption = useMemo(() => {
    return (
      notificationFilterOptions.find((option) => option.key === notificationFilter) ||
      notificationFilterOptions[0] || {
        key: 'all',
        label: 'All',
        count: 0,
      }
    );
  }, [notificationFilter, notificationFilterOptions]);

  const notificationsInSelectedCategory = useMemo(() => {
    if (notificationFilter === 'all') {
      return notifications;
    }

    return notifications.filter((entry) => getNotificationCategory(entry) === notificationFilter);
  }, [notificationFilter, notifications]);

  const getNotificationDepartmentMeta = useCallback(
    (entry: InAppNotification): { key: string; label: string } => {
      const actorEmail = normalizeAdminEmail(entry.actorEmail);
      const actorRecord = actorEmail ? dashboardUsersByEmail.get(actorEmail) : undefined;
      if (actorRecord) {
        return getDepartmentFilterMeta(actorRecord.department);
      }

      const metadataDepartment = normalizeDepartmentOption(String(entry.metadata?.department || ''));
      if (metadataDepartment) {
        return getDepartmentFilterMeta(metadataDepartment);
      }

      const departmentHeadEmail = normalizeAdminEmail(String(entry.metadata?.departmentHeadEmail || ''));
      const departmentHeadRecord = departmentHeadEmail
        ? dashboardUsersByEmail.get(departmentHeadEmail)
        : undefined;
      if (departmentHeadRecord) {
        return getDepartmentFilterMeta(departmentHeadRecord.department);
      }

      const recipientEmail = normalizeAdminEmail(entry.recipientEmail);
      const recipientRecord = recipientEmail ? dashboardUsersByEmail.get(recipientEmail) : undefined;
      if (recipientRecord) {
        return getDepartmentFilterMeta(recipientRecord.department);
      }

      return getDepartmentFilterMeta(undefined);
    },
    [dashboardUsersByEmail]
  );

  const notificationDepartmentOptions = useMemo<NotificationFilterOption[]>(() => {
    const counts = new Map<string, { label: string; count: number }>();

    notificationsInSelectedCategory.forEach((entry) => {
      const meta = getNotificationDepartmentMeta(entry);
      const current = counts.get(meta.key);
      if (!current) {
        counts.set(meta.key, { label: meta.label, count: 1 });
        return;
      }

      current.count += 1;
    });

    const options = Array.from(counts.entries())
      .map(([key, value]) => ({ key, label: value.label, count: value.count }))
      .sort((left, right) => {
        if (right.count !== left.count) {
          return right.count - left.count;
        }

        return left.label.localeCompare(right.label, undefined, { sensitivity: 'base' });
      });

    return [
      {
        key: 'all',
        label: 'All departments',
        count: options.reduce((sum, option) => sum + option.count, 0),
      },
      ...options,
    ];
  }, [getNotificationDepartmentMeta, notificationsInSelectedCategory]);

  const selectedNotificationDepartmentOption = useMemo(() => {
    return (
      notificationDepartmentOptions.find((option) => option.key === notificationDepartmentFilter) ||
      notificationDepartmentOptions[0] || {
        key: 'all',
        label: 'All departments',
        count: 0,
      }
    );
  }, [notificationDepartmentFilter, notificationDepartmentOptions]);

  const filteredNotificationDepartmentOptions = useMemo(() => {
    const query = notificationDepartmentFilterQuery.trim().toLowerCase();
    if (!query) {
      return notificationDepartmentOptions;
    }

    return notificationDepartmentOptions.filter((option) => {
      return (
        option.label.toLowerCase().includes(query) ||
        option.key.toLowerCase().includes(query) ||
        String(option.count).includes(query)
      );
    });
  }, [notificationDepartmentFilterQuery, notificationDepartmentOptions]);

  const filteredNotifications = useMemo(() => {
    return notificationsInSelectedCategory.filter((entry) => {
      if (notificationDepartmentFilter === 'all') {
        return true;
      }

      return getNotificationDepartmentMeta(entry).key === notificationDepartmentFilter;
    });
  }, [getNotificationDepartmentMeta, notificationDepartmentFilter, notificationsInSelectedCategory]);

  useEffect(() => {
    const isFilterAvailable = notificationFilterOptions.some(
      (option) => option.key === notificationFilter
    );

    if (!isFilterAvailable) {
      setNotificationFilter('all');
    }
  }, [notificationFilter, notificationFilterOptions]);

  useEffect(() => {
    if (notificationDepartmentFilter === 'all') {
      return;
    }

    const stillAvailable = notificationDepartmentOptions.some(
      (option) => option.key === notificationDepartmentFilter
    );
    if (!stillAvailable) {
      setNotificationDepartmentFilter('all');
    }
  }, [notificationDepartmentFilter, notificationDepartmentOptions]);

  useEffect(() => {
    setIsNotificationDepartmentOpen(false);
    setNotificationDepartmentFilterQuery('');
  }, [notificationFilter]);

  useEffect(() => {
    if (activeSection === 'notifications') {
      return;
    }

    setIsNotificationCategoryOpen(false);
    setIsNotificationDepartmentOpen(false);
    setNotificationDepartmentFilterQuery('');
  }, [activeSection]);

  const manageableUsers = useMemo(() => {
    if (!dashboard) {
      return [];
    }

    if (isAdmin) {
      return dashboard.users;
    }

    if (!isDeptHead) {
      return [];
    }

    const currentEmail = user?.email?.trim().toLowerCase();
    const currentHeadRecord = dashboard.users.find(
      (candidate) => candidate.email.trim().toLowerCase() === currentEmail
    );
    const currentHeadUserId = currentHeadRecord?.id;

    return dashboard.users.filter((candidate) => {
      if (candidate.role === 'admin' || candidate.role === 'super_admin') {
        return false;
      }

      if (candidate.orgRole === 'dept_head') {
        return false;
      }

      const assignedHeadId = String(candidate.departmentHeadUserId || '').trim();
      const assignedHeadEmail = candidate.departmentHeadEmail?.trim().toLowerCase();

      if (currentHeadUserId && assignedHeadId === currentHeadUserId) {
        return true;
      }

      return Boolean(currentEmail && assignedHeadEmail === currentEmail);
    });
  }, [dashboard, isAdmin, isDeptHead, user?.email]);

  useEffect(() => {
    const manageableIdSet = new Set(manageableUsers.map((candidate) => candidate.id));
    setSelectedUserIds((previous) => previous.filter((id) => manageableIdSet.has(id)));
  }, [manageableUsers]);

  const currentDashboardUser = useMemo(() => {
    if (!dashboard || !user?.email) {
      return null;
    }

    const currentEmail = user.email.trim().toLowerCase();
    return (
      dashboard.users.find((candidate) => candidate.email.trim().toLowerCase() === currentEmail) ||
      null
    );
  }, [dashboard, user?.email]);

  const departmentOptions = useMemo(() => {
    const optionMap = new Map<string, string>();

    const addOption = (value?: string) => {
      const normalized = normalizeDepartmentOption(value);
      if (!normalized) {
        return;
      }

      const key = normalized.toLowerCase();
      if (!optionMap.has(key)) {
        optionMap.set(key, normalized);
      }
    };

    departmentOptionsCatalog.forEach((option) => addOption(option.name));

    if (dashboard) {
      dashboard.users.forEach((candidate) => addOption(candidate.department));
    }

    return [...optionMap.values()].sort((left, right) =>
      left.localeCompare(right, undefined, { sensitivity: 'base' })
    );
  }, [dashboard, departmentOptionsCatalog]);

  const sortedDepartmentOptionsCatalog = useMemo(() => {
    return departmentOptionsCatalog
      .slice()
      .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
  }, [departmentOptionsCatalog]);

  const selectedDepartmentOptionIdSet = useMemo(() => {
    return new Set(selectedDepartmentOptionIds);
  }, [selectedDepartmentOptionIds]);

  const areAllDepartmentOptionsSelected = useMemo(() => {
    return (
      sortedDepartmentOptionsCatalog.length > 0 &&
      sortedDepartmentOptionsCatalog.every((option) => selectedDepartmentOptionIdSet.has(option.id))
    );
  }, [selectedDepartmentOptionIdSet, sortedDepartmentOptionsCatalog]);

  const activeDepartmentHeadByDepartment = useMemo(() => {
    const lookup = new Map<string, AdminUser>();
    if (!dashboard) {
      return lookup;
    }

    dashboard.users.forEach((candidate) => {
      if (candidate.orgRole !== 'dept_head' || Boolean(candidate.suspendedAt)) {
        return;
      }

      const departmentKey = getDepartmentKey(candidate.department);
      if (!departmentKey || lookup.has(departmentKey)) {
        return;
      }

      lookup.set(departmentKey, candidate);
    });

    return lookup;
  }, [dashboard]);

  const isDeptHeadTargetRole = !isDeptHead && newUserKind === 'dept_head';

  const deptHeadEligibleDepartmentOptions = useMemo(() => {
    if (!isDeptHeadTargetRole) {
      return departmentOptions;
    }

    const editingDeptHeadId =
      editingUser && getNewUserKindFromAccount(editingUser) === 'dept_head' ? editingUser.id : '';

    return departmentOptions.filter((option) => {
      const currentHead = activeDepartmentHeadByDepartment.get(getDepartmentKey(option));
      if (!currentHead) {
        return true;
      }

      return Boolean(editingDeptHeadId && currentHead.id === editingDeptHeadId);
    });
  }, [
    activeDepartmentHeadByDepartment,
    departmentOptions,
    editingUser,
    isDeptHeadTargetRole,
  ]);

  const userModalDepartmentOptions = useMemo(() => {
    return isDeptHeadTargetRole ? deptHeadEligibleDepartmentOptions : departmentOptions;
  }, [departmentOptions, deptHeadEligibleDepartmentOptions, isDeptHeadTargetRole]);

  const pendingDepartmentAssignmentRequests = useMemo(() => {
    return departmentAssignmentRequests
      .filter((assignmentRequest) => assignmentRequest.status === 'pending')
      .sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime());
  }, [departmentAssignmentRequests]);

  const userCategoryOptions = useMemo(() => {
    const counts: Record<Exclude<UserCategoryFilter, 'all'>, number> = {
      admins: 0,
      dept_heads: 0,
      employees: 0,
    };

    manageableUsers.forEach((candidate) => {
      counts[getUserCategory(candidate)] += 1;
    });

    const options: Array<{ key: UserCategoryFilter; label: string; count: number }> = [
      {
        key: 'all',
        label: isDeptHead ? 'Assigned' : 'All users',
        count: manageableUsers.length,
      },
      {
        key: 'admins',
        label: 'Admins',
        count: counts.admins,
      },
      {
        key: 'dept_heads',
        label: 'Dept heads',
        count: counts.dept_heads,
      },
      {
        key: 'employees',
        label: 'Employees',
        count: counts.employees,
      },
    ];

    return options.filter((option) => option.key === 'all' || option.count > 0);
  }, [isDeptHead, manageableUsers]);

  const userDepartmentOptions = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();

    manageableUsers
      .filter((candidate) => {
        if (userCategoryFilter === 'all') {
          return true;
        }

        return getUserCategory(candidate) === userCategoryFilter;
      })
      .forEach((candidate) => {
        const meta = getDepartmentFilterMeta(candidate.department);
        const current = counts.get(meta.key);
        if (!current) {
          counts.set(meta.key, {
            label: meta.label,
            count: 1,
          });
          return;
        }

        current.count += 1;
      });

    const options = Array.from(counts.entries())
      .map(([key, value]) => ({
        key,
        label: value.label,
        count: value.count,
      }))
      .sort((left, right) => {
        if (right.count !== left.count) {
          return right.count - left.count;
        }

        return left.label.localeCompare(right.label, undefined, { sensitivity: 'base' });
      });

    return [
      {
        key: 'all',
        label: 'All departments',
        count: options.reduce((total, option) => total + option.count, 0),
      },
      ...options,
    ];
  }, [manageableUsers, userCategoryFilter]);

  const selectedUserDepartmentOption = useMemo(() => {
    return (
      userDepartmentOptions.find((option) => option.key === userDepartmentFilter) ||
      userDepartmentOptions[0] || {
        key: 'all',
        label: 'All departments',
        count: 0,
      }
    );
  }, [userDepartmentFilter, userDepartmentOptions]);

  const filteredUserDepartmentOptions = useMemo(() => {
    const query = userDepartmentFilterQuery.trim().toLowerCase();
    if (!query) {
      return userDepartmentOptions;
    }

    return userDepartmentOptions.filter((option) => {
      return (
        option.label.toLowerCase().includes(query) ||
        option.key.toLowerCase().includes(query) ||
        String(option.count).includes(query)
      );
    });
  }, [userDepartmentFilterQuery, userDepartmentOptions]);

  useEffect(() => {
    if (userCategoryFilter === 'all') {
      return;
    }

    const stillAvailable = userCategoryOptions.some((option) => option.key === userCategoryFilter);
    if (!stillAvailable) {
      setUserCategoryFilter('all');
    }
  }, [userCategoryFilter, userCategoryOptions]);

  useEffect(() => {
    if (userDepartmentFilter === 'all') {
      return;
    }

    const stillAvailable = userDepartmentOptions.some((option) => option.key === userDepartmentFilter);
    if (!stillAvailable) {
      setUserDepartmentFilter('all');
    }
  }, [userDepartmentFilter, userDepartmentOptions]);

  useEffect(() => {
    setIsUserDepartmentFilterOpen(false);
    setUserDepartmentFilterQuery('');
  }, [userCategoryFilter]);

  useEffect(() => {
    if (activeSection === 'users') {
      return;
    }

    setIsUserDepartmentFilterOpen(false);
    setUserDepartmentFilterQuery('');
  }, [activeSection]);

  useEffect(() => {
    if (!isUserModalVisible || !isDeptHeadTargetRole) {
      return;
    }

    const selectedDepartmentKey = getDepartmentKey(userForm.department);
    if (!selectedDepartmentKey) {
      return;
    }

    const isStillEligible = userModalDepartmentOptions.some(
      (option) => getDepartmentKey(option) === selectedDepartmentKey
    );

    if (!isStillEligible) {
      setUserForm((previous) => ({
        ...previous,
        department: '',
      }));
    }
  }, [
    isDeptHeadTargetRole,
    isUserModalVisible,
    userForm.department,
    userModalDepartmentOptions,
  ]);

  useEffect(() => {
    if (selectedDepartmentOptionIds.length === 0) {
      return;
    }

    const availableIdSet = new Set(departmentOptionsCatalog.map((option) => option.id));
    setSelectedDepartmentOptionIds((previous) => previous.filter((id) => availableIdSet.has(id)));
  }, [departmentOptionsCatalog, selectedDepartmentOptionIds.length]);

  useEffect(() => {
    setUsersPage(1);
  }, [searchQuery, userCategoryFilter, userDepartmentFilter, usersPageSize]);

  const filteredUsers = useMemo(() => {
    if (!dashboard) {
      return [];
    }

    const query = searchQuery.trim().toLowerCase();
    return manageableUsers.filter((candidate) => {
      if (userCategoryFilter !== 'all' && getUserCategory(candidate) !== userCategoryFilter) {
        return false;
      }

      if (userDepartmentFilter !== 'all') {
        const departmentMeta = getDepartmentFilterMeta(candidate.department);
        if (departmentMeta.key !== userDepartmentFilter) {
          return false;
        }
      }

      if (!query) {
        return true;
      }

      return (
        candidate.name.toLowerCase().includes(query) ||
        candidate.email.toLowerCase().includes(query) ||
        candidate.role.toLowerCase().includes(query) ||
        (candidate.orgRole || '').toLowerCase().includes(query) ||
        (candidate.department || '').toLowerCase().includes(query) ||
        (candidate.suspendedAt ? 'suspended' : 'active').includes(query)
      );
    });
  }, [
    dashboard,
    manageableUsers,
    searchQuery,
    userCategoryFilter,
    userDepartmentFilter,
  ]);

  const totalUserPages = useMemo(() => {
    return Math.max(1, Math.ceil(filteredUsers.length / usersPageSize));
  }, [filteredUsers.length, usersPageSize]);

  useEffect(() => {
    setUsersPage((previous) => Math.min(previous, totalUserPages));
  }, [totalUserPages]);

  const pagedUsers = useMemo(() => {
    const pageIndex = Math.max(1, Math.min(usersPage, totalUserPages));
    const startIndex = (pageIndex - 1) * usersPageSize;

    return filteredUsers.slice(startIndex, startIndex + usersPageSize);
  }, [filteredUsers, totalUserPages, usersPage, usersPageSize]);

  const pageRange = useMemo(() => {
    if (filteredUsers.length === 0) {
      return { from: 0, to: 0 };
    }

    const pageIndex = Math.max(1, Math.min(usersPage, totalUserPages));
    const from = (pageIndex - 1) * usersPageSize + 1;
    const to = Math.min(pageIndex * usersPageSize, filteredUsers.length);

    return { from, to };
  }, [filteredUsers.length, totalUserPages, usersPage, usersPageSize]);

  const selectedUserIdSet = useMemo(() => new Set(selectedUserIds), [selectedUserIds]);

  const selectedChecklistEligibleUsers = useMemo(() => {
    return manageableUsers.filter((candidate) => selectedUserIdSet.has(candidate.id) && isEmployeeAccount(candidate));
  }, [manageableUsers, selectedUserIdSet]);

  const selectedChecklistTemplate = useMemo(() => {
    return checklistTemplates.find((template) => template.id === selectedChecklistTemplateId) || null;
  }, [checklistTemplates, selectedChecklistTemplateId]);

  const areAllVisibleUsersSelected =
    pagedUsers.length > 0 && pagedUsers.every((candidate) => selectedUserIdSet.has(candidate.id));

  const activityPeak = useMemo(() => {
    if (!dashboard || dashboard.dailyActivity.length === 0) {
      return 1;
    }

    return Math.max(...dashboard.dailyActivity.map((point) => point.count), 1);
  }, [dashboard]);

  const timelineEntries = useMemo<ActivityLog[]>(() => {
    if (!dashboard) {
      return [];
    }

    return dashboard.recentActivity.slice(0, 24);
  }, [dashboard]);

  const activityTimelineFilterOptions = useMemo<
    Array<{ key: ActivityTimelineFilter; label: string; count: number }>
  >(() => {
    const counts: Record<Exclude<ActivityTimelineFilter, 'all'>, number> = {
      uploads: 0,
      sharing: 0,
      account: 0,
      changes: 0,
    };

    timelineEntries.forEach((entry) => {
      counts[getActivityTimelineCategory(entry)] += 1;
    });

    const options: Array<{ key: ActivityTimelineFilter; label: string; count: number }> = [
      { key: 'all', label: 'All', count: timelineEntries.length },
      { key: 'uploads', label: 'Uploads', count: counts.uploads },
      { key: 'sharing', label: 'Sharing', count: counts.sharing },
      { key: 'account', label: 'Accounts', count: counts.account },
      { key: 'changes', label: 'Changes', count: counts.changes },
    ];

    return options.filter((option) => option.key === 'all' || option.count > 0);
  }, [timelineEntries]);

  const filteredTimelineEntries = useMemo(() => {
    const filtered =
      activityTimelineFilter === 'all'
        ? timelineEntries
        : timelineEntries.filter(
            (entry) => getActivityTimelineCategory(entry) === activityTimelineFilter
          );

    return filtered.slice(0, 16);
  }, [activityTimelineFilter, timelineEntries]);

  useEffect(() => {
    if (activityTimelineFilter === 'all') {
      return;
    }

    const isFilterAvailable = activityTimelineFilterOptions.some(
      (option) => option.key === activityTimelineFilter
    );

    if (!isFilterAvailable) {
      setActivityTimelineFilter('all');
    }
  }, [activityTimelineFilter, activityTimelineFilterOptions]);

  const sectionTitle = useMemo(() => {
    const active = availableSections.find((item) => item.key === activeSection);
    if (!active) {
      return isDeptHead ? 'Team Management' : 'Admin';
    }

    return active.title;
  }, [activeSection, availableSections, isDeptHead]);

  const sectionSubtitle = useMemo(() => {
    const active = availableSections.find((item) => item.key === activeSection);
    if (!active) {
      return '';
    }

    return active.subtitle;
  }, [activeSection, availableSections]);

  const isEditingSelf = Boolean(
    editingUser?.email && user?.email && editingUser.email.toLowerCase() === user.email.toLowerCase()
  );

  const getInitials = (value?: string) => {
    if (!value) {
      return 'A';
    }

    const tokens = value.trim().split(' ').filter(Boolean);
    if (tokens.length >= 2) {
      return `${tokens[0][0]}${tokens[1][0]}`.toUpperCase();
    }

    return tokens[0]?.slice(0, 2).toUpperCase() || 'A';
  };

  const formatDate = (value?: string) => {
    if (!value) {
      return 'Unknown';
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      return 'Unknown';
    }

    return parsed.toLocaleDateString();
  };

  const formatDateTime = (value?: string) => {
    if (!value) {
      return 'Unknown';
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      return 'Unknown';
    }

    return parsed.toLocaleString();
  };

  const formatBytes = (bytes: number) => {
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

  const toggleUserSelection = (userId: string) => {
    if (isApplyingBulkDelete) {
      return;
    }

    setSelectedUserIds((previous) => {
      if (previous.includes(userId)) {
        return previous.filter((candidate) => candidate !== userId);
      }

      return [...previous, userId];
    });
  };

  const handleSelectAllFilteredUsers = () => {
    if (isApplyingBulkDelete) {
      return;
    }

    if (pagedUsers.length === 0) {
      return;
    }

    if (areAllVisibleUsersSelected) {
      const filteredIdSet = new Set(pagedUsers.map((candidate) => candidate.id));
      setSelectedUserIds((previous) => previous.filter((id) => !filteredIdSet.has(id)));
      return;
    }

    const merged = new Set(selectedUserIds);
    pagedUsers.forEach((candidate) => merged.add(candidate.id));
    setSelectedUserIds(Array.from(merged));
  };

  const applyBulkSuspension = async (accountIds: string[], suspended: boolean) => {
    if (isApplyingBulkDelete) {
      showToast('Wait for bulk delete to finish first.', 'info');
      return;
    }

    if (accountIds.length === 0) {
      showToast('Select at least one user first.', 'warning');
      return;
    }

    const runAction = async () => {
      setIsApplyingBulkSuspend(true);
      try {
        const result = await setAdminUsersSuspended(accountIds, suspended, user?.email);

        if (result.updated === 0) {
          showToast(
            suspended
              ? 'Selected users are already suspended.'
              : 'Selected users are already active.',
            'info'
          );
        } else {
          showToast(
            suspended
              ? `Suspended ${result.updated} account${result.updated === 1 ? '' : 's'}.`
              : `Unsuspended ${result.updated} account${result.updated === 1 ? '' : 's'}.`,
            'success'
          );
        }

        setSelectedUserIds((previous) => previous.filter((id) => !accountIds.includes(id)));
        await loadDashboard(false);
      } catch (error: any) {
        showToast(error?.message || 'Unable to update selected users', 'error');
      } finally {
        setIsApplyingBulkSuspend(false);
      }
    };

    const actionLabel = suspended ? 'Suspend' : 'Unsuspend';
    const actionTarget = `${accountIds.length} selected account${accountIds.length === 1 ? '' : 's'}`;

    if (Platform.OS === 'web') {
      if (confirm(`${actionLabel} ${actionTarget}?`)) {
        void runAction();
      }
      return;
    }

    Alert.alert(actionLabel, `${actionLabel} ${actionTarget}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: actionLabel, style: 'destructive', onPress: () => void runAction() },
    ]);
  };

  const handleToggleUserSuspension = (account: AdminUser) => {
    if (!canManageUserAccounts) {
      showToast('Department heads can review users but cannot change account status.', 'info');
      return;
    }

    if (!isSuperAdmin && account.role === 'super_admin') {
      showToast('Only super admins can suspend super admin accounts.', 'warning');
      return;
    }

    if (
      isDeptHead &&
      (account.role === 'admin' ||
        account.role === 'super_admin' ||
        (account.orgRole === 'dept_head' && account.email.toLowerCase() !== user?.email?.trim().toLowerCase()))
    ) {
      showToast('Department heads cannot suspend privileged accounts.', 'warning');
      return;
    }

    const suspended = Boolean(account.suspendedAt);
    const targetState = !suspended;

    const runAction = async () => {
      setSuspendingUserId(account.id);

      try {
        await setAdminUsersSuspended([account.id], targetState, user?.email);
        showToast(
          targetState
            ? `${account.email} has been suspended.`
            : `${account.email} has been reactivated.`,
          'success'
        );
        await loadDashboard(false);
      } catch (error: any) {
        showToast(error?.message || 'Unable to update account status', 'error');
      } finally {
        setSuspendingUserId(null);
      }
    };

    const actionLabel = targetState ? 'Suspend' : 'Unsuspend';
    if (Platform.OS === 'web') {
      if (confirm(`${actionLabel} ${account.email}?`)) {
        void runAction();
      }
      return;
    }

    Alert.alert(actionLabel, `${actionLabel} ${account.email}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: actionLabel, style: 'destructive', onPress: () => void runAction() },
    ]);
  };

  const applyBulkDeleteUsers = async (accountIds: string[]) => {
    if (accountIds.length === 0) {
      showToast('Select at least one user first.', 'warning');
      return;
    }

    if (isApplyingBulkSuspend || isApplyingBulkDelete) {
      showToast('Another bulk action is still running.', 'info');
      return;
    }

    const uniqueIds = Array.from(new Set(accountIds.map((value) => String(value).trim()).filter(Boolean)));
    if (uniqueIds.length === 0) {
      showToast('Select at least one valid user first.', 'warning');
      return;
    }

    const selectedAccounts = manageableUsers.filter((candidate) => uniqueIds.includes(candidate.id));
    const actionTarget = `${uniqueIds.length} selected account${uniqueIds.length === 1 ? '' : 's'}`;

    const runAction = async () => {
      setIsApplyingBulkDelete(true);

      const deletedIds: string[] = [];
      const failedErrors: string[] = [];

      try {
        for (const accountId of uniqueIds) {
          const account = selectedAccounts.find((candidate) => candidate.id === accountId);
          if (!account) {
            failedErrors.push('User no longer exists.');
            continue;
          }

          try {
            await deleteAdminUser(account.id, user?.email);
            deletedIds.push(account.id);
          } catch (error: any) {
            failedErrors.push(error?.message || `Unable to delete ${account.email}.`);
          }
        }

        if (deletedIds.length > 0 && failedErrors.length === 0) {
          showToast(
            `Deleted ${deletedIds.length} user account${deletedIds.length === 1 ? '' : 's'}.`,
            'success'
          );
        } else if (deletedIds.length > 0) {
          showToast(
            `Deleted ${deletedIds.length}; ${failedErrors.length} failed. ${failedErrors[0]}`,
            'warning'
          );
        } else {
          showToast(failedErrors[0] || 'Unable to delete selected users.', 'error');
        }

        if (deletedIds.length > 0) {
          const deletedIdSet = new Set(deletedIds);
          setSelectedUserIds((previous) => previous.filter((id) => !deletedIdSet.has(id)));
        }

        await loadDashboard(false);
      } finally {
        setIsApplyingBulkDelete(false);
      }
    };

    const prompt = `Delete ${actionTarget}? This action cannot be undone.`;

    if (Platform.OS === 'web') {
      if (confirm(prompt)) {
        void runAction();
      }
      return;
    }

    Alert.alert('Delete Users', prompt, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void runAction() },
    ]);
  };

  const handleApproveDepartmentAssignmentRequest = (assignmentRequest: DepartmentAssignmentRequest) => {
    const runApproval = async () => {
      setRequestActionById((previous) => ({
        ...previous,
        [assignmentRequest.id]: 'approve',
      }));

      try {
        await approveDepartmentAssignmentRequest(assignmentRequest.id);
        showToast(`Approved ${assignmentRequest.requesterEmail}.`, 'success');
        openUserDetailsById(assignmentRequest.requesterUserId);
        await loadDashboard(false);
      } catch (error: any) {
        showToast(error?.message || 'Unable to approve request', 'error');
      } finally {
        setRequestActionById((previous) => {
          if (!previous[assignmentRequest.id]) {
            return previous;
          }

          const nextState = { ...previous };
          delete nextState[assignmentRequest.id];
          return nextState;
        });
      }
    };

    const prompt = `Approve ${assignmentRequest.requesterEmail} and assign this employee to your department?`;

    if (Platform.OS === 'web') {
      if (confirm(prompt)) {
        void runApproval();
      }
      return;
    }

    Alert.alert('Approve Request', prompt, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Approve', onPress: () => void runApproval() },
    ]);
  };

  const handleRejectDepartmentAssignmentRequest = (assignmentRequest: DepartmentAssignmentRequest) => {
    const runRejection = async () => {
      setRequestActionById((previous) => ({
        ...previous,
        [assignmentRequest.id]: 'reject',
      }));

      try {
        await rejectDepartmentAssignmentRequest(assignmentRequest.id);
        showToast(`Rejected request from ${assignmentRequest.requesterEmail}.`, 'success');
        await loadDashboard(false);
      } catch (error: any) {
        showToast(error?.message || 'Unable to reject request', 'error');
      } finally {
        setRequestActionById((previous) => {
          if (!previous[assignmentRequest.id]) {
            return previous;
          }

          const nextState = { ...previous };
          delete nextState[assignmentRequest.id];
          return nextState;
        });
      }
    };

    const prompt = `Reject ${assignmentRequest.requesterEmail}'s department assignment request?`;

    if (Platform.OS === 'web') {
      if (confirm(prompt)) {
        void runRejection();
      }
      return;
    }

    Alert.alert('Reject Request', prompt, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reject', style: 'destructive', onPress: () => void runRejection() },
    ]);
  };

  const openCreateUserModal = () => {
    if (!canManageUserAccounts) {
      showToast('Department heads can review users but cannot create accounts.', 'info');
      return;
    }

    setEditingUser(null);
    setUserForm({
      ...defaultUserForm,
      department: isDeptHead ? currentDashboardUser?.department || '' : defaultUserForm.department,
      role: 'user',
    });
    setNewUserKind('employee');
    setIsDepartmentDropdownOpen(false);
    setIsUserModalVisible(true);
  };

  const openEditUserModal = (account: AdminUser) => {
    if (!canManageUserAccounts) {
      showToast('Department heads can review users but cannot edit accounts.', 'info');
      return;
    }

    if (!isSuperAdmin && account.role === 'super_admin') {
      showToast('Only super admins can edit super admin accounts.', 'warning');
      return;
    }

    setEditingUser(account);
    setUserForm({
      name: account.name,
      email: account.email,
      department: account.department || '',
      password: '',
      role: account.role,
    });
    setNewUserKind(getNewUserKindFromAccount(account));
    setIsDepartmentDropdownOpen(false);
    setIsUserModalVisible(true);
  };

  const closeUserModal = () => {
    if (isSavingUser) {
      return;
    }

    setIsUserModalVisible(false);
    setEditingUser(null);
    setUserForm(defaultUserForm);
    setNewUserKind('employee');
    setIsDepartmentDropdownOpen(false);
  };

  const openDepartmentOptionModal = () => {
    if (!canManageUserAccounts) {
      return;
    }

    setNewDepartmentOptionName('');
    setSelectedDepartmentOptionIds([]);
    setDeletingDepartmentOptionId(null);
    setIsDeletingSelectedDepartmentOptions(false);
    setIsDepartmentOptionModalVisible(true);
  };

  const closeDepartmentOptionModal = () => {
    if (isManagingDepartmentOptions) {
      return;
    }

    setIsDepartmentOptionModalVisible(false);
    setNewDepartmentOptionName('');
    setSelectedDepartmentOptionIds([]);
  };

  const openChecklistModal = () => {
    if (!canManageUserAccounts) {
      return;
    }

    setChecklistTemplateForm(defaultChecklistTemplateForm());
    setSelectedChecklistTemplateId((current) => current || checklistTemplates[0]?.id || null);
    setIsChecklistModalVisible(true);
  };

  const closeChecklistModal = () => {
    if (isSavingChecklistTemplate || isAssigningChecklistTemplate) {
      return;
    }

    setIsChecklistModalVisible(false);
    setChecklistTemplateForm(defaultChecklistTemplateForm());
  };

  const addChecklistTemplateDraftItem = () => {
    setChecklistTemplateForm((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          id: `draft-item-${Date.now()}-${current.items.length + 1}`,
          label: '',
          instructions: '',
          isRequired: true,
        },
      ],
    }));
  };

  const updateChecklistTemplateDraftItem = (
    draftItemId: string,
    patch: Partial<ChecklistTemplateFormState['items'][number]>
  ) => {
    setChecklistTemplateForm((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === draftItemId ? { ...item, ...patch } : item)),
    }));
  };

  const removeChecklistTemplateDraftItem = (draftItemId: string) => {
    setChecklistTemplateForm((current) => {
      if (current.items.length <= 1) {
        return current;
      }

      return {
        ...current,
        items: current.items.filter((item) => item.id !== draftItemId),
      };
    });
  };

  const handleCreateChecklistTemplate = async () => {
    const normalizedName = checklistTemplateForm.name.trim();
    if (!normalizedName) {
      showToast('Template name is required.', 'warning');
      return;
    }

    const normalizedItems = checklistTemplateForm.items
      .map((item, index) => ({
        label: item.label.trim(),
        instructions: item.instructions.trim(),
        isRequired: item.isRequired,
        sortOrder: index + 1,
      }))
      .filter((item) => item.label.length > 0);

    if (normalizedItems.length === 0) {
      showToast('Add at least one checklist item before saving.', 'warning');
      return;
    }

    setIsSavingChecklistTemplate(true);
    try {
      const createdTemplate = await createChecklistTemplate({
        name: normalizedName,
        description: checklistTemplateForm.description.trim() || undefined,
        departmentScope: checklistTemplateForm.departmentScope.trim() || undefined,
        workflowType: checklistTemplateForm.workflowType,
        items: normalizedItems,
      });

      setChecklistTemplates((previous) =>
        [...previous, createdTemplate].sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }))
      );
      setSelectedChecklistTemplateId(createdTemplate.id);
      setChecklistTemplateForm(defaultChecklistTemplateForm());
      showToast(`Saved checklist template ${createdTemplate.name}.`, 'success');
    } catch (error: any) {
      showToast(error?.message || 'Failed to save checklist template.', 'error');
    } finally {
      setIsSavingChecklistTemplate(false);
    }
  };

  const handleAssignChecklistTemplate = async () => {
    const templateToAssign = checklistTemplates.find((template) => template.id === selectedChecklistTemplateId) || null;
    const eligibleUsers = manageableUsers.filter(
      (candidate) => selectedUserIds.includes(candidate.id) && isEmployeeAccount(candidate)
    );

    if (!templateToAssign) {
      showToast('Choose a checklist template first.', 'warning');
      return;
    }

    if (eligibleUsers.length === 0) {
      showToast('Select at least one employee to assign the checklist.', 'warning');
      return;
    }

    setIsAssigningChecklistTemplate(true);
    try {
      const assigned = await assignChecklistTemplate(
        templateToAssign.id,
        eligibleUsers.map((candidate) => candidate.id)
      );
      showToast(
        `Assigned ${templateToAssign.name} to ${assigned.length} employee${assigned.length === 1 ? '' : 's'}.`,
        'success'
      );
      setSelectedUserIds([]);
      setIsChecklistModalVisible(false);
    } catch (error: any) {
      showToast(error?.message || 'Failed to assign checklist template.', 'error');
    } finally {
      setIsAssigningChecklistTemplate(false);
    }
  };

  const handleSaveDepartmentOption = async () => {
    const normalizedDepartment = normalizeDepartmentOption(newDepartmentOptionName);
    if (!normalizedDepartment) {
      showToast('Department name is required.', 'warning');
      return;
    }

    const duplicate = departmentOptions.some(
      (option) => option.trim().toLowerCase() === normalizedDepartment.toLowerCase()
    );
    if (duplicate) {
      showToast('Department already exists.', 'info');
      return;
    }

    setIsAddingDepartmentOption(true);

    try {
      const created = await createDepartmentOption({
        name: normalizedDepartment,
        createdBy: user?.email,
      });

      setDepartmentOptionsCatalog((previous) => {
        const optionExists = previous.some(
          (option) => option.name.trim().toLowerCase() === created.name.toLowerCase()
        );
        if (optionExists) {
          return previous;
        }

        return [...previous, created].sort((left, right) =>
          left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
        );
      });

      showToast('Department added successfully.', 'success');
      closeDepartmentOptionModal();
    } catch (error: any) {
      showToast(error?.message || 'Failed to add department.', 'error');
    } finally {
      setIsAddingDepartmentOption(false);
    }
  };

  const handleDeleteDepartmentOption = useCallback(
    async (option: DepartmentOption) => {
      const optionName = option.name.trim();
      if (!optionName || deletingDepartmentOptionId || isDeletingSelectedDepartmentOptions) {
        return;
      }

      const prompt = `Delete department "${optionName}"?`;
      const allowed =
        Platform.OS !== 'web' ||
        typeof globalThis.confirm !== 'function' ||
        globalThis.confirm(prompt);

      if (!allowed) {
        return;
      }

      setDeletingDepartmentOptionId(option.id);
      try {
        await deleteDepartmentOption(option.id, user?.email);

        setDepartmentOptionsCatalog((previous) =>
          previous.filter((entry) => entry.id !== option.id)
        );
        setSelectedDepartmentOptionIds((previous) => previous.filter((entryId) => entryId !== option.id));

        if (userForm.department.trim().toLowerCase() === optionName.toLowerCase()) {
          setUserForm((previous) => ({
            ...previous,
            department: '',
          }));
        }

        showToast('Department deleted successfully.', 'success');
      } catch (error: any) {
        showToast(error?.message || 'Failed to delete department.', 'error');
      } finally {
        setDeletingDepartmentOptionId(null);
      }
    },
    [
      deletingDepartmentOptionId,
      isDeletingSelectedDepartmentOptions,
      showToast,
      user?.email,
      userForm.department,
    ]
  );

  const toggleDepartmentOptionSelection = useCallback(
    (optionId: string) => {
      if (isManagingDepartmentOptions) {
        return;
      }

      setSelectedDepartmentOptionIds((previous) => {
        if (previous.includes(optionId)) {
          return previous.filter((id) => id !== optionId);
        }

        return [...previous, optionId];
      });
    },
    [isManagingDepartmentOptions]
  );

  const toggleSelectAllDepartmentOptions = useCallback(() => {
    if (isManagingDepartmentOptions) {
      return;
    }

    setSelectedDepartmentOptionIds((previous) => {
      const previousSet = new Set(previous);
      const areAllSelected =
        sortedDepartmentOptionsCatalog.length > 0 &&
        sortedDepartmentOptionsCatalog.every((option) => previousSet.has(option.id));

      if (areAllSelected) {
        return [];
      }

      return sortedDepartmentOptionsCatalog.map((option) => option.id);
    });
  }, [isManagingDepartmentOptions, sortedDepartmentOptionsCatalog]);

  const handleDeleteSelectedDepartmentOptions = useCallback(async () => {
    if (
      selectedDepartmentOptionIds.length === 0 ||
      isManagingDepartmentOptions ||
      !canManageUserAccounts
    ) {
      return;
    }

    const selectedOptions = sortedDepartmentOptionsCatalog.filter((option) =>
      selectedDepartmentOptionIds.includes(option.id)
    );

    if (selectedOptions.length === 0) {
      showToast('No department options selected.', 'info');
      setSelectedDepartmentOptionIds([]);
      return;
    }

    const prompt =
      selectedOptions.length === 1
        ? `Delete department "${selectedOptions[0].name}"?`
        : `Delete ${selectedOptions.length} selected departments?`;
    const allowed =
      Platform.OS !== 'web' ||
      typeof globalThis.confirm !== 'function' ||
      globalThis.confirm(prompt);

    if (!allowed) {
      return;
    }

    setIsDeletingSelectedDepartmentOptions(true);

    try {
      const deletedIds: string[] = [];
      const failedEntries: Array<{ name: string; message: string }> = [];

      for (const option of selectedOptions) {
        try {
          await deleteDepartmentOption(option.id, user?.email);
          deletedIds.push(option.id);
        } catch (error: any) {
          failedEntries.push({
            name: option.name,
            message: error?.message || 'Unable to delete department.',
          });
        }
      }

      if (deletedIds.length > 0) {
        const deletedIdSet = new Set(deletedIds);
        setDepartmentOptionsCatalog((previous) =>
          previous.filter((entry) => !deletedIdSet.has(entry.id))
        );
        setSelectedDepartmentOptionIds((previous) =>
          previous.filter((entryId) => !deletedIdSet.has(entryId))
        );

        const deletedNameSet = new Set(
          selectedOptions
            .filter((option) => deletedIdSet.has(option.id))
            .map((option) => option.name.trim().toLowerCase())
        );
        if (deletedNameSet.has(userForm.department.trim().toLowerCase())) {
          setUserForm((previous) => ({
            ...previous,
            department: '',
          }));
        }
      }

      if (deletedIds.length > 0 && failedEntries.length === 0) {
        showToast(
          `Deleted ${deletedIds.length} department option${deletedIds.length === 1 ? '' : 's'}.`,
          'success'
        );
      } else if (deletedIds.length > 0) {
        showToast(
          `Deleted ${deletedIds.length}; ${failedEntries.length} failed. ${failedEntries[0].name}: ${failedEntries[0].message}`,
          'warning'
        );
      } else if (failedEntries.length > 0) {
        showToast(`${failedEntries[0].name}: ${failedEntries[0].message}`, 'error');
      }
    } finally {
      setIsDeletingSelectedDepartmentOptions(false);
    }
  }, [
    canManageUserAccounts,
    isManagingDepartmentOptions,
    selectedDepartmentOptionIds,
    showToast,
    sortedDepartmentOptionsCatalog,
    user?.email,
    userForm.department,
  ]);

  const validateUserForm = () => {
    const name = userForm.name.trim();
    const email = userForm.email.trim().toLowerCase();
    const password = userForm.password.trim();
    const selectedDepartmentKey = getDepartmentKey(userForm.department);

    if (!name) {
      return 'Name is required.';
    }

    if (!EMAIL_REGEX.test(email)) {
      return 'Enter a valid email address.';
    }

    if (!editingUser) {
      if (password.length < 8) {
        return 'Password must be at least 8 characters.';
      }

      if (!/\d/.test(password)) {
        return 'Password must include at least one number.';
      }
    }

    if (editingUser && password.length > 0 && password.length < 8) {
      return 'New password must be at least 8 characters.';
    }

    if (editingUser && password.length > 0 && !/\d/.test(password)) {
      return 'New password must include at least one number.';
    }

    if (isDeptHeadTargetRole) {
      if (!selectedDepartmentKey) {
        return 'Department is required for department head accounts.';
      }

      const isEligibleDepartment = deptHeadEligibleDepartmentOptions.some(
        (option) => getDepartmentKey(option) === selectedDepartmentKey
      );

      if (!isEligibleDepartment) {
        return 'Selected department already has an active department head. Choose another department.';
      }
    }

    return null;
  };

  const handleSaveUser = async () => {
    if (!canManageUserAccounts) {
      showToast('Department heads can review users but cannot modify accounts.', 'info');
      return;
    }

    const validationError = validateUserForm();
    if (validationError) {
      showToast(validationError, 'warning');
      return;
    }

    if (
      isDeptHead &&
      editingUser &&
      (editingUser.role === 'admin' ||
        editingUser.role === 'super_admin' ||
        (editingUser.orgRole === 'dept_head' &&
          editingUser.email.toLowerCase() !== user?.email?.trim().toLowerCase()))
    ) {
      showToast('You cannot edit privileged accounts.', 'warning');
      return;
    }

    setIsSavingUser(true);

    try {
      if (editingUser) {
        const nextDepartment = userForm.department.trim() || undefined;
        const canAdjustRoleInEdit = isSuperAdmin && editingUser.role !== 'super_admin';
        const nextRole =
          isDeptHead || !canAdjustRoleInEdit
            ? (isDeptHead ? 'user' : editingUser.role)
            : (newUserKind === 'admin' ? 'admin' : 'user');
        const nextOrgRole =
          isDeptHead
            ? 'employee'
            : canAdjustRoleInEdit
              ? (newUserKind === 'admin' ? undefined : newUserKind)
              : editingUser.orgRole;

        await updateAdminUser(
          editingUser.id,
          {
            name: userForm.name.trim(),
            email: userForm.email.trim().toLowerCase(),
            department:
              isDeptHead
                ? nextDepartment || currentDashboardUser?.department || undefined
                : nextDepartment,
            role: nextRole,
            orgRole: nextOrgRole,
            departmentHeadUserId:
              isDeptHead && currentDashboardUser ? currentDashboardUser.id : editingUser.departmentHeadUserId,
            departmentHeadEmail:
              isDeptHead
                ? user?.email?.trim().toLowerCase()
                : editingUser.departmentHeadEmail,
            departmentHeadName:
              isDeptHead ? user?.name?.trim() || user?.email : editingUser.departmentHeadName,
            departmentHeadAssignedAt:
              isDeptHead ? new Date().toISOString() : editingUser.departmentHeadAssignedAt,
            password: userForm.password.trim() || undefined,
          },
          user?.email
        );
        showToast('User updated successfully', 'success');
      } else {
        const nextDepartment = userForm.department.trim();
        const creatingAdmin = !isDeptHead && newUserKind === 'admin';
        const created = await createAdminUser(
          {
            name: userForm.name.trim(),
            email: userForm.email.trim().toLowerCase(),
            department:
              isDeptHead
                ? nextDepartment || currentDashboardUser?.department || undefined
                : nextDepartment || undefined,
            password: userForm.password.trim(),
            role: creatingAdmin ? 'admin' : 'user',
            orgRole: creatingAdmin ? undefined : isDeptHead ? 'employee' : newUserKind,
            departmentHeadUserId: isDeptHead && currentDashboardUser ? currentDashboardUser.id : undefined,
            departmentHeadEmail: isDeptHead ? user?.email?.trim().toLowerCase() : undefined,
            departmentHeadName: isDeptHead ? user?.name?.trim() || user?.email : undefined,
            departmentHeadAssignedAt: isDeptHead ? new Date().toISOString() : undefined,
          },
          user?.email
        );
        showToast(
          created.requiresEmailConfirmation
            ? 'User created. They must confirm email before first sign in.'
            : 'User created successfully',
          created.requiresEmailConfirmation ? 'info' : 'success'
        );
      }

      closeUserModal();
      await loadDashboard(false);
    } catch (error: any) {
      showToast(error?.message || 'Unable to save user', 'error');
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleDeleteUser = (account: AdminUser) => {
    if (!canManageUserAccounts) {
      showToast('Department heads can review users but cannot delete accounts.', 'info');
      return;
    }

    if (isApplyingBulkDelete) {
      showToast('Bulk delete is running. Please wait.', 'info');
      return;
    }

    if (!isSuperAdmin && account.role === 'super_admin') {
      showToast('Only super admins can delete super admin accounts.', 'warning');
      return;
    }

    if (
      isDeptHead &&
      (account.role === 'admin' ||
        account.role === 'super_admin' ||
        (account.orgRole === 'dept_head' && account.email.toLowerCase() !== user?.email?.trim().toLowerCase()))
    ) {
      showToast('Department heads cannot delete privileged accounts.', 'warning');
      return;
    }

    const runDelete = async () => {
      setDeletingUserId(account.id);

      try {
        await deleteAdminUser(account.id, user?.email);
        showToast('User deleted', 'success');
        await loadDashboard(false);
      } catch (error: any) {
        showToast(error?.message || 'Unable to delete user', 'error');
      } finally {
        setDeletingUserId(null);
      }
    };

    if (Platform.OS === 'web') {
      if (confirm(`Delete user ${account.email}? This action cannot be undone.`)) {
        void runDelete();
      }
      return;
    }

    Alert.alert('Delete User', `Delete user ${account.email}? This action cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void runDelete() },
    ]);
  };

  const handleOpenNotification = async (entry: InAppNotification) => {
    if (!entry.read) {
      setNotifications((previous) =>
        previous.map((candidate) =>
          candidate.id === entry.id
            ? {
                ...candidate,
                read: true,
              }
            : candidate
        )
      );

      markInAppNotificationRead(entry.id).catch(() => undefined);
    }

    setSelectedNotificationEntry((current) =>
      current && current.id === entry.id
        ? {
            ...current,
            read: true,
          }
        : {
            ...entry,
            read: true,
          }
    );
  };

  const closeNotificationModal = useCallback(() => {
    if (isOpeningNotificationTarget) {
      return;
    }

    setSelectedNotificationEntry(null);
  }, [isOpeningNotificationTarget]);

  const handlePreviewNotificationTarget = useCallback(async () => {
    if (!selectedNotificationEntry?.itemId || isOpeningNotificationTarget) {
      return;
    }

    setIsOpeningNotificationTarget(true);
    try {
      const item = await getAnyItemDetails(selectedNotificationEntry.itemId);
      setSelectedNotificationEntry(null);
      navigation.navigate('FilePreview', { item });
    } catch {
      showToast('Unable to open linked file from notification.', 'warning');
    } finally {
      setIsOpeningNotificationTarget(false);
    }
  }, [getAnyItemDetails, isOpeningNotificationTarget, navigation, selectedNotificationEntry, showToast]);

  const handleMarkAllNotificationsRead = async () => {
    if (unreadNotificationCount === 0 || isNotificationBulkActionRunning) {
      return;
    }

    const previousNotifications = notifications;
    setIsNotificationBulkActionRunning(true);
    setNotifications((previous) => previous.map((entry) => ({ ...entry, read: true })));

    try {
      await markAllMyInAppNotificationsRead();
      void loadNotifications(true);
      showToast('All notifications marked as read.', 'success');
    } catch {
      setNotifications(previousNotifications);
      showToast('Failed to mark notifications as read.', 'error');
      void loadNotifications(true);
    } finally {
      setIsNotificationBulkActionRunning(false);
    }
  };

  const handleClearReadNotifications = async () => {
    if (readNotificationCount === 0 || isNotificationBulkActionRunning) {
      return;
    }

    const previousNotifications = notifications;
    setIsNotificationBulkActionRunning(true);
    setNotifications((previous) => previous.filter((entry) => !entry.read));

    try {
      const removed = await clearReadInAppNotifications();
      if (removed > 0) {
        showToast(`${removed} read notification${removed === 1 ? '' : 's'} cleared.`, 'success');
      } else if (readNotificationCount > 0) {
        showToast('Read notifications cleared.', 'success');
      } else {
        showToast('No read notifications to clear.', 'info');
      }

      void loadNotifications(true);
    } catch {
      setNotifications(previousNotifications);
      showToast('Failed to clear notifications.', 'error');
    } finally {
      setIsNotificationBulkActionRunning(false);
    }
  };

  const openUserDetails = (account: AdminUser) => {
    navigation.navigate('AdminUserDetails', { userId: account.id });
  };

  const openUserDetailsById = (userId: string) => {
    const normalizedUserId = String(userId || '').trim();
    if (!normalizedUserId) {
      return;
    }

    const account = dashboard?.users.find((candidate) => candidate.id === normalizedUserId);
    if (!account) {
      showToast('User details are currently unavailable.', 'warning');
      return;
    }

    openUserDetails(account);
  };

  const openUserDetailsByEmail = (email: string) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      return;
    }

    const account = dashboard?.users.find(
      (candidate) => candidate.email.trim().toLowerCase() === normalizedEmail
    );
    if (!account) {
      showToast('User details are currently unavailable.', 'warning');
      return;
    }

    openUserDetails(account);
  };

  const closeTimelineEntryModal = useCallback(() => {
    setSelectedTimelineEntry(null);
  }, []);

  const openTimelineEntryModal = useCallback((entry: ActivityLog) => {
    setSelectedTimelineEntry(entry);
  }, []);

  const openSelectedTimelineActorProfile = useCallback(() => {
    if (!selectedTimelineEntry) {
      return;
    }

    closeTimelineEntryModal();
    openUserDetailsByEmail(selectedTimelineEntry.actor);
  }, [closeTimelineEntryModal, selectedTimelineEntry]);

  const handleConfirmSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
      setShowLogoutModal(false);
    }
  };

  const renderNavigation = (compact: boolean) => {
    if (compact) {
      return (
        <View style={styles.mobileNavWrap}>
          {availableSections.map((item) => {
            const active = item.key === activeSection;
            const label =
              item.key === 'notifications' && unreadNotificationCount > 0
                ? `${item.title} (${unreadNotificationCount})`
                : item.title;

            return (
              <Pressable
                key={item.key}
                onPress={() => setActiveSection(item.key)}
                style={({ pressed, hovered }: any) => [
                  styles.mobileNavButton,
                  {
                    backgroundColor: active ? accentColor : panelSurfaceElevated,
                    borderColor: active ? accentColor : panelBorder,
                  },
                  hovered && !active && { backgroundColor: theme.colors.cardHover },
                  pressed && { opacity: 0.84 },
                ]}
              >
                <Ionicons name={item.icon} size={15} color={active ? theme.colors.textInverse : theme.colors.textSecondary} />
                <Text
                  style={[
                    styles.mobileNavText,
                    { color: active ? theme.colors.textInverse : theme.colors.textSecondary },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      );
    }

    return (
      <View style={styles.sidebarNavWrap}>
        {availableSections.map((item) => {
          const active = item.key === activeSection;
          const subtitle =
            item.key === 'notifications' && unreadNotificationCount > 0
              ? `${item.subtitle} - ${unreadNotificationCount} unread`
              : item.subtitle;

          return (
            <Pressable
              key={item.key}
              onPress={() => setActiveSection(item.key)}
              style={({ pressed, hovered }: any) => [
                styles.sidebarNavButton,
                {
                  backgroundColor: active ? accentColorSoft : 'transparent',
                  borderColor: active ? accentColor + '7A' : 'transparent',
                },
                hovered && !active && { backgroundColor: panelSurfaceElevated },
                pressed && { opacity: 0.84 },
              ]}
            >
              <View style={[styles.sidebarNavIcon, { backgroundColor: active ? accentColor : panelSurfaceElevated }]}> 
                <Ionicons
                  name={item.icon}
                  size={16}
                  color={active ? theme.colors.textInverse : theme.colors.textSecondary}
                />
              </View>
              <View style={styles.sidebarNavTextWrap}> 
                <Text style={[styles.sidebarNavTitle, { color: theme.colors.text }]}>{item.title}</Text>
                <Text style={[styles.sidebarNavSubtitle, { color: theme.colors.textSecondary }]}>{subtitle}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  };

  const renderOverviewSection = () => {
    if (!dashboard) {
      return null;
    }

    const kpiCards = [
      {
        id: 'users',
        label: 'Total Users',
        value: String(dashboard.kpis.totalUsers),
        hint: `${dashboard.kpis.adminUsers} admins`,
        icon: 'people-outline' as IconName,
        color: accentColor,
        soft: accentColorSoft,
      },
      {
        id: 'new',
        label: 'New Users',
        value: String(dashboard.kpis.newUsers30d),
        hint: 'Last 30 days',
        icon: 'person-add-outline' as IconName,
        color: accentSecondary,
        soft: accentSecondarySoft,
      },
      {
        id: 'files',
        label: 'Active Files',
        value: String(dashboard.kpis.activeFiles),
        hint: `${dashboard.kpis.activeFolders} folders`,
        icon: 'document-text-outline' as IconName,
        color: theme.colors.success,
        soft: theme.colors.successLight,
      },
    ];

    return (
      <View style={styles.sectionStack}>
        <View style={styles.kpiGrid}>
          {kpiCards.map((card) => (
            <View
              key={card.id}
              style={[
                styles.kpiCard,
                {
                  width: isDesktop ? '32%' : isTablet ? '49%' : '100%',
                  backgroundColor: panelSurface,
                  borderColor: panelBorder,
                },
                glassShadowStyle,
                glassWebStyle,
              ]}
            >
              <View style={styles.kpiHeader}> 
                <View style={[styles.kpiIconWrap, { backgroundColor: card.soft }]}> 
                  <Ionicons name={card.icon} size={18} color={card.color} />
                </View>
                <Text style={[styles.kpiLabel, { color: theme.colors.textSecondary }]}>{card.label}</Text>
              </View>
              <Text style={[styles.kpiValue, { color: theme.colors.text }]}>{card.value}</Text>
              <Text style={[styles.kpiHint, { color: theme.colors.textTertiary }]}>{card.hint}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.card, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
            <Text style={[styles.cardTitle, { color: theme.colors.text }]}>Activity Pulse</Text>
            <Text style={[styles.cardSubtitle, { color: theme.colors.textSecondary }]}>Platform interactions over 7 days</Text>

            <View style={styles.activityChart}> 
              {dashboard.dailyActivity.map((entry, index) => {
                const baseHeight = CHART_BASE_HEIGHTS[index % CHART_BASE_HEIGHTS.length];
                const barHeight =
                  entry.count === 0 ? 8 : Math.max(12, Math.round((entry.count / activityPeak) * baseHeight));

                return (
                  <View key={`${entry.label}-${index}`} style={styles.chartColumn}> 
                    <View style={[styles.chartBar, { height: barHeight, backgroundColor: accentColor }]} />
                    <Text style={[styles.chartLabel, { color: theme.colors.textSecondary }]}>{entry.label}</Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.breakdownList}> 
              {dashboard.activityBreakdown
                .filter((item) => item.action.toLowerCase() !== 'deleted')
                .slice(0, 4)
                .map((item) => (
                <View key={item.action} style={styles.breakdownItem}> 
                  <View style={styles.breakdownHead}> 
                    <Text style={[styles.breakdownTitle, { color: theme.colors.text }]}>{item.action}</Text>
                    <Text style={[styles.breakdownValue, { color: theme.colors.textSecondary }]}>
                      {item.count} ({item.percentage}%)
                    </Text>
                  </View>
                  <View style={[styles.breakdownTrack, { backgroundColor: panelBorder }]}> 
                    <View
                      style={[
                        styles.breakdownFill,
                        {
                          width: `${Math.max(item.percentage, 2)}%`,
                          backgroundColor: accentColor,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </View>
        </View>
      </View>
    );
  };

  const renderUsersSection = () => {
    if (!dashboard) {
      return null;
    }

    const selectedCount = selectedUserIds.length;
    const pendingCount = pendingDepartmentAssignmentRequests.length;
    const selectedAccounts = manageableUsers.filter((candidate) => selectedUserIdSet.has(candidate.id));
    const selectedSuspendedCount = selectedAccounts.filter((candidate) => Boolean(candidate.suspendedAt)).length;
    const selectedActiveCount = Math.max(selectedAccounts.length - selectedSuspendedCount, 0);
    const canGoToPreviousUsersPage = usersPage > 1;
    const canGoToNextUsersPage = usersPage < totalUserPages;

    const updateUsersPage = (nextPage: number) => {
      const bounded = Math.max(1, Math.min(totalUserPages, nextPage));
      setUsersPage(bounded);
    };

    const paginationBar = filteredUsers.length > 0 ? (
      <View
        style={[
          styles.userPaginationBar,
          {
            backgroundColor: panelSurfaceElevated,
            borderColor: panelBorder,
          },
        ]}
      >
        <View style={styles.userPaginationPerPageWrap}>
          <Text style={[styles.userPaginationPerPageLabel, { color: theme.colors.textSecondary }]}>Rows</Text>
          <View style={styles.userPaginationPerPageOptions}>
            {USER_PAGE_SIZE_OPTIONS.map((sizeOption) => {
              const active = usersPageSize === sizeOption;

              return (
                <Pressable
                  key={`users-page-size-${sizeOption}`}
                  onPress={() => setUsersPageSize(sizeOption)}
                  style={({ pressed, hovered }: any) => [
                    styles.userPaginationPerPageButton,
                    {
                      borderColor: active ? accentColor : panelBorder,
                      backgroundColor: active ? accentColorSoft : panelSurface,
                    },
                    hovered && !active && { opacity: 0.94 },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Text
                    style={[
                      styles.userPaginationPerPageButtonText,
                      {
                        color: active ? accentColor : theme.colors.textSecondary,
                      },
                    ]}
                  >
                    {sizeOption}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.userPaginationPerPageSuffix, { color: theme.colors.textTertiary }]}>per page</Text>
        </View>

        <Text style={[styles.userPaginationMeta, { color: theme.colors.textSecondary }]}> 
          {pageRange.to} of {filteredUsers.length}
        </Text>

        <View style={styles.userPaginationActions}>
          <Pressable
            onPress={() => updateUsersPage(usersPage - 1)}
            disabled={!canGoToPreviousUsersPage}
            style={({ pressed, hovered }: any) => [
              styles.userPaginationButton,
              {
                backgroundColor: panelSurface,
                borderColor: panelBorder,
              },
              hovered && canGoToPreviousUsersPage && { opacity: 0.94 },
              pressed && canGoToPreviousUsersPage && { opacity: 0.82 },
              !canGoToPreviousUsersPage && { opacity: 0.55 },
            ]}
          >
            <Ionicons name="chevron-back" size={14} color={theme.colors.textSecondary} />
          </Pressable>

          <Text style={[styles.userPaginationPageText, { color: theme.colors.text }]}> 
            {usersPage}/{totalUserPages}
          </Text>

          <Pressable
            onPress={() => updateUsersPage(usersPage + 1)}
            disabled={!canGoToNextUsersPage}
            style={({ pressed, hovered }: any) => [
              styles.userPaginationButton,
              {
                backgroundColor: panelSurface,
                borderColor: panelBorder,
              },
              hovered && canGoToNextUsersPage && { opacity: 0.94 },
              pressed && canGoToNextUsersPage && { opacity: 0.82 },
              !canGoToNextUsersPage && { opacity: 0.55 },
            ]}
          >
            <Ionicons name="chevron-forward" size={14} color={theme.colors.textSecondary} />
          </Pressable>
        </View>
      </View>
    ) : null;

    return (
      <View style={styles.sectionStack}>
        {isDeptHead ? (
          <View
            style={[
              styles.card,
              { backgroundColor: panelSurface, borderColor: panelBorder },
              glassShadowStyle,
              glassWebStyle,
            ]}
          >
            <View style={styles.cardHeader}>
              <View>
                <Text style={[styles.cardTitle, { color: theme.colors.text }]}>Pending Department Requests</Text>
                <Text style={[styles.cardSubtitle, { color: theme.colors.textSecondary }]}>
                  {pendingCount === 0
                    ? 'No pending employee requests right now.'
                    : `${pendingCount} employee request${pendingCount === 1 ? '' : 's'} waiting for review`}
                </Text>
              </View>
            </View>

            {pendingCount === 0 ? (
              <View style={styles.pendingEmptyWrap}>
                <Ionicons name="time-outline" size={18} color={theme.colors.textTertiary} />
                <Text style={[styles.pendingEmptyText, { color: theme.colors.textSecondary }]}>No pending requests.</Text>
              </View>
            ) : (
              <View style={styles.pendingList}>
                {pendingDepartmentAssignmentRequests.map((assignmentRequest) => {
                  const currentRequestAction = requestActionById[assignmentRequest.id];
                  const isRequestActionRunning = currentRequestAction === 'approve' || currentRequestAction === 'reject';
                  const requestDepartment = assignmentRequest.department?.trim() || 'Use head department';

                  return (
                    <View
                      key={assignmentRequest.id}
                      style={[
                        styles.pendingRow,
                        {
                          backgroundColor: panelSurfaceElevated,
                          borderColor: panelBorder,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => openUserDetailsById(assignmentRequest.requesterUserId)}
                        style={({ pressed }) => [styles.pendingMeta, pressed && { opacity: 0.84 }]}
                      >
                        <Text style={[styles.pendingName, { color: theme.colors.text }]} numberOfLines={1}>
                          {assignmentRequest.requesterName || assignmentRequest.requesterEmail}
                        </Text>
                        <Text style={[styles.pendingEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                          {assignmentRequest.requesterEmail}
                        </Text>
                        <Text style={[styles.pendingDetail, { color: theme.colors.textTertiary }]} numberOfLines={1}>
                          Requested {formatDateTime(assignmentRequest.createdAt)} • Department: {requestDepartment}
                        </Text>
                      </Pressable>

                      <View style={styles.pendingActions}>
                        <Pressable
                          onPress={() => openUserDetailsById(assignmentRequest.requesterUserId)}
                          style={({ pressed, hovered }: any) => [
                            styles.pendingSecondaryAction,
                            {
                              backgroundColor: panelSurface,
                              borderColor: panelBorder,
                            },
                            hovered && { opacity: 0.94 },
                            pressed && { opacity: 0.82 },
                          ]}
                        >
                          <Ionicons name="person-outline" size={14} color={theme.colors.info} />
                          <Text style={[styles.pendingSecondaryActionText, { color: theme.colors.info }]}>View Info</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => handleApproveDepartmentAssignmentRequest(assignmentRequest)}
                          disabled={isRequestActionRunning}
                          style={({ pressed, hovered }: any) => [
                            styles.pendingApproveAction,
                            { backgroundColor: theme.colors.success },
                            hovered && { opacity: 0.94 },
                            pressed && { opacity: 0.82 },
                            isRequestActionRunning && { opacity: 0.6 },
                          ]}
                        >
                          {currentRequestAction === 'approve' ? (
                            <ActivityIndicator size="small" color={theme.colors.textInverse} />
                          ) : (
                            <>
                              <Ionicons name="checkmark" size={15} color={theme.colors.textInverse} />
                              <Text style={[styles.pendingActionText, { color: theme.colors.textInverse }]}>Approve</Text>
                            </>
                          )}
                        </Pressable>

                        <Pressable
                          onPress={() => handleRejectDepartmentAssignmentRequest(assignmentRequest)}
                          disabled={isRequestActionRunning}
                          style={({ pressed, hovered }: any) => [
                            styles.pendingRejectAction,
                            { backgroundColor: theme.colors.danger },
                            hovered && { opacity: 0.94 },
                            pressed && { opacity: 0.82 },
                            isRequestActionRunning && { opacity: 0.6 },
                          ]}
                        >
                          {currentRequestAction === 'reject' ? (
                            <ActivityIndicator size="small" color={theme.colors.textInverse} />
                          ) : (
                            <>
                              <Ionicons name="close" size={15} color={theme.colors.textInverse} />
                              <Text style={[styles.pendingActionText, { color: theme.colors.textInverse }]}>Reject</Text>
                            </>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
          <View style={styles.cardHeader}> 
            <View>
              <Text style={[styles.cardTitle, { color: theme.colors.text }]}>
                {isDeptHead ? 'Assigned Users' : 'User Directory'}
              </Text>
              <Text style={[styles.cardSubtitle, { color: theme.colors.textSecondary }]}>
                {isDeptHead
                  ? 'Employees currently assigned under your department'
                  : 'Create, edit, and delete platform accounts'}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.searchWrap,
              {
                backgroundColor: panelSurfaceElevated,
                borderColor: panelBorder,
              },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={theme.colors.textTertiary} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search by name, email, department, role, or status"
              placeholderTextColor={theme.colors.inputPlaceholder}
              style={[styles.searchInput, { color: theme.colors.text }]}
            />
          </View>

          <View
            style={[
              styles.userCategoryPanel,
              isUserDepartmentFilterOpen ? styles.userCategoryPanelOpen : null,
              {
                backgroundColor: panelSurfaceElevated,
                borderColor: panelBorder,
              },
            ]}
          >
            <View style={styles.userCategoryHeaderRow}>
              <Text style={[styles.userCategoryLabel, { color: theme.colors.textSecondary }]}>Category & Department</Text>
              <Text style={[styles.userCategoryHint, { color: theme.colors.textTertiary }]}>
                {filteredUsers.length} shown
              </Text>
            </View>

            <View style={styles.userCategoryGroup}>
              <Text style={[styles.userCategorySubLabel, { color: theme.colors.textSecondary }]}>Role category</Text>
              <View style={styles.userCategoryTileGrid}>
                {userCategoryOptions.map((option) => {
                  const active = userCategoryFilter === option.key;

                  return (
                    <Pressable
                      key={option.key}
                      onPress={() => setUserCategoryFilter(option.key)}
                      style={({ pressed, hovered }: any) => [
                        styles.userCategoryTile,
                        {
                          backgroundColor: active ? accentColorSoft : panelSurface,
                          borderColor: active ? accentColor : panelBorder,
                        },
                        hovered && !active && { opacity: 0.92 },
                        pressed && { opacity: 0.82 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.userCategoryTileTitle,
                          {
                            color: active ? accentColor : theme.colors.text,
                          },
                        ]}
                      >
                        {option.label}
                      </Text>
                      <Text
                        style={[
                          styles.userCategoryTileMeta,
                          {
                            color: active ? accentColor : theme.colors.textSecondary,
                          },
                        ]}
                      >
                        {option.count} account{option.count === 1 ? '' : 's'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[
                styles.userCategoryGroup,
                styles.userDepartmentGroup,
                isUserDepartmentFilterOpen ? styles.userDepartmentGroupOpen : null,
              ]}
            >
              <Text style={[styles.userCategorySubLabel, { color: theme.colors.textSecondary }]}>Department bucket</Text>
              <View style={styles.userDepartmentAnchor}>
                <Pressable
                  onPress={() => {
                    setIsUserDepartmentFilterOpen((previous) => {
                      const next = !previous;
                      if (!next) {
                        setUserDepartmentFilterQuery('');
                      }
                      return next;
                    });
                  }}
                  style={({ pressed, hovered }: any) => [
                    styles.userDepartmentTrigger,
                    {
                      borderColor: isUserDepartmentFilterOpen ? accentSecondary : panelBorder,
                      backgroundColor: isUserDepartmentFilterOpen
                        ? accentSecondarySoft
                        : userDepartmentFilter !== 'all'
                          ? accentSecondarySoft
                          : panelSurface,
                    },
                    hovered && { opacity: 0.94 },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <View style={styles.userDepartmentTriggerMeta}>
                    <Text
                      style={[
                        styles.userDepartmentTriggerTitle,
                        {
                          color:
                            isUserDepartmentFilterOpen || userDepartmentFilter !== 'all'
                              ? accentSecondary
                              : theme.colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedUserDepartmentOption.label}
                    </Text>
                    <Text style={[styles.userDepartmentTriggerHint, { color: theme.colors.textSecondary }]}> 
                      {selectedUserDepartmentOption.count} account
                      {selectedUserDepartmentOption.count === 1 ? '' : 's'}
                    </Text>
                  </View>
                  <Ionicons
                    name={isUserDepartmentFilterOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
                    size={16}
                    color={theme.colors.textSecondary}
                  />
                </Pressable>

                {isUserDepartmentFilterOpen ? (
                  <View
                    style={[
                      styles.userDepartmentDropdown,
                      {
                        borderColor: panelBorder,
                        backgroundColor: panelSurface,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.userDepartmentSearchWrap,
                        {
                          borderColor: panelBorder,
                          backgroundColor: panelSurfaceElevated,
                        },
                      ]}
                    >
                      <Ionicons name="search-outline" size={14} color={theme.colors.textTertiary} />
                      <TextInput
                        value={userDepartmentFilterQuery}
                        onChangeText={setUserDepartmentFilterQuery}
                        placeholder="Search department"
                        placeholderTextColor={theme.colors.inputPlaceholder}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoFocus={Platform.OS === 'web'}
                        style={[styles.userDepartmentSearchInput, { color: theme.colors.text }]}
                      />
                    </View>

                    <ScrollView
                      style={styles.userDepartmentOptionsScroll}
                      contentContainerStyle={styles.userDepartmentOptionsContent}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator
                    >
                      {filteredUserDepartmentOptions.length > 0 ? (
                        filteredUserDepartmentOptions.map((option) => {
                          const active = userDepartmentFilter === option.key;

                          return (
                            <Pressable
                              key={option.key}
                              onPress={() => {
                                setUserDepartmentFilter(option.key);
                                setIsUserDepartmentFilterOpen(false);
                                setUserDepartmentFilterQuery('');
                              }}
                              style={({ pressed, hovered }: any) => [
                                styles.userDepartmentOption,
                                {
                                  backgroundColor: active ? accentSecondarySoft : panelSurface,
                                  borderColor: active ? accentSecondary : panelBorder,
                                },
                                hovered && !active && { opacity: 0.94 },
                                pressed && { opacity: 0.82 },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.userDepartmentOptionTitle,
                                  { color: active ? accentSecondary : theme.colors.text },
                                ]}
                                numberOfLines={1}
                              >
                                {option.label}
                              </Text>
                              <Text
                                style={[
                                  styles.userDepartmentOptionMeta,
                                  {
                                    color: active ? accentSecondary : theme.colors.textSecondary,
                                  },
                                ]}
                              >
                                {option.count} account{option.count === 1 ? '' : 's'}
                              </Text>
                            </Pressable>
                          );
                        })
                      ) : (
                        <View style={styles.userDepartmentEmptyWrap}>
                          <Text style={[styles.userDepartmentEmptyText, { color: theme.colors.textSecondary }]}> 
                            No department matches "{userDepartmentFilterQuery.trim()}"
                          </Text>
                        </View>
                      )}
                    </ScrollView>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {canManageUserAccounts ? (
            <View
              style={[
                styles.bulkActionBar,
                {
                  backgroundColor: panelSurfaceElevated,
                  borderColor: panelBorder,
                },
              ]}
            >
              <View style={styles.bulkActionMeta}>
                <Text style={[styles.bulkActionTitle, { color: theme.colors.text }]}>Bulk Actions</Text>
                <Text style={[styles.bulkActionSubtitle, { color: theme.colors.textSecondary }]}> 
                  {selectedCount} selected • {selectedSuspendedCount} suspended • {pagedUsers.length} visible
                </Text>
              </View>

              <View style={styles.bulkActionButtons}>
                <Pressable
                  onPress={handleSelectAllFilteredUsers}
                  disabled={isApplyingBulkDelete}
                  style={({ pressed, hovered }: any) => [
                    styles.bulkSecondaryButton,
                    {
                      backgroundColor: panelSurface,
                      borderColor: panelBorder,
                    },
                    hovered && !isApplyingBulkDelete && { opacity: 0.94 },
                    pressed && !isApplyingBulkDelete && { opacity: 0.84 },
                    isApplyingBulkDelete && { opacity: 0.5 },
                  ]}
                >
                  <Text style={[styles.bulkSecondaryText, { color: theme.colors.text }]}> 
                    {areAllVisibleUsersSelected ? 'Unselect visible' : 'Select visible'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={openDepartmentOptionModal}
                  disabled={isApplyingBulkDelete || isApplyingBulkSuspend}
                  style={({ pressed, hovered }: any) => [
                    styles.bulkSecondaryButton,
                    {
                      backgroundColor: panelSurface,
                      borderColor: panelBorder,
                    },
                    hovered && !isApplyingBulkDelete && !isApplyingBulkSuspend && { opacity: 0.94 },
                    pressed && !isApplyingBulkDelete && !isApplyingBulkSuspend && { opacity: 0.84 },
                    (isApplyingBulkDelete || isApplyingBulkSuspend) && { opacity: 0.5 },
                  ]}
                >
                  <Ionicons name="add-circle-outline" size={14} color={accentColor} />
                  <Text style={[styles.bulkSecondaryText, { color: accentColor }]}>Add Department</Text>
                </Pressable>

                <Pressable
                  onPress={openChecklistModal}
                  disabled={isApplyingBulkDelete || isApplyingBulkSuspend}
                  style={({ pressed, hovered }: any) => [
                    styles.bulkSecondaryButton,
                    {
                      backgroundColor: panelSurface,
                      borderColor: panelBorder,
                    },
                    hovered && !isApplyingBulkDelete && !isApplyingBulkSuspend && { opacity: 0.94 },
                    pressed && !isApplyingBulkDelete && !isApplyingBulkSuspend && { opacity: 0.84 },
                    (isApplyingBulkDelete || isApplyingBulkSuspend) && { opacity: 0.5 },
                  ]}
                >
                  <Ionicons name="clipboard-outline" size={14} color={accentSecondary} />
                  <Text style={[styles.bulkSecondaryText, { color: accentSecondary }]}>Checklist Templates</Text>
                </Pressable>

                <Pressable
                  onPress={() => setSelectedUserIds([])}
                  disabled={selectedCount === 0 || isApplyingBulkDelete || isApplyingBulkSuspend}
                  style={({ pressed, hovered }: any) => [
                    styles.bulkSecondaryButton,
                    {
                      backgroundColor: panelSurface,
                      borderColor: panelBorder,
                    },
                    hovered && selectedCount > 0 && !isApplyingBulkDelete && !isApplyingBulkSuspend && {
                      opacity: 0.94,
                    },
                    pressed && selectedCount > 0 && !isApplyingBulkDelete && !isApplyingBulkSuspend && {
                      opacity: 0.84,
                    },
                    (selectedCount === 0 || isApplyingBulkDelete || isApplyingBulkSuspend) && {
                      opacity: 0.5,
                    },
                  ]}
                >
                  <Text style={[styles.bulkSecondaryText, { color: theme.colors.textSecondary }]}>Clear</Text>
                </Pressable>

                <Pressable
                  onPress={() => void applyBulkSuspension(selectedUserIds, false)}
                  disabled={selectedSuspendedCount === 0 || isApplyingBulkSuspend || isApplyingBulkDelete}
                  style={({ pressed, hovered }: any) => [
                    styles.bulkSuccessButton,
                    {
                      backgroundColor: theme.colors.success,
                    },
                    hovered && !isApplyingBulkDelete && { opacity: 0.94 },
                    pressed && !isApplyingBulkDelete && { opacity: 0.84 },
                    (selectedSuspendedCount === 0 || isApplyingBulkSuspend || isApplyingBulkDelete) && {
                      opacity: 0.6,
                    },
                  ]}
                >
                  {isApplyingBulkSuspend ? (
                    <ActivityIndicator size="small" color={theme.colors.textInverse} />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle-outline" size={15} color={theme.colors.textInverse} />
                      <Text style={[styles.bulkDangerText, { color: theme.colors.textInverse }]}>Unsuspend selected</Text>
                    </>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => void applyBulkSuspension(selectedUserIds, true)}
                  disabled={selectedActiveCount === 0 || isApplyingBulkSuspend || isApplyingBulkDelete}
                  style={({ pressed, hovered }: any) => [
                    styles.bulkDangerButton,
                    {
                      backgroundColor: theme.colors.danger,
                    },
                    hovered && !isApplyingBulkDelete && { opacity: 0.94 },
                    pressed && !isApplyingBulkDelete && { opacity: 0.84 },
                    (selectedActiveCount === 0 || isApplyingBulkSuspend || isApplyingBulkDelete) && {
                      opacity: 0.6,
                    },
                  ]}
                >
                  {isApplyingBulkSuspend ? (
                    <ActivityIndicator size="small" color={theme.colors.textInverse} />
                  ) : (
                    <>
                      <Ionicons name="ban-outline" size={15} color={theme.colors.textInverse} />
                      <Text style={[styles.bulkDangerText, { color: theme.colors.textInverse }]}>Suspend selected</Text>
                    </>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => void applyBulkDeleteUsers(selectedUserIds)}
                  disabled={selectedCount === 0 || isApplyingBulkSuspend || isApplyingBulkDelete}
                  style={({ pressed, hovered }: any) => [
                    styles.bulkDangerButton,
                    {
                      backgroundColor: theme.colors.danger,
                    },
                    hovered && !isApplyingBulkDelete && { opacity: 0.94 },
                    pressed && !isApplyingBulkDelete && { opacity: 0.84 },
                    (selectedCount === 0 || isApplyingBulkSuspend || isApplyingBulkDelete) && {
                      opacity: 0.6,
                    },
                  ]}
                >
                  {isApplyingBulkDelete ? (
                    <ActivityIndicator size="small" color={theme.colors.textInverse} />
                  ) : (
                    <>
                      <Ionicons name="trash-outline" size={15} color={theme.colors.textInverse} />
                      <Text style={[styles.bulkDangerText, { color: theme.colors.textInverse }]}>Delete selected</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>
          ) : null}

          {filteredUsers.length === 0 ? (
            <View style={styles.emptyWrap}> 
              <Ionicons name="people-outline" size={24} color={theme.colors.textTertiary} />
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}> 
                {isDeptHead && searchQuery.trim().length === 0
                  ? 'No assigned users yet. Approve pending requests to build your team.'
                  : 'No users found for this query.'}
              </Text>
            </View>
          ) : isTablet ? (
            <View style={styles.userTableSection}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator
                style={styles.userTableHorizontalScroll}
                contentContainerStyle={styles.userTableHorizontalContent}
              >
                <View style={styles.userTableGrid}>
              <View style={[styles.tableHead, { borderBottomColor: panelDivider }]}> 
                {canManageUserAccounts ? (
                  <Pressable
                    onPress={handleSelectAllFilteredUsers}
                    disabled={isApplyingBulkDelete}
                    style={({ pressed }) => [
                      styles.tableSelectButton,
                      pressed && !isApplyingBulkDelete && { opacity: 0.75 },
                      isApplyingBulkDelete && { opacity: 0.5 },
                    ]}
                  >
                    <Ionicons
                      name={areAllVisibleUsersSelected ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={areAllVisibleUsersSelected ? accentColor : theme.colors.textSecondary}
                    />
                  </Pressable>
                ) : (
                  <View style={styles.tableSelectButton} />
                )}
                <Text style={[styles.tableHeadPrimary, { color: theme.colors.textSecondary }]}>User</Text>
                <Text style={[styles.tableHeadRole, { color: theme.colors.textSecondary }]}>Role</Text>
                <Text style={[styles.tableHeadDepartment, { color: theme.colors.textSecondary }]}>Department</Text>
                <Text style={[styles.tableHeadDeptHead, { color: theme.colors.textSecondary }]}>Dept head</Text>
                <Text style={[styles.tableHeadStatus, { color: theme.colors.textSecondary }]}>Status</Text>
                <Text style={[styles.tableHeadDate, { color: theme.colors.textSecondary }]}>Joined</Text>
                <Text style={[styles.tableHeadActions, { color: theme.colors.textSecondary }]}>Actions</Text>
              </View>

              <View style={styles.userTableRows}>
              {pagedUsers.map((account) => {
                const isSelected = selectedUserIdSet.has(account.id);
                const isSuspended = Boolean(account.suspendedAt);
                const departmentLabel = account.department?.trim() || 'Unassigned';
                const isEmployeeAccount =
                  account.role === 'user' && account.orgRole !== 'dept_head' && account.orgRole !== 'admin';
                const mappedDepartmentHead = activeDepartmentHeadByDepartment.get(
                  getDepartmentKey(account.department)
                );
                const departmentHeadLabel = isEmployeeAccount
                  ? mappedDepartmentHead?.name?.trim() ||
                    mappedDepartmentHead?.email?.trim() ||
                    account.departmentHeadName?.trim() ||
                    account.departmentHeadEmail?.trim() ||
                    'Unassigned'
                  : '-';
                const roleLabel = (account.orgRole || account.role).replace('_', ' ');
                const isAdminLike =
                  account.role === 'admin' || account.role === 'super_admin' || account.orgRole === 'admin';
                const isDeptHeadRole = account.orgRole === 'dept_head';
                const roleBackgroundColor = isAdminLike
                  ? theme.colors.warningLight
                  : isDeptHeadRole
                    ? theme.colors.infoLight
                    : panelSurfaceElevated;
                const roleTextColor = isAdminLike
                  ? theme.colors.warning
                  : isDeptHeadRole
                    ? theme.colors.info
                    : theme.colors.textSecondary;

                return (
                  <View
                    key={account.id}
                    style={[
                      styles.tableRow,
                      { borderBottomColor: panelDivider },
                      isSelected && { backgroundColor: accentColorSoft },
                    ]}
                  >
                    {canManageUserAccounts ? (
                      <Pressable
                        onPress={() => toggleUserSelection(account.id)}
                        disabled={isApplyingBulkDelete}
                        style={({ pressed }) => [
                          styles.tableSelectButton,
                          pressed && !isApplyingBulkDelete && { opacity: 0.75 },
                          isApplyingBulkDelete && { opacity: 0.5 },
                        ]}
                      >
                        <Ionicons
                          name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                          size={20}
                          color={isSelected ? accentColor : theme.colors.textTertiary}
                        />
                      </Pressable>
                    ) : (
                      <View style={styles.tableSelectButton} />
                    )}

                    <Pressable
                      onPress={() => openUserDetails(account)}
                      style={({ pressed }) => [styles.userIdentity, pressed && { opacity: 0.86 }]}
                    >
                      <View style={[styles.userAvatar, { backgroundColor: accentColorSoft }]}> 
                        <Text style={[styles.userAvatarText, { color: accentColor }]}> 
                          {getInitials(account.name).charAt(0)}
                        </Text>
                      </View>
                      <View style={styles.userMeta}> 
                        <Text style={[styles.userName, { color: theme.colors.text }]} numberOfLines={1}>{account.name}</Text>
                        <Text style={[styles.userEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>{account.email}</Text>
                      </View>
                    </Pressable>

                    <View
                      style={[
                        styles.roleTag,
                        {
                          backgroundColor: roleBackgroundColor,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.roleTagText,
                          {
                            color: roleTextColor,
                          },
                        ]}
                      >
                        {roleLabel}
                      </Text>
                    </View>

                    <Text style={[styles.departmentLabel, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                      {departmentLabel}
                    </Text>

                    <Text style={[styles.departmentHeadLabel, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                      {departmentHeadLabel}
                    </Text>

                    <View
                      style={[
                        styles.statusTag,
                        {
                          backgroundColor: isSuspended ? theme.colors.dangerLight : theme.colors.successLight,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusTagText,
                          {
                            color: isSuspended ? theme.colors.danger : theme.colors.success,
                          },
                        ]}
                      >
                        {isSuspended ? 'Suspended' : 'Active'}
                      </Text>
                    </View>

                    <Text style={[styles.joinedLabel, { color: theme.colors.textSecondary }]}>{formatDate(account.createdAt)}</Text>

                    <View style={styles.userActions}> 
                      <Pressable
                        onPress={() => openUserDetails(account)}
                        style={({ pressed, hovered }: any) => [
                          styles.iconButton,
                          { backgroundColor: panelSurfaceElevated },
                          hovered && { opacity: 0.94 },
                          pressed && { opacity: 0.82 },
                        ]}
                      >
                        <Ionicons name="analytics-outline" size={16} color={theme.colors.info} />
                      </Pressable>

                      {canManageUserAccounts ? (
                        <>
                          <Pressable
                            onPress={() => handleToggleUserSuspension(account)}
                            disabled={
                              suspendingUserId === account.id ||
                              isApplyingBulkSuspend ||
                              isApplyingBulkDelete
                            }
                            style={({ pressed, hovered }: any) => [
                              styles.iconButton,
                              {
                                backgroundColor: isSuspended
                                  ? theme.colors.successLight
                                  : theme.colors.warningLight,
                              },
                              hovered && { opacity: 0.94 },
                              pressed && { opacity: 0.82 },
                              (suspendingUserId === account.id ||
                                isApplyingBulkSuspend ||
                                isApplyingBulkDelete) && { opacity: 0.5 },
                            ]}
                          >
                            {suspendingUserId === account.id ? (
                              <ActivityIndicator size="small" color={theme.colors.warning} />
                            ) : (
                              <Ionicons
                                name={isSuspended ? 'checkmark-circle-outline' : 'ban-outline'}
                                size={16}
                                color={isSuspended ? theme.colors.success : theme.colors.warning}
                              />
                            )}
                          </Pressable>

                          <Pressable
                            onPress={() => openEditUserModal(account)}
                            disabled={isApplyingBulkDelete}
                            style={({ pressed, hovered }: any) => [
                              styles.iconButton,
                              { backgroundColor: panelSurfaceElevated },
                              hovered && { opacity: 0.94 },
                              pressed && { opacity: 0.82 },
                              isApplyingBulkDelete && { opacity: 0.5 },
                            ]}
                          >
                            <Ionicons name="create-outline" size={16} color={accentSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => handleDeleteUser(account)}
                            disabled={deletingUserId === account.id || isApplyingBulkDelete}
                            style={({ pressed, hovered }: any) => [
                              styles.iconButton,
                              { backgroundColor: theme.colors.dangerLight },
                              hovered && { opacity: 0.94 },
                              pressed && { opacity: 0.82 },
                              (deletingUserId === account.id || isApplyingBulkDelete) && { opacity: 0.5 },
                            ]}
                          >
                            {deletingUserId === account.id ? (
                              <ActivityIndicator size="small" color={theme.colors.danger} />
                            ) : (
                              <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
                            )}
                          </Pressable>
                        </>
                      ) : null}
                    </View>
                  </View>
                );
              })}
                </View>
                </View>
              </ScrollView>
              {paginationBar}
            </View>
          ) : (
            <View style={styles.mobileUserSection}>
              <View style={styles.mobileUserList}> 
                {pagedUsers.map((account) => {
                const isSelected = selectedUserIdSet.has(account.id);
                const isSuspended = Boolean(account.suspendedAt);
                const isEmployeeAccount =
                  account.role === 'user' && account.orgRole !== 'dept_head' && account.orgRole !== 'admin';
                const mappedDepartmentHead = activeDepartmentHeadByDepartment.get(
                  getDepartmentKey(account.department)
                );
                const departmentHeadLabel = isEmployeeAccount
                  ? mappedDepartmentHead?.name?.trim() ||
                    mappedDepartmentHead?.email?.trim() ||
                    account.departmentHeadName?.trim() ||
                    account.departmentHeadEmail?.trim() ||
                    'Unassigned'
                  : '-';
                const roleLabel = (account.orgRole || account.role).replace('_', ' ');
                const isAdminLike =
                  account.role === 'admin' || account.role === 'super_admin' || account.orgRole === 'admin';
                const isDeptHeadRole = account.orgRole === 'dept_head';
                const roleBackgroundColor = isAdminLike
                  ? theme.colors.warningLight
                  : isDeptHeadRole
                    ? theme.colors.infoLight
                    : panelSurface;
                const roleTextColor = isAdminLike
                  ? theme.colors.warning
                  : isDeptHeadRole
                    ? theme.colors.info
                    : theme.colors.textSecondary;

                return (
                  <View
                    key={account.id}
                    style={[
                      styles.mobileUserCard,
                      {
                        backgroundColor: panelSurfaceElevated,
                        borderColor: isSelected ? accentColor : panelBorder,
                      },
                    ]}
                  >
                    <View style={styles.mobileUserTop}> 
                      {canManageUserAccounts ? (
                        <Pressable
                          onPress={() => toggleUserSelection(account.id)}
                          disabled={isApplyingBulkDelete}
                          style={({ pressed }) => [
                            styles.mobileSelectButton,
                            pressed && !isApplyingBulkDelete && { opacity: 0.8 },
                            isApplyingBulkDelete && { opacity: 0.5 },
                          ]}
                        >
                          <Ionicons
                            name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                            size={22}
                            color={isSelected ? accentColor : theme.colors.textTertiary}
                          />
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={() => openUserDetails(account)}
                        style={({ pressed }) => [styles.userMeta, pressed && { opacity: 0.86 }]}
                      >
                        <Text style={[styles.userName, { color: theme.colors.text }]}>{account.name}</Text>
                        <Text style={[styles.userEmail, { color: theme.colors.textSecondary }]}>{account.email}</Text>
                        <Text style={[styles.mobileDepartment, { color: theme.colors.textTertiary }]}> 
                          Department: {account.department?.trim() || 'Unassigned'}
                        </Text>
                        <Text style={[styles.mobileDepartment, { color: theme.colors.textTertiary }]}> 
                          Dept head: {departmentHeadLabel}
                        </Text>
                      </Pressable>

                      <View style={styles.mobileStatusWrap}>
                        <View
                          style={[
                            styles.roleTag,
                            {
                              backgroundColor: roleBackgroundColor,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.roleTagText,
                              {
                                color: roleTextColor,
                              },
                            ]}
                          >
                            {roleLabel}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statusTag,
                            {
                              backgroundColor: isSuspended ? theme.colors.dangerLight : theme.colors.successLight,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusTagText,
                              {
                                color: isSuspended ? theme.colors.danger : theme.colors.success,
                              },
                            ]}
                          >
                            {isSuspended ? 'Suspended' : 'Active'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <Text style={[styles.mobileJoined, { color: theme.colors.textTertiary }]}>Joined {formatDate(account.createdAt)}</Text>

                    <View style={styles.mobileActionRow}> 
                      <Pressable
                        onPress={() => openUserDetails(account)}
                        style={({ pressed, hovered }: any) => [
                          styles.mobileActionButton,
                          { backgroundColor: panelSurface },
                          hovered && { opacity: 0.92 },
                          pressed && { opacity: 0.82 },
                        ]}
                      >
                        <Ionicons name="analytics-outline" size={16} color={theme.colors.info} />
                        <Text style={[styles.mobileActionText, { color: theme.colors.info }]}>Activity</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => handleToggleUserSuspension(account)}
                        disabled={
                          suspendingUserId === account.id ||
                          isApplyingBulkSuspend ||
                          isApplyingBulkDelete
                        }
                        style={({ pressed, hovered }: any) => [
                          styles.mobileActionButton,
                          {
                            backgroundColor: isSuspended
                              ? theme.colors.successLight
                              : theme.colors.warningLight,
                          },
                          hovered && { opacity: 0.92 },
                          pressed && { opacity: 0.82 },
                          (suspendingUserId === account.id ||
                            isApplyingBulkSuspend ||
                            isApplyingBulkDelete) && { opacity: 0.5 },
                        ]}
                      >
                        {suspendingUserId === account.id ? (
                          <ActivityIndicator size="small" color={theme.colors.warning} />
                        ) : (
                          <Ionicons
                            name={isSuspended ? 'checkmark-circle-outline' : 'ban-outline'}
                            size={16}
                            color={isSuspended ? theme.colors.success : theme.colors.warning}
                          />
                        )}
                        <Text
                          style={[
                            styles.mobileActionText,
                            { color: isSuspended ? theme.colors.success : theme.colors.warning },
                          ]}
                        >
                          {isSuspended ? 'Unsuspend' : 'Suspend'}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.mobileActionRow}> 
                      <Pressable
                        onPress={() => openEditUserModal(account)}
                        disabled={isApplyingBulkDelete}
                        style={({ pressed, hovered }: any) => [
                          styles.mobileActionButton,
                          { backgroundColor: panelSurface },
                          hovered && { opacity: 0.92 },
                          pressed && { opacity: 0.82 },
                          isApplyingBulkDelete && { opacity: 0.5 },
                        ]}
                      >
                        <Ionicons name="create-outline" size={16} color={accentSecondary} />
                        <Text style={[styles.mobileActionText, { color: accentSecondary }]}>Edit</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleDeleteUser(account)}
                        disabled={deletingUserId === account.id || isApplyingBulkDelete}
                        style={({ pressed, hovered }: any) => [
                          styles.mobileActionButton,
                          { backgroundColor: theme.colors.dangerLight },
                          hovered && { opacity: 0.92 },
                          pressed && { opacity: 0.82 },
                          (deletingUserId === account.id || isApplyingBulkDelete) && { opacity: 0.5 },
                        ]}
                      >
                        {deletingUserId === account.id ? (
                          <ActivityIndicator size="small" color={theme.colors.danger} />
                        ) : (
                          <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
                        )}
                        <Text style={[styles.mobileActionText, { color: theme.colors.danger }]}>Delete</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
              </View>
              {paginationBar}
            </View>
          )}
        </View>

      </View>
    );
  };

  const renderActivitySection = () => {
    if (!dashboard) {
      return null;
    }

    return (
      <View style={styles.sectionStack}>
        <View style={[styles.card, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
          <Text style={[styles.cardTitle, { color: theme.colors.text }]}>Realtime Activity Timeline</Text>
          <Text style={[styles.cardSubtitle, { color: theme.colors.textSecondary }]}>Latest file and collaboration events</Text>

          <View style={styles.notificationFilterRow}>
            {activityTimelineFilterOptions.map((option) => {
              const active = activityTimelineFilter === option.key;

              return (
                <Pressable
                  key={option.key}
                  onPress={() => setActivityTimelineFilter(option.key)}
                  style={({ pressed, hovered }: any) => [
                    styles.notificationFilterChip,
                    {
                      backgroundColor: active ? accentColor : panelSurfaceElevated,
                      borderColor: active ? accentColor : panelBorder,
                    },
                    hovered && !active && { backgroundColor: panelSurface },
                    pressed && { opacity: 0.84 },
                  ]}
                >
                  <Text
                    style={[
                      styles.notificationFilterChipText,
                      {
                        color: active ? theme.colors.textInverse : theme.colors.textSecondary,
                      },
                    ]}
                  >
                    {option.label} ({option.count})
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {filteredTimelineEntries.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="filter-outline" size={22} color={theme.colors.textTertiary} />
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No activity in this category.</Text>
            </View>
          ) : (
            <View style={styles.timelineList}> 
              {filteredTimelineEntries.map((entry) => (
                <Pressable
                  key={entry.id}
                  onPress={() => openTimelineEntryModal(entry)}
                  style={({ pressed, hovered }: any) => [
                    styles.timelineRow,
                    {
                      borderBottomColor: panelDivider,
                    },
                    hovered && { backgroundColor: panelSurfaceElevated },
                    pressed && { opacity: 0.84 },
                  ]}
                > 
                  <View style={[styles.timelineDot, { backgroundColor: accentColor }]} />
                  <View style={styles.timelineContent}> 
                    <Text style={[styles.timelineTitle, { color: theme.colors.text }]} numberOfLines={1}>{entry.itemName}</Text>
                    <Text style={[styles.timelineMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                      {entry.actor} - {entry.action}
                    </Text>
                     {entry.details ? (
                       <Text style={[styles.timelineDetail, { color: theme.colors.textTertiary }]} numberOfLines={1}>
                         {parseActivityAuditTag(entry.details).message || entry.details}
                       </Text>
                     ) : null}
                  </View>
                  <Text style={[styles.timelineTime, { color: theme.colors.textTertiary }]}>{formatDate(entry.timestamp)}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>
    );
  };

  const renderNotificationsSection = () => {
    return (
      <View style={styles.sectionStack}>
        <View
          style={[
            styles.card,
            { backgroundColor: panelSurface, borderColor: panelBorder },
            glassShadowStyle,
            glassWebStyle,
          ]}
        >
          <View style={styles.cardHeader}>
            <View>
              <Text style={[styles.cardTitle, { color: theme.colors.text }]}>Notification Center</Text>
              <Text style={[styles.cardSubtitle, { color: theme.colors.textSecondary }]}> 
                {unreadNotificationCount} unread message{unreadNotificationCount === 1 ? '' : 's'}
              </Text>
            </View>

            <View style={styles.notificationActionRow}>
              <Pressable
                onPress={() => void handleMarkAllNotificationsRead()}
                disabled={unreadNotificationCount === 0 || isNotificationBulkActionRunning}
                style={({ pressed, hovered }: any) => [
                  styles.notificationActionButton,
                  {
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                  (unreadNotificationCount === 0 || isNotificationBulkActionRunning) && { opacity: 0.5 },
                ]}
              >
                <Ionicons name="checkmark-done-outline" size={14} color={theme.colors.primary} />
                <Text style={[styles.notificationActionText, { color: theme.colors.primary }]}>Read all</Text>
              </Pressable>

              <Pressable
                onPress={() => void handleClearReadNotifications()}
                disabled={readNotificationCount === 0 || isNotificationBulkActionRunning}
                style={({ pressed, hovered }: any) => [
                  styles.notificationActionButton,
                  {
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                  (readNotificationCount === 0 || isNotificationBulkActionRunning) && { opacity: 0.5 },
                ]}
              >
                <Ionicons name="trash-outline" size={14} color={theme.colors.warning} />
                <Text style={[styles.notificationActionText, { color: theme.colors.warning }]}>Clear read</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.notificationFilterControls}>
            <View style={styles.notificationFilterDropdownWrap}>
              <Pressable
                onPress={() => {
                  setIsNotificationCategoryOpen((previous) => !previous);
                  setIsNotificationDepartmentOpen(false);
                }}
                style={({ pressed, hovered }: any) => [
                  styles.userDepartmentTrigger,
                  {
                    borderColor:
                      isNotificationCategoryOpen || notificationFilter !== 'all'
                        ? accentColor
                        : panelBorder,
                    backgroundColor:
                      isNotificationCategoryOpen || notificationFilter !== 'all'
                        ? accentColorSoft
                        : panelSurfaceElevated,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                ]}
              >
                <View style={styles.userDepartmentTriggerMeta}>
                  <Text
                    style={[
                      styles.userDepartmentTriggerTitle,
                      {
                        color:
                          isNotificationCategoryOpen || notificationFilter !== 'all'
                            ? accentColor
                            : theme.colors.text,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {selectedNotificationFilterOption.label}
                  </Text>
                  <Text style={[styles.userDepartmentTriggerHint, { color: theme.colors.textSecondary }]}> 
                    {selectedNotificationFilterOption.count} notification
                    {selectedNotificationFilterOption.count === 1 ? '' : 's'}
                  </Text>
                </View>
                <Ionicons
                  name={isNotificationCategoryOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
                  size={16}
                  color={theme.colors.textSecondary}
                />
              </Pressable>

              {isNotificationCategoryOpen ? (
                <View
                  style={[
                    styles.notificationDropdown,
                    {
                      borderColor: panelBorder,
                      backgroundColor: panelSurface,
                    },
                  ]}
                >
                  <ScrollView
                    style={styles.userDepartmentOptionsScroll}
                    contentContainerStyle={styles.userDepartmentOptionsContent}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator
                  >
                    {notificationFilterOptions.map((option) => {
                      const active = notificationFilter === option.key;

                      return (
                        <Pressable
                          key={option.key}
                          onPress={() => {
                            setNotificationFilter(option.key as AdminNotificationFilter);
                            setIsNotificationCategoryOpen(false);
                          }}
                          style={({ pressed, hovered }: any) => [
                            styles.userDepartmentOption,
                            {
                              backgroundColor: active ? accentColorSoft : panelSurface,
                              borderColor: active ? accentColor : panelBorder,
                            },
                            hovered && !active && { opacity: 0.94 },
                            pressed && { opacity: 0.82 },
                          ]}
                        >
                          <Text
                            style={[
                              styles.userDepartmentOptionTitle,
                              { color: active ? accentColor : theme.colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {option.label}
                          </Text>
                          <Text
                            style={[
                              styles.userDepartmentOptionMeta,
                              {
                                color: active ? accentColor : theme.colors.textSecondary,
                              },
                            ]}
                          >
                            {option.count} notification{option.count === 1 ? '' : 's'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}
            </View>

            <View style={styles.notificationFilterDropdownWrap}>
              <Pressable
                onPress={() => {
                  setIsNotificationDepartmentOpen((previous) => !previous);
                  setIsNotificationCategoryOpen(false);
                }}
                style={({ pressed, hovered }: any) => [
                  styles.userDepartmentTrigger,
                  {
                    borderColor:
                      isNotificationDepartmentOpen || notificationDepartmentFilter !== 'all'
                        ? accentSecondary
                        : panelBorder,
                    backgroundColor:
                      isNotificationDepartmentOpen || notificationDepartmentFilter !== 'all'
                        ? accentSecondarySoft
                        : panelSurfaceElevated,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                ]}
              >
                <View style={styles.userDepartmentTriggerMeta}>
                  <Text
                    style={[
                      styles.userDepartmentTriggerTitle,
                      {
                        color:
                          isNotificationDepartmentOpen || notificationDepartmentFilter !== 'all'
                            ? accentSecondary
                            : theme.colors.text,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {selectedNotificationDepartmentOption.label}
                  </Text>
                  <Text style={[styles.userDepartmentTriggerHint, { color: theme.colors.textSecondary }]}> 
                    {selectedNotificationDepartmentOption.count} notification
                    {selectedNotificationDepartmentOption.count === 1 ? '' : 's'}
                  </Text>
                </View>
                <Ionicons
                  name={isNotificationDepartmentOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
                  size={16}
                  color={theme.colors.textSecondary}
                />
              </Pressable>

              {isNotificationDepartmentOpen ? (
                <View
                  style={[
                    styles.notificationDropdown,
                    {
                      borderColor: panelBorder,
                      backgroundColor: panelSurface,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.userDepartmentSearchWrap,
                      {
                        borderColor: panelBorder,
                        backgroundColor: panelSurfaceElevated,
                      },
                    ]}
                  >
                    <Ionicons name="search-outline" size={14} color={theme.colors.textTertiary} />
                    <TextInput
                      value={notificationDepartmentFilterQuery}
                      onChangeText={setNotificationDepartmentFilterQuery}
                      placeholder="Search department"
                      placeholderTextColor={theme.colors.inputPlaceholder}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoFocus={Platform.OS === 'web'}
                      style={[styles.userDepartmentSearchInput, { color: theme.colors.text }]}
                    />
                  </View>

                  <ScrollView
                    style={styles.userDepartmentOptionsScroll}
                    contentContainerStyle={styles.userDepartmentOptionsContent}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator
                  >
                    {filteredNotificationDepartmentOptions.length > 0 ? (
                      filteredNotificationDepartmentOptions.map((option) => {
                        const active = notificationDepartmentFilter === option.key;

                        return (
                          <Pressable
                            key={option.key}
                            onPress={() => {
                              setNotificationDepartmentFilter(option.key);
                              setIsNotificationDepartmentOpen(false);
                              setNotificationDepartmentFilterQuery('');
                            }}
                            style={({ pressed, hovered }: any) => [
                              styles.userDepartmentOption,
                              {
                                backgroundColor: active ? accentSecondarySoft : panelSurface,
                                borderColor: active ? accentSecondary : panelBorder,
                              },
                              hovered && !active && { opacity: 0.94 },
                              pressed && { opacity: 0.82 },
                            ]}
                          >
                            <Text
                              style={[
                                styles.userDepartmentOptionTitle,
                                { color: active ? accentSecondary : theme.colors.text },
                              ]}
                              numberOfLines={1}
                            >
                              {option.label}
                            </Text>
                            <Text
                              style={[
                                styles.userDepartmentOptionMeta,
                                {
                                  color: active ? accentSecondary : theme.colors.textSecondary,
                                },
                              ]}
                            >
                              {option.count} notification{option.count === 1 ? '' : 's'}
                            </Text>
                          </Pressable>
                        );
                      })
                    ) : (
                      <View style={styles.userDepartmentEmptyWrap}>
                        <Text style={[styles.userDepartmentEmptyText, { color: theme.colors.textSecondary }]}> 
                          No department matches "{notificationDepartmentFilterQuery.trim()}"
                        </Text>
                      </View>
                    )}
                  </ScrollView>
                </View>
              ) : null}
            </View>
          </View>

          {isLoadingNotifications ? (
            <View style={styles.emptyWrap}>
              <ActivityIndicator size="large" color={accentColor} />
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>Loading notifications...</Text>
            </View>
          ) : filteredNotifications.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="notifications-off-outline" size={24} color={theme.colors.textTertiary} />
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No notifications in this filter.</Text>
            </View>
          ) : (
            <View style={styles.notificationList}>
              {filteredNotifications.slice(0, 60).map((entry) => (
                <Pressable
                  key={entry.id}
                  onPress={() => void handleOpenNotification(entry)}
                  style={({ pressed, hovered }: any) => [
                    styles.notificationRow,
                    {
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                    },
                    hovered && { backgroundColor: panelSurface },
                    pressed && { opacity: 0.84 },
                  ]}
                >
                  <View style={[styles.notificationIconWrap, { backgroundColor: accentColorSoft }]}> 
                    <Ionicons
                      name={getInAppNotificationIcon(entry.type)}
                      size={16}
                      color={accentColor}
                    />
                  </View>

                  <View style={styles.notificationMain}> 
                    <View style={styles.notificationMainHeader}>
                      <Text style={[styles.notificationTitle, { color: theme.colors.text }]} numberOfLines={1}>
                        {entry.title}
                      </Text>
                      <Text style={[styles.notificationTime, { color: theme.colors.textTertiary }]}> 
                        {formatNotificationAge(entry.createdAt)}
                      </Text>
                    </View>
                    <Text style={[styles.notificationMessage, { color: theme.colors.textSecondary }]} numberOfLines={2}>
                      {entry.message}
                    </Text>
                    <View style={styles.notificationMetaRow}>
                      <Text style={[styles.notificationMeta, { color: theme.colors.textTertiary }]} numberOfLines={1}>
                        {entry.type.replaceAll('_', ' ')}
                      </Text>
                      <View
                        style={[
                          styles.notificationStateBadge,
                          {
                            backgroundColor: entry.read ? theme.colors.surface : accentColorSoft,
                            borderColor: entry.read ? panelBorder : accentColor + '66',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.notificationStateText,
                            {
                              color: entry.read ? theme.colors.textSecondary : accentColor,
                            },
                          ]}
                        >
                          {entry.read ? 'Read' : 'Unread'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>
    );
  };

  const renderActiveSection = () => {
    if (isDeptHead) {
      return renderUsersSection();
    }

    switch (activeSection) {
      case 'users':
        return renderUsersSection();
      case 'activity':
        return renderActivitySection();
      case 'notifications':
        return renderNotificationsSection();
      case 'overview':
      default:
        return renderOverviewSection();
    }
  };

  if (!canAccessAdminRoom) {
    return (
      <View style={[styles.blockedContainer, { backgroundColor: theme.colors.background }]}> 
        <View style={[styles.blockedCard, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
          <Ionicons name="lock-closed-outline" size={26} color={theme.colors.warning} />
          <Text style={[styles.blockedTitle, { color: theme.colors.text }]}>Access Required</Text>
          <Text style={[styles.blockedText, { color: theme.colors.textSecondary }]}>This account is not allowed to access the management control room.</Text>
          <Pressable
            onPress={() => setShowLogoutModal(true)}
            style={({ pressed }) => [
              styles.blockedButton,
              { backgroundColor: accentColor },
              pressed && { opacity: 0.84 },
            ]}
          >
            <Text style={[styles.blockedButtonText, { color: theme.colors.textInverse }]}>Sign Out</Text>
          </Pressable>
        </View>

        <LogoutConfirmModal
          visible={showLogoutModal}
          onCancel={() => {
            if (!isSigningOut) {
              setShowLogoutModal(false);
            }
          }}
          onConfirm={() => void handleConfirmSignOut()}
          isLoading={isSigningOut}
          message="Sign out of FileFlow admin now?"
        />
      </View>
    );
  }

  const sidebarContent = (
    <View style={styles.sidebarContent}> 
      <View style={[styles.profilePanel, { backgroundColor: panelSurface, borderColor: panelBorder }, glassWebStyle]}> 
        <View style={[styles.profileAvatar, { backgroundColor: accentColor }]}> 
          <Text style={[styles.profileAvatarText, { color: theme.colors.textInverse }]}>{getInitials(user?.name)}</Text>
        </View>
        <View style={styles.profileMeta}> 
          <Text style={[styles.profileName, { color: theme.colors.text }]}>{user?.name || 'Admin User'}</Text>
          <Text style={[styles.profileEmail, { color: theme.colors.textSecondary }]} numberOfLines={1}>{user?.email || 'admin@fileflow.com'}</Text>
          <View
            style={[
              styles.profileRoleBadge,
              { backgroundColor: isDeptHead ? theme.colors.infoLight : theme.colors.successLight },
            ]}
          > 
            <Ionicons
              name={isDeptHead ? 'people-outline' : 'shield-checkmark-outline'}
              size={12}
              color={isDeptHead ? theme.colors.info : theme.colors.success}
            />
            <Text
              style={[
                styles.profileRoleText,
                { color: isDeptHead ? theme.colors.info : theme.colors.success },
              ]}
            >
              {isDeptHead ? 'DEPT HEAD' : 'ADMIN'}
            </Text>
          </View>
        </View>
      </View>

      {renderNavigation(isDesktop ? false : true)}

      {isDesktop && dashboard && (
        <View style={[styles.sidebarStats, { backgroundColor: panelSurface, borderColor: panelBorder }, glassWebStyle]}> 
          <Text style={[styles.sidebarStatsTitle, { color: theme.colors.textSecondary }]}>Realtime Status</Text>
          <View style={styles.sidebarStatRow}> 
            <Text style={[styles.sidebarStatLabel, { color: theme.colors.textSecondary }]}>Users</Text>
            <Text style={[styles.sidebarStatValue, { color: theme.colors.text }]}>{dashboard.kpis.totalUsers}</Text>
          </View>
        </View>
      )}

      <Pressable
        onPress={() => setShowLogoutModal(true)}
        style={({ pressed, hovered }: any) => [
          styles.signOutButton,
          {
            backgroundColor: accentColor,
          },
          hovered && { opacity: 0.92 },
          pressed && { opacity: 0.82 },
        ]}
      >
        <Ionicons name="log-out-outline" size={16} color={theme.colors.textInverse} />
        <Text style={[styles.signOutButtonText, { color: theme.colors.textInverse }]}>Sign Out</Text>
      </Pressable>
    </View>
  );

  const mainHeaderContent = (
    <View style={[styles.mainHeader, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
      <View>
        <Text style={[styles.mainEyebrow, { color: accentColor }]}> 
          {isDeptHead ? 'Department Head Workspace' : 'Neural Admin Deck'}
        </Text>
        <Text style={[styles.mainTitle, { color: theme.colors.text }]}>{sectionTitle}</Text>
        <Text style={[styles.mainSubtitle, { color: theme.colors.textSecondary }]}>{sectionSubtitle}</Text>
      </View>
      <View style={styles.mainActions}> 
        <View
          style={[
            styles.modeToggle,
            {
              backgroundColor: panelSurfaceElevated,
              borderColor: panelBorder,
            },
            isNeonMode && styles.neonToggleBorder,
            glassWebStyle,
          ]}
        >
          {(['classic', 'neon'] as VisualMode[]).map((mode) => {
            const active = visualMode === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => setVisualMode(mode)}
                style={({ pressed, hovered }: any) => [
                  styles.modeToggleButton,
                  {
                    backgroundColor: active ? accentColor : 'transparent',
                  },
                  hovered && !active && { backgroundColor: panelSurface },
                  pressed && { opacity: 0.84 },
                ]}
              >
                <Ionicons
                  name={mode === 'neon' ? 'flash-outline' : 'layers-outline'}
                  size={14}
                  color={active ? theme.colors.textInverse : theme.colors.textSecondary}
                />
                <Text
                  style={[
                    styles.modeToggleText,
                    {
                      color: active ? theme.colors.textInverse : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {mode === 'neon' ? 'Neon Glass' : 'Classic'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!isDeptHead ? (
          <Pressable
            onPress={() => setActiveSection('notifications')}
            style={({ pressed, hovered }: any) => [
              styles.mainSecondaryButton,
              {
                backgroundColor: panelSurfaceElevated,
                borderColor: panelBorder,
              },
              hovered && { opacity: 0.94 },
              pressed && { opacity: 0.84 },
            ]}
          >
            <Ionicons
              name={unreadNotificationCount > 0 ? 'notifications' : 'notifications-outline'}
              size={16}
              color={theme.colors.text}
            />
            <Text style={[styles.mainSecondaryText, { color: theme.colors.text }]}>Notifications</Text>
            {unreadNotificationCount > 0 ? (
              <View style={[styles.mainNotificationBadge, { backgroundColor: accentColor }]}> 
                <Text style={[styles.mainNotificationBadgeText, { color: theme.colors.textInverse }]}> 
                  {unreadNotificationCount > 99 ? '99+' : String(unreadNotificationCount)}
                </Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => {
            loadDashboard(false);
            if (!isDeptHead) {
              void loadNotifications(true);
            }
          }}
          style={({ pressed, hovered }: any) => [
            styles.mainSecondaryButton,
            {
              backgroundColor: panelSurfaceElevated,
              borderColor: panelBorder,
            },
            hovered && { opacity: 0.94 },
            pressed && { opacity: 0.84 },
          ]}
        >
          <Ionicons name="refresh" size={16} color={theme.colors.text} />
          <Text style={[styles.mainSecondaryText, { color: theme.colors.text }]}>Refresh</Text>
        </Pressable>
        {activeSection === 'users' && canManageUserAccounts ? (
          <Pressable
            onPress={openCreateUserModal}
            style={({ pressed, hovered }: any) => [
              styles.mainPrimaryButton,
              { backgroundColor: accentColor },
              hovered && { opacity: 0.94 },
              pressed && { opacity: 0.84 },
            ]}
          >
            <Ionicons name="add" size={16} color={theme.colors.textInverse} />
            <Text style={[styles.mainPrimaryText, { color: theme.colors.textInverse }]}>Add User</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  const mainBodyContent = isLoading ? (
    <View style={[styles.loadingCard, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
      <LoadingSkeleton variant="cards" count={4} style={styles.loadingSkeletonInset} />
    </View>
  ) : dashboard ? (
    <Animated.View
      style={{
        opacity: revealOpacity,
        transform: [{ translateY: revealTranslate }],
      }}
    >
      {renderActiveSection()}
    </Animated.View>
  ) : (
    <View style={[styles.loadingCard, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
      <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>No dashboard data available.</Text>
    </View>
  );

  const mainContent = (
    <>
      {mainHeaderContent}
      {mainBodyContent}
    </>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}> 
      <View pointerEvents="none" style={styles.backgroundLayer}> 
        <View style={[styles.backgroundOrb, styles.backgroundOrbOne, { backgroundColor: orbPrimary }]} />
        <View style={[styles.backgroundOrb, styles.backgroundOrbTwo, { backgroundColor: orbSecondary }]} />
      </View>

      {isDesktop ? (
        <View
          style={{
            flex: 1,
            paddingTop: insets.top + spacing.md,
            paddingBottom: insets.bottom + spacing.md,
            paddingHorizontal: spacing.lg,
            flexDirection: 'row',
            gap: spacing.lg,
          }}
        >
          <View style={[styles.sidebar, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
            {sidebarContent}
          </View>

          <ScrollView
            style={styles.mainScroll}
            contentContainerStyle={styles.mainScrollContent}
            stickyHeaderIndices={[0]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleWorkspaceRefresh}
                tintColor={accentColor}
              />
            }
          >
            <View style={[styles.mainHeaderStickyWrap, { backgroundColor: theme.colors.background }]}>
              {mainHeaderContent}
            </View>
            {mainBodyContent}
          </ScrollView>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingTop: insets.top + spacing.md,
            paddingBottom: insets.bottom + spacing.xxl,
            paddingHorizontal: spacing.lg,
            gap: spacing.lg,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleWorkspaceRefresh}
              tintColor={accentColor}
            />
          }
        >
          <View style={[styles.mobileSidebar, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}> 
            {sidebarContent}
          </View>
          {mainContent}
        </ScrollView>
      )}

      <Modal
        visible={Boolean(selectedTimelineEntry)}
        transparent
        animationType="fade"
        onRequestClose={closeTimelineEntryModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeTimelineEntryModal}>
          <Pressable
            style={[
              styles.modalCard,
              styles.activityDetailModalCard,
              { backgroundColor: panelSurface, borderColor: panelBorder },
              glassShadowStyle,
              glassWebStyle,
            ]}
            onPress={() => {
              // Keep modal open while interacting with content.
            }}
          >
            {selectedTimelineEntry ? (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.activityDetailHeaderMain}>
                    <View
                      style={[
                        styles.activityDetailIconWrap,
                        {
                          backgroundColor: accentColorSoft,
                          borderColor: panelBorder,
                        },
                      ]}
                    >
                      <Ionicons
                        name={getActivityEntryIcon(selectedTimelineEntry.action)}
                        size={18}
                        color={accentColor}
                      />
                    </View>
                    <View style={styles.activityDetailHeaderText}>
                      <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Activity details</Text>
                      <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}>Review what happened before opening the related user profile.</Text>
                    </View>
                  </View>

                  <Pressable onPress={closeTimelineEntryModal} style={({ pressed }) => [pressed && { opacity: 0.7 }]}> 
                    <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
                  </Pressable>
                </View>

                <View
                  style={[
                    styles.activityDetailHero,
                    {
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                    },
                  ]}
                >
                  <Text style={[styles.activityDetailEyebrow, { color: accentColor }]}>
                    {selectedTimelineEntry.action.replaceAll('_', ' ')}
                  </Text>
                  <Text style={[styles.activityDetailTitle, { color: theme.colors.text }]}>
                    {getActivityEntryTitle(selectedTimelineEntry)}
                  </Text>
                  <Text style={[styles.activityDetailSummary, { color: theme.colors.textSecondary }]}> 
                    {getActivityEntrySummary(selectedTimelineEntry)}
                  </Text>
                  <View style={styles.activityDetailBadgeRow}>
                    <View
                      style={[
                        styles.activityDetailBadge,
                        { backgroundColor: accentColorSoft, borderColor: panelBorder },
                      ]}
                    >
                      <Text style={[styles.activityDetailBadgeText, { color: accentColor }]}>Action: {humanizeActivityValue(selectedTimelineEntry.action)}</Text>
                    </View>
                    {selectedTimelineEntryAudit.scope ? (
                      <View
                        style={[
                          styles.activityDetailBadge,
                          { backgroundColor: panelSurface, borderColor: panelBorder },
                        ]}
                      >
                        <Text style={[styles.activityDetailBadgeText, { color: theme.colors.textSecondary }]}>Scope: {humanizeActivityValue(selectedTimelineEntryAudit.scope)}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View style={styles.activityDetailGrid}>
                  <View
                    style={[
                      styles.activityDetailInfoCard,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailLabel, { color: theme.colors.textTertiary }]}>Actor</Text>
                    <Text style={[styles.activityDetailValue, { color: theme.colors.text }]}> 
                      {selectedTimelineEntry.actor}
                    </Text>
                    <Text style={[styles.activityDetailSubvalue, { color: theme.colors.textSecondary }]}> 
                      {selectedTimelineActorAccount
                        ? `Role: ${humanizeActivityValue(selectedTimelineActorAccount.orgRole || selectedTimelineActorAccount.role)}`
                        : 'Role: Not available'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.activityDetailInfoCard,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailLabel, { color: theme.colors.textTertiary }]}>Target</Text>
                    <Text style={[styles.activityDetailValue, { color: theme.colors.text }]}> 
                      {selectedTimelineEntry.itemName}
                    </Text>
                    <Text style={[styles.activityDetailSubvalue, { color: theme.colors.textSecondary }]}> 
                      {selectedTimelineTargetAccount
                        ? `Target role: ${humanizeActivityValue(selectedTimelineTargetAccount.orgRole || selectedTimelineTargetAccount.role)}`
                        : isUserActivityEntry(selectedTimelineEntry) && selectedTimelineEntryAudit.role
                          ? `Target role: ${humanizeActivityValue(selectedTimelineEntryAudit.role)}`
                          : `Type: ${isUserActivityEntry(selectedTimelineEntry) ? 'User account' : 'Drive item'}`}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.activityDetailInfoCard,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailLabel, { color: theme.colors.textTertiary }]}>Time</Text>
                    <Text style={[styles.activityDetailValue, { color: theme.colors.text }]}> 
                      {formatDateTime(selectedTimelineEntry.timestamp)}
                    </Text>
                    <Text style={[styles.activityDetailSubvalue, { color: theme.colors.textSecondary }]}> 
                      Logged on {formatDate(selectedTimelineEntry.timestamp)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.activityDetailInfoCard,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailLabel, { color: theme.colors.textTertiary }]}>Interpretation</Text>
                    <Text style={[styles.activityDetailValue, { color: theme.colors.text }]}> 
                      {selectedTimelineEntryAudit.message || 'No extra explanation available.'}
                    </Text>
                    {selectedTimelineEntryAudit.scope || selectedTimelineEntryAudit.role ? (
                      <Text style={[styles.activityDetailSubvalue, { color: theme.colors.textSecondary }]}> 
                        {[
                          selectedTimelineEntryAudit.scope
                            ? `Audit scope: ${humanizeActivityValue(selectedTimelineEntryAudit.scope)}`
                            : null,
                          selectedTimelineEntryAudit.role
                            ? `Audit role: ${humanizeActivityValue(selectedTimelineEntryAudit.role)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' - ')}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View
                  style={[
                    styles.activityDetailExplanation,
                    { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                  ]}
                >
                  <Text style={[styles.activityDetailSectionTitle, { color: theme.colors.text }]}>What this activity means</Text>
                  <Text style={[styles.activityDetailExplanationText, { color: theme.colors.textSecondary }]}> 
                    {selectedTimelineEntryAudit.message
                      ? selectedTimelineEntryAudit.message
                      : 'This timeline item records a platform event. Open the user profile if you want to inspect the account involved.'}
                  </Text>
                  <View style={styles.activityDetailDefinitionList}>
                    <View style={styles.activityDetailDefinitionRow}>
                      <Text style={[styles.activityDetailDefinitionLabel, { color: theme.colors.textTertiary }]}>Activity ID</Text>
                      <Text style={[styles.activityDetailDefinitionValue, { color: theme.colors.textSecondary }]}>{selectedTimelineEntry.id}</Text>
                    </View>
                    <View style={styles.activityDetailDefinitionRow}>
                      <Text style={[styles.activityDetailDefinitionLabel, { color: theme.colors.textTertiary }]}>System action</Text>
                      <Text style={[styles.activityDetailDefinitionValue, { color: theme.colors.textSecondary }]}>{selectedTimelineEntry.action}</Text>
                    </View>
                    <View style={styles.activityDetailDefinitionRow}>
                      <Text style={[styles.activityDetailDefinitionLabel, { color: theme.colors.textTertiary }]}>Raw details</Text>
                      <Text style={[styles.activityDetailDefinitionValue, { color: theme.colors.textSecondary }]}>
                        {selectedTimelineEntryAudit.message || 'No raw details captured.'}
                      </Text>
                    </View>
                  </View>
                </View>

                {!selectedTimelineActorAccount ? (
                  <View style={[styles.activityDetailNotice, { backgroundColor: theme.colors.warningLight, borderColor: theme.colors.warning }]}> 
                    <Ionicons name="information-circle-outline" size={16} color={theme.colors.warning} />
                    <Text style={[styles.activityDetailNoticeText, { color: theme.colors.textSecondary }]}> 
                      No matching admin user profile is available for this actor, so profile navigation is disabled.
                    </Text>
                  </View>
                ) : null}

                <View style={styles.activityDetailFooter}>
                  <Pressable
                    onPress={closeTimelineEntryModal}
                    style={({ pressed, hovered }: any) => [
                      styles.activityDetailSecondaryButton,
                      {
                        backgroundColor: panelSurfaceElevated,
                        borderColor: panelBorder,
                      },
                      hovered && { opacity: 0.94 },
                      pressed && { opacity: 0.84 },
                    ]}
                  >
                    <Text style={[styles.activityDetailSecondaryButtonText, { color: theme.colors.textSecondary }]}>Exit</Text>
                  </Pressable>
                  <Pressable
                    onPress={openSelectedTimelineActorProfile}
                    disabled={!selectedTimelineActorAccount}
                    style={({ pressed, hovered }: any) => [
                      styles.activityDetailPrimaryButton,
                      { backgroundColor: accentColor },
                      hovered && selectedTimelineActorAccount && { opacity: 0.94 },
                      pressed && selectedTimelineActorAccount && { opacity: 0.84 },
                      !selectedTimelineActorAccount && { opacity: 0.45 },
                    ]}
                  >
                    <Ionicons name="person-circle-outline" size={16} color={theme.colors.textInverse} />
                    <Text style={[styles.activityDetailPrimaryButtonText, { color: theme.colors.textInverse }]}>Go to user profile</Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={Boolean(selectedNotificationEntry)}
        transparent
        animationType="fade"
        onRequestClose={closeNotificationModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeNotificationModal}>
          <Pressable
            style={[
              styles.modalCard,
              styles.notificationDetailModalCard,
              { backgroundColor: panelSurface, borderColor: panelBorder },
              glassShadowStyle,
              glassWebStyle,
            ]}
            onPress={() => {
              // Keep modal open while interacting with content.
            }}
          >
            {selectedNotificationEntry ? (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.activityDetailHeaderMain}>
                    <View
                      style={[
                        styles.activityDetailIconWrap,
                        {
                          backgroundColor: accentColorSoft,
                          borderColor: panelBorder,
                        },
                      ]}
                    >
                      <Ionicons
                        name={getInAppNotificationIcon(selectedNotificationEntry.type)}
                        size={18}
                        color={accentColor}
                      />
                    </View>
                    <View style={styles.activityDetailHeaderText}>
                      <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Notification details</Text>
                      <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}>Review the alert first, then decide if you want to preview the linked file.</Text>
                    </View>
                  </View>

                  <Pressable onPress={closeNotificationModal} style={({ pressed }) => [pressed && { opacity: 0.7 }]}>
                    <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
                  </Pressable>
                </View>

                <View
                  style={[
                    styles.activityDetailHero,
                    {
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                    },
                  ]}
                >
                  <Text style={[styles.activityDetailEyebrow, { color: accentColor }]}>
                    {selectedNotificationEntry.type.replaceAll('_', ' ')}
                  </Text>
                  <Text style={[styles.activityDetailTitle, { color: theme.colors.text }]}> 
                    {selectedNotificationEntry.title}
                  </Text>
                  <Text style={[styles.activityDetailSummary, { color: theme.colors.textSecondary }]}> 
                    {selectedNotificationEntry.message}
                  </Text>
                </View>

                <View style={styles.activityDetailGrid}>
                  <View
                    style={[
                      styles.activityDetailInfoCard,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailLabel, { color: theme.colors.textTertiary }]}>Notification type</Text>
                    <Text style={[styles.activityDetailValue, { color: theme.colors.text }]}> 
                      {selectedNotificationEntry.type.replaceAll('_', ' ')}
                    </Text>
                    <Text style={[styles.activityDetailSubvalue, { color: theme.colors.textSecondary }]}> 
                      {selectedNotificationEntry.read ? 'Status: Read' : 'Status: Unread'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.activityDetailInfoCard,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailLabel, { color: theme.colors.textTertiary }]}>Created</Text>
                    <Text style={[styles.activityDetailValue, { color: theme.colors.text }]}> 
                      {formatDateTime(selectedNotificationEntry.createdAt)}
                    </Text>
                    <Text style={[styles.activityDetailSubvalue, { color: theme.colors.textSecondary }]}> 
                      {formatNotificationAge(selectedNotificationEntry.createdAt)}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.activityDetailInfoCard,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailLabel, { color: theme.colors.textTertiary }]}>Linked file</Text>
                    <Text style={[styles.activityDetailValue, { color: theme.colors.text }]}> 
                      {selectedNotificationEntry.itemName || 'No file linked'}
                    </Text>
                    {!selectedNotificationEntry.itemId ? (
                      <Text style={[styles.activityDetailSubvalue, { color: theme.colors.textSecondary }]}> 
                        This notification has no preview target.
                      </Text>
                    ) : null}
                  </View>
                </View>

                {selectedNotificationEntry.actorEmail ? (
                  <View
                    style={[
                      styles.activityDetailExplanation,
                      { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                    ]}
                  >
                    <Text style={[styles.activityDetailSectionTitle, { color: theme.colors.text }]}>Actor information</Text>
                    <Text style={[styles.activityDetailExplanationText, { color: theme.colors.textSecondary }]}> 
                      Triggered by {selectedNotificationEntry.actorEmail}.
                    </Text>
                  </View>
                ) : null}

                <View
                  style={[
                    styles.activityDetailExplanation,
                    { backgroundColor: panelSurfaceElevated, borderColor: panelBorder },
                  ]}
                >
                  <Text style={[styles.activityDetailSectionTitle, { color: theme.colors.text }]}>Preview this uploaded file?</Text>
                  <Text style={[styles.activityDetailExplanationText, { color: theme.colors.textSecondary }]}> 
                    {selectedNotificationEntry.itemId
                      ? 'You can open the file preview now, or close this dialog and stay in notifications.'
                      : 'This notification is informational only, so there is no file preview attached.'}
                  </Text>
                </View>

                <View style={styles.activityDetailFooter}>
                  <Pressable
                    onPress={closeNotificationModal}
                    disabled={isOpeningNotificationTarget}
                    style={({ pressed, hovered }: any) => [
                      styles.activityDetailSecondaryButton,
                      {
                        backgroundColor: panelSurfaceElevated,
                        borderColor: panelBorder,
                      },
                      hovered && { opacity: 0.94 },
                      pressed && { opacity: 0.84 },
                      isOpeningNotificationTarget && { opacity: 0.5 },
                    ]}
                  >
                    <Text style={[styles.activityDetailSecondaryButtonText, { color: theme.colors.textSecondary }]}>Exit</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handlePreviewNotificationTarget()}
                    disabled={!selectedNotificationEntry.itemId || isOpeningNotificationTarget}
                    style={({ pressed, hovered }: any) => [
                      styles.activityDetailPrimaryButton,
                      { backgroundColor: accentColor },
                      hovered && selectedNotificationEntry.itemId && !isOpeningNotificationTarget && { opacity: 0.94 },
                      pressed && selectedNotificationEntry.itemId && !isOpeningNotificationTarget && { opacity: 0.84 },
                      (!selectedNotificationEntry.itemId || isOpeningNotificationTarget) && { opacity: 0.45 },
                    ]}
                  >
                    {isOpeningNotificationTarget ? (
                      <ActivityIndicator size="small" color={theme.colors.textInverse} />
                    ) : (
                      <>
                        <Ionicons name="eye-outline" size={16} color={theme.colors.textInverse} />
                        <Text style={[styles.activityDetailPrimaryButtonText, { color: theme.colors.textInverse }]}>Preview file</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={isDepartmentOptionModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeDepartmentOptionModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeDepartmentOptionModal}>
          <Pressable
            style={[
              styles.modalCard,
              styles.departmentModalCard,
              { backgroundColor: panelSurface, borderColor: panelBorder },
              glassShadowStyle,
              glassWebStyle,
            ]}
            onPress={() => {
              // Keep modal open while interacting with content.
            }}
          >
            <View style={styles.modalHeader}> 
              <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Manage Departments</Text>
              <Pressable
                onPress={closeDepartmentOptionModal}
                disabled={isManagingDepartmentOptions}
                style={({ pressed }) => [pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}> 
              Add or remove department options used in account assignment.
            </Text>

            <View style={styles.modalFieldGroup}> 
              <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Department name</Text>
              <TextInput
                value={newDepartmentOptionName}
                onChangeText={setNewDepartmentOptionName}
                placeholder="e.g. Engineering"
                placeholderTextColor={theme.colors.inputPlaceholder}
                autoFocus
                style={[
                  styles.modalInput,
                  {
                    color: theme.colors.text,
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                ]}
              />
            </View>

            <View style={styles.modalFieldGroup}>
              <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Existing departments</Text>

              <View style={styles.departmentOptionToolbar}>
                <View style={styles.departmentOptionToolbarLeft}>
                  <Pressable
                    onPress={toggleSelectAllDepartmentOptions}
                    disabled={isManagingDepartmentOptions || sortedDepartmentOptionsCatalog.length === 0}
                    style={({ pressed, hovered }: any) => [
                      styles.departmentOptionSelectButton,
                      {
                        borderColor: panelBorder,
                        backgroundColor: panelSurfaceElevated,
                      },
                      hovered && !isManagingDepartmentOptions && { opacity: 0.94 },
                      pressed && !isManagingDepartmentOptions && { opacity: 0.84 },
                      (isManagingDepartmentOptions || sortedDepartmentOptionsCatalog.length === 0) && {
                        opacity: 0.5,
                      },
                    ]}
                  >
                    <Ionicons
                      name={areAllDepartmentOptionsSelected ? 'checkbox' : 'square-outline'}
                      size={14}
                      color={areAllDepartmentOptionsSelected ? accentColor : theme.colors.textSecondary}
                    />
                    <Text style={[styles.departmentOptionSelectText, { color: theme.colors.textSecondary }]}> 
                      {areAllDepartmentOptionsSelected ? 'Unselect all' : 'Select all'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setSelectedDepartmentOptionIds([])}
                    disabled={selectedDepartmentOptionIds.length === 0 || isManagingDepartmentOptions}
                    style={({ pressed, hovered }: any) => [
                      styles.departmentOptionSelectButton,
                      {
                        borderColor: panelBorder,
                        backgroundColor: panelSurfaceElevated,
                      },
                      hovered && selectedDepartmentOptionIds.length > 0 && !isManagingDepartmentOptions && {
                        opacity: 0.94,
                      },
                      pressed && selectedDepartmentOptionIds.length > 0 && !isManagingDepartmentOptions && {
                        opacity: 0.84,
                      },
                      (selectedDepartmentOptionIds.length === 0 || isManagingDepartmentOptions) && {
                        opacity: 0.45,
                      },
                    ]}
                  >
                    <Text style={[styles.departmentOptionSelectText, { color: theme.colors.textSecondary }]}> 
                      Clear
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.departmentOptionToolbarRight}>
                  <Text style={[styles.departmentOptionSelectedCount, { color: theme.colors.textSecondary }]}> 
                    {selectedDepartmentOptionIds.length} selected
                  </Text>

                  <Pressable
                    onPress={() => void handleDeleteSelectedDepartmentOptions()}
                    disabled={selectedDepartmentOptionIds.length === 0 || isManagingDepartmentOptions}
                    style={({ pressed, hovered }: any) => [
                      styles.departmentOptionBulkDeleteButton,
                      {
                        borderColor: theme.colors.danger,
                        backgroundColor: theme.colors.dangerLight,
                      },
                      hovered && selectedDepartmentOptionIds.length > 0 && !isManagingDepartmentOptions && {
                        opacity: 0.94,
                      },
                      pressed && selectedDepartmentOptionIds.length > 0 && !isManagingDepartmentOptions && {
                        opacity: 0.84,
                      },
                      (selectedDepartmentOptionIds.length === 0 || isManagingDepartmentOptions) && {
                        opacity: 0.5,
                      },
                    ]}
                  >
                    {isDeletingSelectedDepartmentOptions ? (
                      <ActivityIndicator size="small" color={theme.colors.danger} />
                    ) : (
                      <>
                        <Ionicons name="trash-outline" size={13} color={theme.colors.danger} />
                        <Text style={[styles.departmentOptionBulkDeleteText, { color: theme.colors.danger }]}> 
                          Delete selected
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </View>

              <ScrollView
                style={styles.departmentOptionList}
                contentContainerStyle={styles.departmentOptionListContent}
                nestedScrollEnabled
                showsVerticalScrollIndicator
              >
                {sortedDepartmentOptionsCatalog.length > 0 ? (
                  sortedDepartmentOptionsCatalog.map((option) => {
                      const deleting = deletingDepartmentOptionId === option.id;
                      const selected = selectedDepartmentOptionIdSet.has(option.id);

                      return (
                        <View
                          key={option.id}
                          style={[
                            styles.departmentOptionRow,
                            {
                              borderColor: selected ? accentColor : panelBorder,
                              backgroundColor: selected ? accentColorSoft : panelSurfaceElevated,
                            },
                          ]}
                        >
                          <View style={styles.departmentOptionRowLeft}>
                            <Pressable
                              onPress={() => toggleDepartmentOptionSelection(option.id)}
                              disabled={isManagingDepartmentOptions}
                              style={({ pressed }) => [
                                styles.departmentOptionCheckButton,
                                pressed && !isManagingDepartmentOptions && { opacity: 0.8 },
                                isManagingDepartmentOptions && { opacity: 0.5 },
                              ]}
                            >
                              <Ionicons
                                name={selected ? 'checkbox' : 'square-outline'}
                                size={18}
                                color={selected ? accentColor : theme.colors.textTertiary}
                              />
                            </Pressable>

                            <View style={styles.departmentOptionMeta}>
                              <Text style={[styles.departmentOptionName, { color: theme.colors.text }]} numberOfLines={1}>
                                {option.name}
                              </Text>
                              {option.createdBy ? (
                                <Text
                                  style={[styles.departmentOptionMetaText, { color: theme.colors.textTertiary }]}
                                  numberOfLines={1}
                                >
                                  Added by {option.createdBy}
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          <Pressable
                            onPress={() => void handleDeleteDepartmentOption(option)}
                            disabled={isManagingDepartmentOptions}
                            style={({ pressed, hovered }: any) => [
                              styles.departmentOptionDeleteButton,
                              {
                                borderColor: theme.colors.danger,
                                backgroundColor: theme.colors.dangerLight,
                              },
                              hovered && !deleting && { opacity: 0.94 },
                              pressed && !deleting && { opacity: 0.84 },
                              isManagingDepartmentOptions && {
                                opacity: deleting ? 0.85 : 0.5,
                              },
                            ]}
                          >
                            {deleting ? (
                              <ActivityIndicator size="small" color={theme.colors.danger} />
                            ) : (
                              <>
                                <Ionicons name="trash-outline" size={13} color={theme.colors.danger} />
                                <Text
                                  style={[styles.departmentOptionDeleteText, { color: theme.colors.danger }]}
                                >
                                  Delete
                                </Text>
                              </>
                            )}
                          </Pressable>
                        </View>
                      );
                    })
                ) : (
                  <View style={styles.departmentOptionEmptyWrap}>
                    <Text style={[styles.departmentOptionEmptyText, { color: theme.colors.textSecondary }]}> 
                      No department options yet.
                    </Text>
                  </View>
                )}
              </ScrollView>
            </View>

            <View style={styles.modalActions}> 
              <Pressable
                onPress={closeDepartmentOptionModal}
                disabled={isManagingDepartmentOptions}
                style={({ pressed, hovered }: any) => [
                  styles.modalSecondaryButton,
                  {
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                ]}
              >
                <Text style={[styles.modalSecondaryText, { color: theme.colors.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveDepartmentOption}
                disabled={isManagingDepartmentOptions}
                style={({ pressed, hovered }: any) => [
                  styles.modalPrimaryButton,
                  {
                    backgroundColor: accentColor,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                  isManagingDepartmentOptions && { opacity: 0.6 },
                ]}
              >
                {isAddingDepartmentOption ? (
                  <ActivityIndicator size="small" color={theme.colors.textInverse} />
                ) : (
                  <Text style={[styles.modalPrimaryText, { color: theme.colors.textInverse }]}>Save Department</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={isChecklistModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeChecklistModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeChecklistModal}>
          <Pressable
            style={[
              styles.modalCard,
              styles.checklistModalCard,
              { backgroundColor: panelSurface, borderColor: panelBorder },
              glassShadowStyle,
              glassWebStyle,
            ]}
            onPress={() => {
              // Keep modal open while interacting with content.
            }}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Checklist Templates</Text>
              <Pressable
                onPress={closeChecklistModal}
                disabled={isSavingChecklistTemplate || isAssigningChecklistTemplate}
                style={({ pressed }) => [pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}>Create reusable templates and assign them to the currently selected employees. BAC templates automatically route to BAC secretariat after department-head approval.</Text>

            <ScrollView
              style={styles.checklistModalScroll}
              contentContainerStyle={styles.checklistModalContent}
              showsVerticalScrollIndicator
            >
              <View
                style={[
                  styles.checklistSummaryCard,
                  { borderColor: panelBorder, backgroundColor: panelSurfaceElevated },
                ]}
              >
                <Text style={[styles.checklistSummaryTitle, { color: theme.colors.text }]}>Selection summary</Text>
                <Text style={[styles.checklistSummaryText, { color: theme.colors.textSecondary }]}>Eligible employees selected: {selectedChecklistEligibleUsers.length}</Text>
                <Text style={[styles.checklistSummaryText, { color: theme.colors.textSecondary }]}>Only employee accounts receive assigned checklists.</Text>
              </View>

              <View style={styles.modalFieldGroup}>
                <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Saved templates</Text>
                <View style={styles.checklistTemplateList}>
                  {checklistTemplates.length > 0 ? (
                    checklistTemplates.map((template) => {
                      const selected = selectedChecklistTemplateId === template.id;
                      const itemCount = template.items.length;

                      return (
                        <Pressable
                          key={template.id}
                          onPress={() => setSelectedChecklistTemplateId(template.id)}
                          style={({ pressed, hovered }: any) => [
                            styles.checklistTemplateRow,
                            {
                              borderColor: selected ? accentColor : panelBorder,
                              backgroundColor: selected ? accentColorSoft : panelSurfaceElevated,
                            },
                            hovered && { opacity: 0.96 },
                            pressed && { opacity: 0.84 },
                          ]}
                        >
                          <View style={styles.checklistTemplateRowMain}>
                            <Text style={[styles.checklistTemplateName, { color: theme.colors.text }]} numberOfLines={1}>
                              {template.name}
                            </Text>
                            <Text
                              style={[styles.checklistTemplateMeta, { color: theme.colors.textSecondary }]}
                              numberOfLines={2}
                            >
                              {template.workflowType === 'bac'
                                ? 'BAC final approval'
                                : 'Department-head final approval'}{' '}
                              • {itemCount} item{itemCount === 1 ? '' : 's'}
                            </Text>
                          </View>
                          <Ionicons
                            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                            size={18}
                            color={selected ? accentColor : theme.colors.textTertiary}
                          />
                        </Pressable>
                      );
                    })
                  ) : (
                    <View
                      style={[
                        styles.checklistEmptyState,
                        { borderColor: panelBorder, backgroundColor: panelSurfaceElevated },
                      ]}
                    >
                      <Text style={[styles.checklistEmptyText, { color: theme.colors.textSecondary }]}>No checklist templates yet. Create your first one below.</Text>
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.modalFieldGroup}>
                <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>New template name</Text>
                <TextInput
                  value={checklistTemplateForm.name}
                  onChangeText={(value) => setChecklistTemplateForm((current) => ({ ...current, name: value }))}
                  placeholder="BAC Goods Procurement Checklist"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  style={[
                    styles.modalInput,
                    {
                      color: theme.colors.text,
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                    },
                  ]}
                />
              </View>

              <View style={styles.modalFieldGroup}>
                <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Workflow</Text>
                <View style={styles.roleSwitcher}>
                  {([
                    { key: 'normal', label: 'NORMAL' },
                    { key: 'bac', label: 'BAC' },
                  ] as Array<{ key: ChecklistWorkflowType; label: string }>).map((option) => {
                    const selected = checklistTemplateForm.workflowType === option.key;

                    return (
                      <Pressable
                        key={option.key}
                        onPress={() =>
                          setChecklistTemplateForm((current) => ({ ...current, workflowType: option.key }))
                        }
                        style={[
                          styles.roleSwitchButton,
                          {
                            borderColor: selected ? accentColor : panelBorder,
                            backgroundColor: selected ? accentColorSoft : panelSurfaceElevated,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.roleSwitchButtonText, { color: selected ? accentColor : theme.colors.text }]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.modalFieldGroup}>
                <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Description</Text>
                <TextInput
                  value={checklistTemplateForm.description}
                  onChangeText={(value) => setChecklistTemplateForm((current) => ({ ...current, description: value }))}
                  placeholder="Explain what this checklist is for"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  multiline
                  style={[
                    styles.modalInput,
                    styles.checklistMultilineInput,
                    {
                      color: theme.colors.text,
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                    },
                  ]}
                />
              </View>

              <View style={styles.modalFieldGroup}>
                <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Department scope</Text>
                <TextInput
                  value={checklistTemplateForm.departmentScope}
                  onChangeText={(value) => setChecklistTemplateForm((current) => ({ ...current, departmentScope: value }))}
                  placeholder="Optional department"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  style={[
                    styles.modalInput,
                    {
                      color: theme.colors.text,
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                    },
                  ]}
                />
              </View>

              <View style={styles.modalFieldGroup}>
                <View style={styles.checklistItemsHeader}>
                  <Text style={[styles.modalLabel, { color: theme.colors.textSecondary, marginBottom: 0 }]}>Checklist items</Text>
                  <Pressable onPress={addChecklistTemplateDraftItem} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
                    <Text style={[styles.checklistInlineActionText, { color: accentColor }]}>+ Add item</Text>
                  </Pressable>
                </View>
                <View style={styles.checklistDraftList}>
                  {checklistTemplateForm.items.map((draftItem, index) => (
                    <View
                      key={draftItem.id}
                      style={[
                        styles.checklistDraftCard,
                        { borderColor: panelBorder, backgroundColor: panelSurfaceElevated },
                      ]}
                    >
                      <View style={styles.checklistDraftHeader}>
                        <Text style={[styles.checklistDraftIndex, { color: theme.colors.textSecondary }]}>Item {index + 1}</Text>
                        <Pressable
                          onPress={() =>
                            updateChecklistTemplateDraftItem(draftItem.id, {
                              isRequired: !draftItem.isRequired,
                            })
                          }
                          style={({ pressed }) => [pressed && { opacity: 0.8 }]}
                        >
                          <Text
                            style={[
                              styles.checklistInlineActionText,
                              { color: draftItem.isRequired ? accentSecondary : theme.colors.textSecondary },
                            ]}
                          >
                            {draftItem.isRequired ? 'Required' : 'Optional'}
                          </Text>
                        </Pressable>
                      </View>

                      <TextInput
                        value={draftItem.label}
                        onChangeText={(value) => updateChecklistTemplateDraftItem(draftItem.id, { label: value })}
                        placeholder="Checklist item label"
                        placeholderTextColor={theme.colors.inputPlaceholder}
                        style={[
                          styles.modalInput,
                          styles.checklistDraftInput,
                          {
                            color: theme.colors.text,
                            backgroundColor: panelSurface,
                            borderColor: panelBorder,
                          },
                        ]}
                      />

                      <TextInput
                        value={draftItem.instructions}
                        onChangeText={(value) =>
                          updateChecklistTemplateDraftItem(draftItem.id, { instructions: value })
                        }
                        placeholder="Optional instructions"
                        placeholderTextColor={theme.colors.inputPlaceholder}
                        multiline
                        style={[
                          styles.modalInput,
                          styles.checklistDraftNotesInput,
                          {
                            color: theme.colors.text,
                            backgroundColor: panelSurface,
                            borderColor: panelBorder,
                          },
                        ]}
                      />

                      {checklistTemplateForm.items.length > 1 ? (
                        <Pressable
                          onPress={() => removeChecklistTemplateDraftItem(draftItem.id)}
                          style={({ pressed }) => [pressed && { opacity: 0.8 }]}
                        >
                          <Text style={[styles.checklistInlineActionText, { color: theme.colors.danger }]}>Remove item</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                </View>
              </View>
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                onPress={handleCreateChecklistTemplate}
                disabled={isSavingChecklistTemplate || isAssigningChecklistTemplate}
                style={({ pressed, hovered }: any) => [
                  styles.modalSecondaryButton,
                  {
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                  (isSavingChecklistTemplate || isAssigningChecklistTemplate) && { opacity: 0.6 },
                ]}
              >
                {isSavingChecklistTemplate ? (
                  <ActivityIndicator size="small" color={theme.colors.text} />
                ) : (
                  <Text style={[styles.modalSecondaryText, { color: theme.colors.text }]}>Save Template</Text>
                )}
              </Pressable>
              <Pressable
                onPress={handleAssignChecklistTemplate}
                disabled={isSavingChecklistTemplate || isAssigningChecklistTemplate}
                style={({ pressed, hovered }: any) => [
                  styles.modalPrimaryButton,
                  {
                    backgroundColor: accentColor,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                  (isSavingChecklistTemplate || isAssigningChecklistTemplate) && { opacity: 0.6 },
                ]}
              >
                {isAssigningChecklistTemplate ? (
                  <ActivityIndicator size="small" color={theme.colors.textInverse} />
                ) : (
                  <Text style={[styles.modalPrimaryText, { color: theme.colors.textInverse }]}>Assign to Selected</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={isUserModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeUserModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeUserModal}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: panelSurface, borderColor: panelBorder }, glassShadowStyle, glassWebStyle]}
            onPress={() => {
              // Keep modal open when interacting with content.
            }}
          >
            <View style={styles.modalHeader}> 
              <Text style={[styles.modalTitle, { color: theme.colors.text }]}>{editingUser ? 'Edit User' : 'Create User'}</Text>
              <Pressable onPress={closeUserModal} disabled={isSavingUser} style={({ pressed }) => [pressed && { opacity: 0.7 }]}>
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

              <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}> 
              {editingUser
                ? 'Update account details. Password changes here are managed separately from this form.'
                : isDeptHead
                  ? 'Create a new employee account for your department.'
                  : 'Create an employee, department head, or admin account.'}
            </Text>

            <View style={styles.modalFieldGroup}> 
              <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Name</Text>
              <TextInput
                value={userForm.name}
                onChangeText={(value) => setUserForm((current) => ({ ...current, name: value }))}
                placeholder="Full name"
                placeholderTextColor={theme.colors.inputPlaceholder}
                style={[
                  styles.modalInput,
                  {
                    color: theme.colors.text,
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                ]}
              />
            </View>

            <View style={styles.modalFieldGroup}> 
              <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Email</Text>
              <TextInput
                value={userForm.email}
                onChangeText={(value) => setUserForm((current) => ({ ...current, email: value }))}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="user@example.com"
                placeholderTextColor={theme.colors.inputPlaceholder}
                style={[
                  styles.modalInput,
                  {
                    color: theme.colors.text,
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                ]}
              />
            </View>

            <View style={styles.modalFieldGroup}> 
              <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Department</Text>
              <Pressable
                onPress={() => setIsDepartmentDropdownOpen((previous) => !previous)}
                accessibilityRole="button"
                accessibilityLabel="Select department"
                style={({ pressed, hovered }: any) => [
                  styles.departmentPickerTrigger,
                  {
                    borderColor: panelBorder,
                    backgroundColor: panelSurfaceElevated,
                  },
                  hovered && { opacity: 0.95 },
                  pressed && { opacity: 0.84 },
                ]}
              >
                <Text
                  style={[
                    styles.departmentPickerValue,
                    {
                      color: userForm.department.trim()
                        ? theme.colors.text
                        : theme.colors.inputPlaceholder,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {userForm.department.trim() || 'Select department'}
                </Text>
                <Ionicons
                  name={isDepartmentDropdownOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
                  size={16}
                  color={theme.colors.textSecondary}
                />
              </Pressable>

              {isDepartmentDropdownOpen ? (
                <View
                  style={[
                    styles.departmentPickerMenu,
                    {
                      borderColor: panelBorder,
                      backgroundColor: panelSurface,
                    },
                  ]}
                >
                  {userModalDepartmentOptions.length > 0 ? (
                    userModalDepartmentOptions.map((option) => {
                      const selected =
                        option.trim().toLowerCase() === userForm.department.trim().toLowerCase();

                      return (
                        <Pressable
                          key={option}
                          onPress={() => {
                            setUserForm((current) => ({ ...current, department: option }));
                            setIsDepartmentDropdownOpen(false);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Select department ${option}`}
                          style={({ pressed, hovered }: any) => [
                            styles.departmentPickerOption,
                            selected && {
                              backgroundColor: accentColorSoft,
                            },
                            hovered && !selected && { backgroundColor: theme.colors.cardHover },
                            pressed && { opacity: 0.84 },
                          ]}
                        >
                          <Text
                            style={[
                              styles.departmentPickerOptionText,
                              {
                                color: selected ? accentColor : theme.colors.text,
                              },
                            ]}
                          >
                            {option}
                          </Text>
                        </Pressable>
                      );
                    })
                  ) : (
                    <View style={styles.departmentEmptyState}>
                      <Text style={[styles.departmentEmptyText, { color: theme.colors.textSecondary }]}> 
                        {isDeptHeadTargetRole
                          ? 'All departments already have an active department head. Suspend/replace an existing head first.'
                          : 'No department options yet. Use Add Department in Bulk Actions first.'}
                      </Text>
                    </View>
                  )}
                </View>
              ) : null}

              {isDeptHeadTargetRole ? (
                <Text style={[styles.modalHint, { color: theme.colors.textTertiary }]}> 
                  Only departments without an active department head are shown.
                </Text>
              ) : null}
            </View>

            <View style={styles.modalFieldGroup}> 
              <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Password</Text>
              <TextInput
                value={userForm.password}
                onChangeText={(value) => setUserForm((current) => ({ ...current, password: value }))}
                secureTextEntry
                autoCapitalize="none"
                editable={!editingUser}
                selectTextOnFocus={Boolean(editingUser)}
                placeholder={editingUser ? 'Use Forgot Password flow' : 'Set temporary password'}
                placeholderTextColor={theme.colors.inputPlaceholder}
                style={[
                  styles.modalInput,
                  {
                    color: theme.colors.text,
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                    opacity: editingUser ? 0.65 : 1,
                  },
                ]}
              />
              {editingUser ? (
                <Text style={[styles.modalHint, { color: theme.colors.textTertiary }]}>To reset an existing user password, use the Forgot Password flow for that email.</Text>
              ) : null}
            </View>

            <View style={styles.modalFieldGroup}> 
              <Text style={[styles.modalLabel, { color: theme.colors.textSecondary }]}>Role</Text>
              {isDeptHead ? (
                <View
                  style={[
                    styles.modalInput,
                    {
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <Text style={[styles.roleSwitchButtonText, { color: theme.colors.text }]}>EMPLOYEE</Text>
                </View>
              ) : !editingUser ? (
                <View style={styles.roleSwitcher}> 
                  {(
                    [
                      { key: 'employee', label: 'EMPLOYEE' },
                      { key: 'bac_secretariat', label: 'BAC SEC' },
                      { key: 'dept_head', label: 'DEPT HEAD' },
                      ...(isSuperAdmin ? ([{ key: 'admin', label: 'ADMIN' }] as const) : []),
                    ] as Array<{ key: NewUserKind; label: string }>
                  ).map((option) => {
                    const selected = newUserKind === option.key;

                    return (
                      <Pressable
                        key={option.key}
                        onPress={() => setNewUserKind(option.key)}
                        style={({ pressed, hovered }: any) => [
                          styles.roleSwitchButton,
                          {
                            backgroundColor: selected ? accentColor : panelSurfaceElevated,
                            borderColor: selected ? accentColor : panelBorder,
                          },
                          hovered && !selected && { backgroundColor: theme.colors.cardHover },
                          pressed && { opacity: 0.84 },
                        ]}
                      >
                        <Text
                          style={[
                            styles.roleSwitchButtonText,
                            {
                              color: selected ? theme.colors.textInverse : theme.colors.text,
                            },
                          ]}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : !isSuperAdmin || editingUser.role === 'super_admin' ? (
                <View
                  style={[
                    styles.modalInput,
                    {
                      backgroundColor: panelSurfaceElevated,
                      borderColor: panelBorder,
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <Text style={[styles.roleSwitchButtonText, { color: theme.colors.text }]}> 
                    {(editingUser.orgRole || editingUser.role || 'user').replace('_', ' ').toUpperCase()}
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.roleSwitcher}> 
                    {([
                      { key: 'employee', label: 'EMPLOYEE' },
                      { key: 'bac_secretariat', label: 'BAC SEC' },
                      { key: 'dept_head', label: 'DEPT HEAD' },
                      { key: 'admin', label: 'ADMIN' },
                    ] as const).map((option) => {
                      const selected = newUserKind === option.key;
                      const disabled = isEditingSelf && option.key !== 'admin';

                      return (
                        <Pressable
                          key={option.key}
                          onPress={() => {
                            if (disabled) {
                              return;
                            }
                            setNewUserKind(option.key);
                            setUserForm((current) => ({
                              ...current,
                              role: option.key === 'admin' ? 'admin' : 'user',
                            }));
                          }}
                          style={({ pressed, hovered }: any) => [
                            styles.roleSwitchButton,
                            {
                              backgroundColor: selected ? accentColor : panelSurfaceElevated,
                              borderColor: selected ? accentColor : panelBorder,
                            },
                            hovered && !selected && { backgroundColor: theme.colors.cardHover },
                            pressed && { opacity: 0.84 },
                            disabled && { opacity: 0.5 },
                          ]}
                        >
                          <Text
                            style={[
                              styles.roleSwitchButtonText,
                              {
                                color: selected ? theme.colors.textInverse : theme.colors.text,
                              },
                            ]}
                          >
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {isEditingSelf && (
                    <Text style={[styles.modalWarning, { color: theme.colors.warning }]}>Your own privileged role cannot be downgraded here.</Text>
                  )}
                </>
              )}
            </View>

            <View style={styles.modalActions}> 
              <Pressable
                onPress={closeUserModal}
                disabled={isSavingUser}
                style={({ pressed, hovered }: any) => [
                  styles.modalSecondaryButton,
                  {
                    backgroundColor: panelSurfaceElevated,
                    borderColor: panelBorder,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                ]}
              >
                <Text style={[styles.modalSecondaryText, { color: theme.colors.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveUser}
                disabled={isSavingUser || (isDeptHeadTargetRole && userModalDepartmentOptions.length === 0)}
                style={({ pressed, hovered }: any) => [
                  styles.modalPrimaryButton,
                  {
                    backgroundColor: accentColor,
                  },
                  hovered && { opacity: 0.94 },
                  pressed && { opacity: 0.84 },
                  (isSavingUser || (isDeptHeadTargetRole && userModalDepartmentOptions.length === 0)) && {
                    opacity: 0.6,
                  },
                ]}
              >
                {isSavingUser ? (
                  <ActivityIndicator size="small" color={theme.colors.textInverse} />
                ) : (
                  <Text style={[styles.modalPrimaryText, { color: theme.colors.textInverse }]}>
                    {editingUser ? 'Save Changes' : 'Create User'}
                  </Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <LogoutConfirmModal
        visible={showLogoutModal}
        onCancel={() => {
          if (!isSigningOut) {
            setShowLogoutModal(false);
          }
        }}
        onConfirm={() => void handleConfirmSignOut()}
        isLoading={isSigningOut}
        message="Sign out of FileFlow admin now?"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  backgroundLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  backgroundOrb: {
    position: 'absolute',
    borderRadius: 999,
  },
  backgroundOrbOne: {
    width: 280,
    height: 280,
    top: -110,
    right: -40,
  },
  backgroundOrbTwo: {
    width: 220,
    height: 220,
    top: 120,
    left: -80,
  },
  sidebar: {
    width: 300,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.lg,
    ...shadow.md,
  },
  mobileSidebar: {
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.md,
    ...shadow.sm,
  },
  sidebarContent: {
    gap: spacing.md,
  },
  profilePanel: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  profileAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarText: {
    fontSize: 18,
    fontWeight: '800',
  },
  profileMeta: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    fontSize: 15,
    fontWeight: '700',
  },
  profileEmail: {
    fontSize: 12,
    marginTop: 2,
  },
  profileRoleBadge: {
    marginTop: spacing.xs,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  profileRoleText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  sidebarNavWrap: {
    gap: spacing.xs,
  },
  sidebarNavButton: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  sidebarNavIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidebarNavTextWrap: {
    flex: 1,
  },
  sidebarNavTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  sidebarNavSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  mobileNavWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  mobileNavButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  mobileNavText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sidebarStats: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  sidebarStatsTitle: {
    fontSize: 11,
    textTransform: 'uppercase',
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: spacing.xs,
  },
  sidebarStatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sidebarStatLabel: {
    fontSize: 12,
  },
  sidebarStatValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  signOutButton: {
    borderRadius: borderRadius.md,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  signOutButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  mainScroll: {
    flex: 1,
  },
  mainScrollContent: {
    paddingBottom: spacing.xl,
  },
  mainHeaderStickyWrap: {
    paddingBottom: spacing.md,
    zIndex: 3,
  },
  mainHeader: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
    ...shadow.sm,
  },
  mainEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  mainTitle: {
    fontSize: 30,
    fontWeight: '800',
    marginTop: 3,
  },
  mainSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  mainActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  mainSecondaryButton: {
    minHeight: 40,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  mainSecondaryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  mainNotificationBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  mainNotificationBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  mainPrimaryButton: {
    minHeight: 40,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  mainPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modeToggle: {
    minHeight: 40,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    gap: 4,
  },
  neonToggleBorder: {
    ...Platform.select({
      web: {
        boxShadow: '0 0 0 1px rgba(0,245,255,0.3), 0 0 24px rgba(0,245,255,0.22)' as any,
      },
      default: {},
    }),
  },
  modeToggleButton: {
    minHeight: 32,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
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
  modeToggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  loadingCard: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    marginTop: spacing.lg,
    minHeight: 240,
    overflow: 'hidden',
  },
  loadingSkeletonInset: {
    padding: spacing.lg,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '500',
  },
  sectionStack: {
    marginTop: spacing.lg,
    gap: spacing.lg,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  kpiCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    minHeight: 122,
    ...shadow.sm,
  },
  kpiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  kpiIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  kpiValue: {
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  kpiHint: {
    marginTop: 2,
    fontSize: 12,
  },
  dualGrid: {
    gap: spacing.lg,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    ...shadow.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  cardSubtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  notificationActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  notificationActionButton: {
    minHeight: 34,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  notificationActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  notificationFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  notificationFilterControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
    zIndex: 80,
  },
  notificationFilterDropdownWrap: {
    position: 'relative',
    minWidth: 220,
    flexGrow: 1,
    maxWidth: 360,
    zIndex: 90,
  },
  notificationDropdown: {
    position: 'absolute',
    top: 58,
    left: 0,
    right: 0,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.xs,
    gap: spacing.xs,
    width: '100%',
    zIndex: 120,
    ...MODAL_SURFACE_SHADOW,
  },
  notificationFilterChip: {
    minHeight: 32,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  notificationFilterChipText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  pendingList: {
    gap: spacing.sm,
  },
  pendingRow: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  pendingMeta: {
    flex: 1,
    minWidth: 220,
  },
  pendingName: {
    fontSize: 14,
    fontWeight: '700',
  },
  pendingEmail: {
    marginTop: 2,
    fontSize: 12,
  },
  pendingDetail: {
    marginTop: 3,
    fontSize: 11,
  },
  pendingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  pendingSecondaryAction: {
    minHeight: 34,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  pendingSecondaryActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pendingApproveAction: {
    minHeight: 34,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  pendingRejectAction: {
    minHeight: 34,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  pendingActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pendingEmptyWrap: {
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  pendingEmptyText: {
    fontSize: 12,
  },
  activityChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    minHeight: 118,
    marginTop: spacing.sm,
  },
  chartColumn: {
    width: '13.6%',
    alignItems: 'center',
  },
  chartBar: {
    width: '78%',
    minHeight: 8,
    borderRadius: borderRadius.sm,
  },
  chartLabel: {
    marginTop: spacing.xs,
    fontSize: 11,
  },
  breakdownList: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  breakdownItem: {
    gap: spacing.xs,
  },
  breakdownHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  breakdownTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  breakdownValue: {
    fontSize: 12,
  },
  breakdownTrack: {
    height: 7,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
  },
  breakdownFill: {
    height: '100%',
    borderRadius: borderRadius.round,
  },
  segmentBar: {
    marginTop: spacing.sm,
    height: 14,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  segmentBarLarge: {
    marginTop: spacing.sm,
    height: 16,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  segmentList: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  segmentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  segmentDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  segmentTextWrap: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  segmentValue: {
    fontSize: 12,
  },
  quickStatRow: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  quickStatLabel: {
    fontSize: 12,
  },
  quickStatValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  driveList: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  driveRow: {
    borderRadius: borderRadius.md,
    padding: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  driveMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  driveColorPill: {
    width: 10,
    height: 34,
    borderRadius: borderRadius.round,
  },
  driveMetaRight: {
    alignItems: 'flex-end',
  },
  driveName: {
    fontSize: 14,
    fontWeight: '700',
  },
  driveDepartment: {
    fontSize: 12,
    marginTop: 2,
  },
  driveCount: {
    fontSize: 13,
    fontWeight: '700',
  },
  driveSize: {
    fontSize: 12,
    marginTop: 2,
  },
  searchWrap: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  userCategoryPanel: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
    position: 'relative',
    overflow: 'visible',
  },
  userCategoryPanelOpen: {
    zIndex: 70,
    elevation: 18,
  },
  userCategoryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  userCategoryGroup: {
    gap: spacing.xs,
  },
  userDepartmentGroup: {
    width: '100%',
    maxWidth: 340,
    position: 'relative',
  },
  userDepartmentGroupOpen: {
    zIndex: 80,
    elevation: 12,
  },
  userDepartmentAnchor: {
    position: 'relative',
  },
  userCategoryLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  userCategoryHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  userCategorySubLabel: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  userCategoryTileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  userCategoryTile: {
    flexGrow: 1,
    minWidth: 138,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  userCategoryTileTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  userCategoryTileMeta: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
  },
  userDepartmentTrigger: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  userDepartmentTriggerMeta: {
    flex: 1,
    minWidth: 0,
  },
  userDepartmentTriggerTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  userDepartmentTriggerHint: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
  },
  userDepartmentDropdown: {
    position: 'absolute',
    top: 56,
    left: 0,
    right: 0,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.xs,
    gap: spacing.xs,
    width: '100%',
    zIndex: 120,
    ...shadow.lg,
  },
  userDepartmentSearchWrap: {
    minHeight: 38,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  userDepartmentSearchInput: {
    flex: 1,
    fontSize: 12,
  },
  userDepartmentOptionsScroll: {
    maxHeight: 160,
  },
  userDepartmentOptionsContent: {
    gap: spacing.xs,
    paddingBottom: 2,
  },
  userDepartmentOption: {
    minHeight: 38,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  userDepartmentOptionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  userDepartmentOptionMeta: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
  },
  userDepartmentEmptyWrap: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  userDepartmentEmptyText: {
    fontSize: 12,
    textAlign: 'center',
  },
  bulkActionBar: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  bulkActionMeta: {
    minWidth: 180,
    flex: 1,
  },
  bulkActionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  bulkActionSubtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  bulkActionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  bulkSecondaryButton: {
    minHeight: 34,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  bulkSecondaryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bulkDangerButton: {
    minHeight: 34,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  bulkSuccessButton: {
    minHeight: 34,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  bulkDangerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchInput: {
    flex: 1,
    marginLeft: spacing.sm,
    fontSize: 14,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xxl,
  },
  emptyText: {
    fontSize: 13,
  },
  userTableSection: {
    gap: spacing.xs,
  },
  userTableHorizontalScroll: {
    marginBottom: spacing.xs,
  },
  userTableHorizontalContent: {
    minWidth: '100%',
    flexGrow: 1,
  },
  userTableGrid: {
    width: '100%',
    minWidth: 1040,
    alignSelf: 'stretch',
  },
  userTableRows: {
    paddingBottom: spacing.xs,
  },
  mobileUserSection: {
    gap: spacing.sm,
  },
  userPaginationBar: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  userPaginationPerPageWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  userPaginationPerPageLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  userPaginationPerPageOptions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  userPaginationPerPageButton: {
    minHeight: 26,
    minWidth: 34,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  userPaginationPerPageButtonText: {
    fontSize: 11,
    fontWeight: '700',
  },
  userPaginationPerPageSuffix: {
    fontSize: 11,
    fontWeight: '600',
  },
  userPaginationMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  userPaginationActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  userPaginationButton: {
    width: 30,
    height: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  userPaginationButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  userPaginationPageText: {
    fontSize: 12,
    fontWeight: '700',
    minWidth: 44,
    textAlign: 'center',
  },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  tableSelectButton: {
    width: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  tableHeadPrimary: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableHeadRole: {
    width: 78,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableHeadDepartment: {
    width: 110,
    textAlign: 'left',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableHeadDeptHead: {
    width: 140,
    textAlign: 'left',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableHeadStatus: {
    width: 82,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableHeadDate: {
    width: 80,
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableHeadActions: {
    width: 150,
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: spacing.xs,
    gap: spacing.sm,
  },
  userIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  userAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarText: {
    fontSize: 13,
    fontWeight: '800',
  },
  userMeta: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    fontSize: 13,
    fontWeight: '700',
  },
  userEmail: {
    marginTop: 1,
    fontSize: 11,
  },
  roleTag: {
    width: 78,
    minWidth: 78,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: spacing.sm,
  },
  roleTagText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  joinedLabel: {
    width: 80,
    textAlign: 'right',
    fontSize: 11,
  },
  departmentLabel: {
    width: 110,
    fontSize: 11,
  },
  departmentHeadLabel: {
    width: 140,
    fontSize: 11,
  },
  statusTag: {
    width: 82,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: spacing.sm,
  },
  statusTagText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  userActions: {
    width: 150,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  iconButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  mobileUserList: {
    gap: spacing.sm,
  },
  mobileUserCard: {
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  mobileUserTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mobileSelectButton: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  mobileDepartment: {
    marginTop: 2,
    fontSize: 12,
  },
  mobileStatusWrap: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  mobileJoined: {
    fontSize: 12,
  },
  mobileActionRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  mobileActionButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: borderRadius.md,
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
  mobileActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  userInspectorIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  userInspectorDepartment: {
    marginTop: 3,
    fontSize: 12,
  },
  userInsightStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  userInsightStatCard: {
    flexGrow: 1,
    flexBasis: 150,
    minHeight: 72,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    justifyContent: 'center',
  },
  userInsightStatLabel: {
    fontSize: 11,
    textTransform: 'uppercase',
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  userInsightStatValue: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  userInsightSplit: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.md,
  },
  userInsightSplitStack: {
    flexDirection: 'column',
  },
  userInsightBlock: {
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    minHeight: 170,
  },
  userInsightBlockTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  userInsightEmpty: {
    fontSize: 12,
  },
  userInsightListRow: {
    borderBottomWidth: 1,
    paddingVertical: spacing.xs,
    gap: 2,
  },
  userInsightPressableBody: {
    flex: 1,
    minWidth: 0,
  },
  userInsightPrimary: {
    fontSize: 12,
    fontWeight: '600',
  },
  userInsightSecondary: {
    fontSize: 11,
  },
  userActivityTimeline: {
    marginTop: spacing.md,
  },
  timelineList: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  notificationList: {
    gap: spacing.xs,
    zIndex: 1,
  },
  notificationRow: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  notificationIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationMain: {
    flex: 1,
    minWidth: 0,
  },
  notificationMainHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  notificationTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  notificationTime: {
    fontSize: 11,
    fontWeight: '600',
  },
  notificationMessage: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
  },
  notificationMetaRow: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  notificationMeta: {
    flex: 1,
    fontSize: 11,
    textTransform: 'capitalize',
  },
  notificationStateBadge: {
    minHeight: 20,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  notificationStateText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderBottomWidth: 1,
    paddingBottom: spacing.sm,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
  },
  timelineContent: {
    flex: 1,
  },
  timelineTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  timelineMeta: {
    marginTop: 2,
    fontSize: 12,
  },
  timelineDetail: {
    marginTop: 2,
    fontSize: 12,
  },
  timelineTime: {
    fontSize: 11,
    marginTop: 2,
  },
  activityDetailModalCard: {
    maxWidth: 640,
    gap: spacing.md,
  },
  notificationDetailModalCard: {
    maxWidth: 620,
    gap: spacing.md,
  },
  activityDetailHeaderMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },
  activityDetailHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  activityDetailIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityDetailHero: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  activityDetailEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  activityDetailTitle: {
    marginTop: spacing.xs,
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
  },
  activityDetailSummary: {
    marginTop: spacing.xs,
    fontSize: 13,
    lineHeight: 19,
  },
  activityDetailBadgeRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  activityDetailBadge: {
    minHeight: 28,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityDetailBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  activityDetailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  activityDetailInfoCard: {
    minWidth: 160,
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  activityDetailLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  activityDetailValue: {
    marginTop: spacing.xs,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  activityDetailSubvalue: {
    marginTop: 4,
    fontSize: 11,
    lineHeight: 16,
  },
  activityDetailExplanation: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  activityDetailSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  activityDetailExplanationText: {
    marginTop: spacing.xs,
    fontSize: 13,
    lineHeight: 20,
  },
  activityDetailDefinitionList: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  activityDetailDefinitionRow: {
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148, 163, 184, 0.35)',
    gap: 2,
  },
  activityDetailDefinitionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.35,
  },
  activityDetailDefinitionValue: {
    fontSize: 12,
    lineHeight: 18,
  },
  activityDetailNotice: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  activityDetailNoticeText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  activityDetailFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  activityDetailSecondaryButton: {
    minHeight: 42,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityDetailSecondaryButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  activityDetailPrimaryButton: {
    minHeight: 42,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  activityDetailPrimaryButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  blockedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  blockedCard: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  blockedTitle: {
    fontSize: 22,
    fontWeight: '800',
  },
  blockedText: {
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
  },
  blockedButton: {
    marginTop: spacing.md,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  blockedButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 470,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  checklistModalCard: {
    maxWidth: 760,
    maxHeight: '88%',
  },
  checklistModalScroll: {
    marginTop: spacing.md,
    maxHeight: 520,
  },
  checklistModalContent: {
    paddingBottom: spacing.sm,
  },
  checklistSummaryCard: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  checklistSummaryTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  checklistSummaryText: {
    fontSize: 12,
    lineHeight: 17,
  },
  checklistTemplateList: {
    gap: spacing.xs,
  },
  checklistTemplateRow: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  checklistTemplateRowMain: {
    flex: 1,
    minWidth: 0,
  },
  checklistTemplateName: {
    fontSize: 13,
    fontWeight: '700',
  },
  checklistTemplateMeta: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 16,
  },
  checklistEmptyState: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checklistEmptyText: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  checklistMultilineInput: {
    minHeight: 90,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    textAlignVertical: 'top',
  },
  checklistItemsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  checklistInlineActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  checklistDraftList: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  checklistDraftCard: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  checklistDraftHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  checklistDraftIndex: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  checklistDraftInput: {
    minHeight: 42,
  },
  checklistDraftNotesInput: {
    minHeight: 72,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    textAlignVertical: 'top',
  },
  departmentModalCard: {
    maxWidth: 420,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 12,
    marginTop: spacing.xs,
    lineHeight: 18,
  },
  modalFieldGroup: {
    marginTop: spacing.md,
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: spacing.xs,
    textTransform: 'uppercase',
  },
  modalInput: {
    minHeight: 46,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  departmentPickerTrigger: {
    minHeight: 46,
    borderRadius: borderRadius.md,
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
  departmentPickerValue: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  departmentPickerMenu: {
    marginTop: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    maxHeight: 220,
  },
  departmentPickerOption: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  departmentPickerOptionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  departmentEmptyState: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  departmentEmptyText: {
    fontSize: 12,
  },
  departmentOptionList: {
    maxHeight: 188,
  },
  departmentOptionToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  departmentOptionToolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  departmentOptionToolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  departmentOptionSelectButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  departmentOptionSelectText: {
    fontSize: 11,
    fontWeight: '700',
  },
  departmentOptionSelectedCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  departmentOptionBulkDeleteButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  departmentOptionBulkDeleteText: {
    fontSize: 11,
    fontWeight: '700',
  },
  departmentOptionListContent: {
    gap: spacing.xs,
    paddingBottom: 2,
  },
  departmentOptionRow: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  departmentOptionRowLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  departmentOptionCheckButton: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  departmentOptionMeta: {
    flex: 1,
    minWidth: 0,
  },
  departmentOptionName: {
    fontSize: 13,
    fontWeight: '700',
  },
  departmentOptionMetaText: {
    marginTop: 2,
    fontSize: 11,
  },
  departmentOptionDeleteButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  departmentOptionDeleteText: {
    fontSize: 11,
    fontWeight: '700',
  },
  departmentOptionEmptyWrap: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  departmentOptionEmptyText: {
    fontSize: 12,
  },
  modalHint: {
    marginTop: spacing.xs,
    fontSize: 11,
    lineHeight: 16,
  },
  roleSwitcher: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  roleSwitchButton: {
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
  roleSwitchButtonText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  modalWarning: {
    marginTop: spacing.xs,
    fontSize: 11,
    fontWeight: '600',
  },
  modalActions: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  modalSecondaryButton: {
    flex: 1,
    minHeight: 44,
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
  modalSecondaryText: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalPrimaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  modalPrimaryText: {
    fontSize: 14,
    fontWeight: '700',
  },
});

export default AdminScreen;
