import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borderRadius, shadow, spacing, useTheme } from '../../theme';
import { useAuth } from '../../context/AuthContext';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import { useToast } from '../../components/Toast';
import { getAdminDashboardData, type AdminDashboardData } from '../../api/adminApi';
import {
  listDepartmentAssignmentRequestsForCurrentHead,
} from '../../api/filesApi';

const DEPT_HEAD_OVERVIEW_POLL_INTERVAL_MS = 3000;

export const DeptHeadOverviewScreen: React.FC = () => {
  const { theme } = useTheme();
  const { user, activeOrgView } = useAuth();
  const { showToast } = useToast();
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const silentPollInFlightRef = useRef(false);

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isDeptHeadAccount = user?.orgRole === 'dept_head';
  const isDeptHeadView = isDeptHeadAccount && activeOrgView === 'dept_head';

  const loadOverview = useCallback(
    async (isPullRefresh: boolean) => {
      if (!isDeptHeadView) {
        setDashboard(null);
        setPendingRequestCount(0);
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
        const [payload, pendingRequests] = await Promise.all([
          getAdminDashboardData(),
          listDepartmentAssignmentRequestsForCurrentHead({ status: 'pending' }),
        ]);
        setDashboard(payload);
        setPendingRequestCount(pendingRequests.length);
      } catch (error: any) {
        showToast(error?.message || 'Failed to load department overview', 'error');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isDeptHeadView, showToast]
  );

  useFocusEffect(
    useCallback(() => {
      void loadOverview(false);
    }, [loadOverview])
  );

  const refreshOverviewSilently = useCallback(async () => {
    if (!isDeptHeadView || silentPollInFlightRef.current) {
      return;
    }

    silentPollInFlightRef.current = true;

    try {
      const [payload, pendingRequests] = await Promise.all([
        getAdminDashboardData(),
        listDepartmentAssignmentRequestsForCurrentHead({ status: 'pending' }),
      ]);

      setDashboard(payload);
      setPendingRequestCount(pendingRequests.length);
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
      void refreshOverviewSilently();
    }, DEPT_HEAD_OVERVIEW_POLL_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [isDeptHeadView, isFocused, refreshOverviewSilently]);

  const assignedUserCount = useMemo(() => {
    if (!dashboard || !user?.email) {
      return 0;
    }

    const currentEmail = user.email.trim().toLowerCase();
    const currentHeadRecord = dashboard.users.find(
      (candidate) => candidate.email.trim().toLowerCase() === currentEmail
    );
    const currentHeadId = currentHeadRecord?.id;

    return dashboard.users.filter((candidate) => {
      if (candidate.role === 'admin' || candidate.role === 'super_admin' || candidate.orgRole === 'dept_head') {
        return false;
      }

      const assignedHeadId = String(candidate.departmentHeadUserId || '').trim();
      const assignedHeadEmail = candidate.departmentHeadEmail?.trim().toLowerCase();

      if (currentHeadId && assignedHeadId === currentHeadId) {
        return true;
      }

      return Boolean(currentEmail && assignedHeadEmail === currentEmail);
    }).length;
  }, [dashboard, user?.email]);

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
          <Text style={[styles.blockedText, { color: theme.colors.textSecondary }]}>Use the workspace button on top to switch back to Department Head view.</Text>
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
          paddingHorizontal: spacing.lg,
          paddingBottom: insets.bottom + spacing.xxl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadOverview(true)}
            tintColor={theme.colors.primary}
          />
        }
      >
        <View style={styles.headerTopRow}>
          <View style={styles.headerCopy}>
            <Text style={[styles.title, { color: theme.colors.text }]}>Department Overview</Text>
            <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Track your team at a glance and jump quickly to user requests.</Text>
          </View>

        </View>

        {isLoading ? (
          <View style={[styles.loadingWrap, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
            <LoadingSkeleton variant="cards" count={4} style={styles.loadingSkeletonInset} />
          </View>
        ) : (
          <>
            <View style={styles.metricRow}>
              <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
                <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Pending requests</Text>
                <Text style={[styles.metricValue, { color: theme.colors.warning }]}>{pendingRequestCount}</Text>
              </View>
              <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
                <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Assigned users</Text>
                <Text style={[styles.metricValue, { color: theme.colors.success }]}>{assignedUserCount}</Text>
              </View>
            </View>

            <View style={[styles.actionCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
              <Text style={[styles.actionTitle, { color: theme.colors.text }]}>Quick actions</Text>
              <Text style={[styles.actionHint, { color: theme.colors.textSecondary }]}>Use focused tools for department flow.</Text>

              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => navigation.navigate('DeptQrInvites')}
                  style={({ pressed }) => [
                    styles.actionButton,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                    },
                    pressed && { opacity: 0.84 },
                  ]}
                >
                  <Ionicons name="qr-code-outline" size={16} color={theme.colors.textSecondary} />
                  <Text style={[styles.actionButtonText, { color: theme.colors.textSecondary }]}>Open QR Invites</Text>
                </Pressable>

                <Pressable
                  onPress={() => navigation.navigate('DeptUsers')}
                  style={({ pressed }) => [
                    styles.actionButton,
                    {
                      backgroundColor: theme.colors.primary,
                    },
                    pressed && { opacity: 0.84 },
                  ]}
                >
                  <Ionicons name="people-outline" size={16} color={theme.colors.textInverse} />
                  <Text style={[styles.actionButtonText, { color: theme.colors.textInverse }]}>Open Users</Text>
                </Pressable>

              </View>
            </View>
          </>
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
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerCopy: {
    flex: 1,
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
  qrButton: {
    minHeight: 38,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  qrButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  loadingWrap: {
    marginTop: spacing.md,
    minHeight: 220,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    ...shadow.sm,
  },
  loadingSkeletonInset: {
    padding: spacing.md,
  },
  loadingText: {
    fontSize: 13,
  },
  metricRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.sm,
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
  actionCard: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    ...shadow.sm,
  },
  actionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  actionHint: {
    marginTop: 2,
    fontSize: 12,
  },
  actionRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  actionButton: {
    minHeight: 40,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  actionButtonText: {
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

export default DeptHeadOverviewScreen;
