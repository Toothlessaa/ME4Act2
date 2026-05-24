import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borderRadius, shadow, spacing, useTheme } from '../../theme';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import {
  approveDepartmentAssignmentRequest,
  getDepartmentHeadAssignmentQrInvite,
  listDepartmentAssignmentRequestsForCurrentHead,
  rejectDepartmentAssignmentRequest,
} from '../../api/filesApi';
import type { CreateQrInviteResult, DepartmentAssignmentRequest } from '@/types/qr';

const DEPT_HEAD_QR_INVITES_POLL_INTERVAL_MS = 3000;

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

export const DeptHeadQrInvitesScreen: React.FC = () => {
  const { theme } = useTheme();
  const { user, activeOrgView } = useAuth();
  const { showToast } = useToast();
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const silentPollInFlightRef = useRef(false);

  const [departmentAssignmentInvite, setDepartmentAssignmentInvite] =
    useState<CreateQrInviteResult | null>(null);
  const [pendingRequests, setPendingRequests] = useState<DepartmentAssignmentRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDepartmentQrLoading, setIsDepartmentQrLoading] = useState(false);
  const [isDepartmentQrRegenerating, setIsDepartmentQrRegenerating] = useState(false);
  const [requestActionById, setRequestActionById] = useState<
    Record<string, 'approve' | 'reject' | undefined>
  >({});

  const isDeptHeadAccount = user?.orgRole === 'dept_head';
  const isDeptHeadView = isDeptHeadAccount && activeOrgView === 'dept_head';

  const loadDepartmentAssignmentQr = useCallback(
    async (regenerate: boolean = false) => {
      if (!isDeptHeadView) {
        setDepartmentAssignmentInvite(null);
        setIsDepartmentQrLoading(false);
        setIsDepartmentQrRegenerating(false);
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
        showToast(error?.message || 'Failed to load department QR invite', 'error');
      } finally {
        setIsDepartmentQrLoading(false);
        setIsDepartmentQrRegenerating(false);
      }
    },
    [isDeptHeadView, showToast]
  );

  const loadPendingRequests = useCallback(
    async (isPullRefresh: boolean) => {
      if (!isDeptHeadView) {
        setPendingRequests([]);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (isPullRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        const requests = await listDepartmentAssignmentRequestsForCurrentHead({ status: 'pending' });
        setPendingRequests(requests);
      } catch (error: any) {
        showToast(error?.message || 'Failed to load pending requests', 'error');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isDeptHeadView, showToast]
  );

  const refreshSilently = useCallback(async () => {
    if (!isDeptHeadView || silentPollInFlightRef.current) {
      return;
    }

    silentPollInFlightRef.current = true;

    try {
      const requests = await listDepartmentAssignmentRequestsForCurrentHead({ status: 'pending' });
      setPendingRequests(requests);
    } catch {
      // Ignore transient failures during polling.
    } finally {
      silentPollInFlightRef.current = false;
    }
  }, [isDeptHeadView]);

  const handleCopyDepartmentQrValue = useCallback(async () => {
    const value = departmentAssignmentInvite?.qrValue?.trim();
    if (!value) {
      showToast('Department QR invite is not available yet', 'warning');
      return;
    }

    if (Platform.OS === 'web') {
      try {
        await navigator.clipboard.writeText(value);
        showToast('Copied invite value', 'success');
        return;
      } catch {
        // Fall back to info message below.
      }
    }

    showToast('Copy to clipboard is automatic on web only right now', 'info');
  }, [departmentAssignmentInvite?.qrValue, showToast]);

  const withRequestAction = useCallback(
    async (requestId: string, action: 'approve' | 'reject') => {
      setRequestActionById((previous) => ({ ...previous, [requestId]: action }));

      try {
        if (action === 'approve') {
          await approveDepartmentAssignmentRequest(requestId);
          showToast('Request approved and user assigned to your department', 'success');
        } else {
          await rejectDepartmentAssignmentRequest(requestId);
          showToast('Request rejected', 'success');
        }

        await loadPendingRequests(true);
      } catch (error: any) {
        showToast(error?.message || 'Failed to update request', 'error');
      } finally {
        setRequestActionById((previous) => ({ ...previous, [requestId]: undefined }));
      }
    },
    [loadPendingRequests, showToast]
  );

  useFocusEffect(
    useCallback(() => {
      void loadPendingRequests(false);
      void loadDepartmentAssignmentQr(false);
    }, [loadDepartmentAssignmentQr, loadPendingRequests])
  );

  useEffect(() => {
    if (!isFocused || !isDeptHeadView) {
      return;
    }

    const intervalId = setInterval(() => {
      void refreshSilently();
    }, DEPT_HEAD_QR_INVITES_POLL_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [isDeptHeadView, isFocused, refreshSilently]);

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
            onRefresh={() => void loadPendingRequests(true)}
            tintColor={theme.colors.primary}
          />
        }
      >
        <View style={styles.headerWrap}>
          <Text style={[styles.title, { color: theme.colors.text }]}>QR Invites</Text>
          <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Share this QR with employees, then approve their pending assignment requests below.</Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
          <View style={styles.qrSectionHeader}>
            <Text style={[styles.cardTitle, { color: theme.colors.text }]}>Department QR</Text>
            <Pressable
              onPress={() => void loadDepartmentAssignmentQr(true)}
              disabled={isDepartmentQrLoading || isDepartmentQrRegenerating}
              style={({ pressed }) => [
                styles.qrRegenerateButton,
                {
                  borderColor: theme.colors.primary,
                  opacity: pressed || isDepartmentQrLoading || isDepartmentQrRegenerating ? 0.78 : 1,
                },
              ]}
            >
              <Ionicons name="refresh-outline" size={14} color={theme.colors.primary} />
              <Text style={[styles.qrRegenerateText, { color: theme.colors.primary }]}>
                {isDepartmentQrRegenerating ? 'Regenerating...' : 'Regenerate'}
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.cardHint, { color: theme.colors.textSecondary }]}>Employees scan this invite to request assignment under your department.</Text>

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
                  size={220}
                  color={theme.colors.text}
                  backgroundColor={theme.colors.surfaceElevated}
                />
              </View>

              <Text
                style={[styles.qrValue, { color: theme.colors.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="middle"
              >
                {departmentAssignmentInvite.qrValue}
              </Text>

              <Pressable
                onPress={() => void handleCopyDepartmentQrValue()}
                style={[styles.qrCopyButton, { borderColor: theme.colors.primary }]}
              >
                <Ionicons name="copy-outline" size={16} color={theme.colors.primary} />
                <Text style={[styles.qrCopyText, { color: theme.colors.primary }]}>Copy invite value</Text>
              </Pressable>
            </>
          ) : (
            <Text style={[styles.cardHint, { color: theme.colors.textSecondary }]}>Unable to load department assignment QR invite right now.</Text>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
          <View style={styles.pendingHeader}>
            <View style={styles.pendingHeaderCopy}>
              <Text style={[styles.cardTitle, { color: theme.colors.text }]}>Pending requests</Text>
              <Text style={[styles.cardHint, { color: theme.colors.textSecondary }]}>Approve or reject employee assignment requests.</Text>
            </View>
            <Pressable
              onPress={() => navigation.navigate('DeptUsers')}
              style={[styles.openUsersButton, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
            >
              <Ionicons name="people-outline" size={14} color={theme.colors.textSecondary} />
              <Text style={[styles.openUsersText, { color: theme.colors.textSecondary }]}>Open Users</Text>
            </Pressable>
          </View>

          {isLoading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>Loading pending requests...</Text>
            </View>
          ) : pendingRequests.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.success} />
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No pending requests right now.</Text>
            </View>
          ) : (
            pendingRequests.map((assignmentRequest) => {
              const requesterName = assignmentRequest.requesterName || assignmentRequest.requesterEmail;
              const requesterEmail = assignmentRequest.requesterEmail;
              const actionState = requestActionById[assignmentRequest.id];

              return (
                <View
                  key={assignmentRequest.id}
                  style={[
                    styles.requestCard,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <View style={styles.requestHeader}>
                    <View style={[styles.avatar, { backgroundColor: theme.colors.infoLight }]}> 
                      <Text style={[styles.avatarText, { color: theme.colors.info }]}>{getInitials(requesterName)}</Text>
                    </View>
                    <View style={styles.requestMeta}>
                      <Text style={[styles.requestName, { color: theme.colors.text }]}>{requesterName}</Text>
                      <Text style={[styles.requestEmail, { color: theme.colors.textSecondary }]}>{requesterEmail}</Text>
                      <Text style={[styles.requestTime, { color: theme.colors.textTertiary }]}>Requested {formatDateTime(assignmentRequest.createdAt)}</Text>
                    </View>
                  </View>

                  <View style={styles.requestActions}>
                    <Pressable
                      onPress={() => void withRequestAction(assignmentRequest.id, 'approve')}
                      disabled={Boolean(actionState)}
                      style={[styles.approveButton, { borderColor: theme.colors.success }]}
                    >
                      {actionState === 'approve' ? (
                        <ActivityIndicator size="small" color={theme.colors.success} />
                      ) : (
                        <>
                          <Ionicons name="checkmark-outline" size={16} color={theme.colors.success} />
                          <Text style={[styles.approveButtonText, { color: theme.colors.success }]}>Approve</Text>
                        </>
                      )}
                    </Pressable>

                    <Pressable
                      onPress={() => void withRequestAction(assignmentRequest.id, 'reject')}
                      disabled={Boolean(actionState)}
                      style={[styles.rejectButton, { borderColor: theme.colors.danger }]}
                    >
                      {actionState === 'reject' ? (
                        <ActivityIndicator size="small" color={theme.colors.danger} />
                      ) : (
                        <>
                          <Ionicons name="close-outline" size={16} color={theme.colors.danger} />
                          <Text style={[styles.rejectButtonText, { color: theme.colors.danger }]}>Reject</Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </View>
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
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadow.sm,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  cardHint: {
    marginTop: 2,
    fontSize: 12,
  },
  qrSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  qrRegenerateButton: {
    minHeight: 34,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  qrRegenerateText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deptQrLoadingWrap: {
    marginTop: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 120,
  },
  deptQrCard: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrValue: {
    marginTop: spacing.sm,
    fontSize: 12,
  },
  qrCopyButton: {
    marginTop: spacing.sm,
    alignSelf: 'flex-start',
    minHeight: 36,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  qrCopyText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pendingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  pendingHeaderCopy: {
    flex: 1,
  },
  openUsersButton: {
    minHeight: 34,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  openUsersText: {
    fontSize: 12,
    fontWeight: '700',
  },
  loadingWrap: {
    minHeight: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  loadingText: {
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
  requestName: {
    fontSize: 14,
    fontWeight: '700',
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

export default DeptHeadQrInvitesScreen;