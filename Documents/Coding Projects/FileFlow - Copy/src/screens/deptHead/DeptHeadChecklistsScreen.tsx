import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW, shadow, spacing, useTheme } from '../../theme';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import WebWorkspaceShell from '../../components/web/WebWorkspaceShell';
import {
  approveChecklistAssignmentAsDeptHead,
  getChecklistAssignment,
  listChecklistAssignments,
  requestChecklistAssignmentRevision,
} from '../../api/checklistApi';
import type { ChecklistAssignment, ChecklistAssignmentItem } from '@/types/checklists';

const DEPT_HEAD_CHECKLIST_POLL_INTERVAL_MS = 4000;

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

const getAssignmentStatusLabel = (status: ChecklistAssignment['status']): string => {
  switch (status) {
    case 'submitted':
      return 'Submitted';
    case 'needs_revision':
      return 'Needs revision';
    case 'dept_head_approved':
      return 'Dept head approved';
    case 'bac_pending':
      return 'BAC review';
    case 'bac_approved':
      return 'BAC approved';
    case 'archived':
      return 'Archived';
    default:
      return 'Draft';
  }
};

export const DeptHeadChecklistsScreen: React.FC = () => {
  const { theme } = useTheme();
  const { user, activeOrgView } = useAuth();
  const { showToast } = useToast();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const silentPollInFlightRef = useRef(false);

  const [assignments, setAssignments] = useState<ChecklistAssignment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [isInspectorVisible, setIsInspectorVisible] = useState(false);
  const [loadingAssignmentId, setLoadingAssignmentId] = useState<string | null>(null);
  const [actingAssignmentId, setActingAssignmentId] = useState<string | null>(null);
  const [selectedRevisionItemIds, setSelectedRevisionItemIds] = useState<string[]>([]);
  const [revisionNote, setRevisionNote] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const isDeptHeadAccount = user?.orgRole === 'dept_head';
  const isDeptHeadView = isDeptHeadAccount && activeOrgView === 'dept_head';

  const upsertAssignment = useCallback((updated: ChecklistAssignment) => {
    setAssignments((current) => {
      const index = current.findIndex((entry) => entry.id === updated.id);
      if (index < 0) {
        return [updated, ...current];
      }

      const next = current.slice();
      next[index] = updated;
      return next;
    });
  }, []);

  const loadAssignments = useCallback(async (pullRefresh: boolean) => {
    if (!isDeptHeadView) {
      setAssignments([]);
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }

    if (pullRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const payload = await listChecklistAssignments();
      setAssignments(payload);
    } catch (error: any) {
      showToast(error?.message || 'Failed to load checklist review queue.', 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [isDeptHeadView, showToast]);

  useFocusEffect(
    useCallback(() => {
      void loadAssignments(false);
    }, [loadAssignments])
  );

  useEffect(() => {
    if (!isFocused || !isDeptHeadView) {
      return;
    }

    const intervalId = setInterval(() => {
      if (silentPollInFlightRef.current) {
        return;
      }

      silentPollInFlightRef.current = true;
      void listChecklistAssignments()
        .then((payload) => setAssignments(payload))
        .catch(() => undefined)
        .finally(() => {
          silentPollInFlightRef.current = false;
        });
    }, DEPT_HEAD_CHECKLIST_POLL_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [isDeptHeadView, isFocused]);

  const selectedAssignment = useMemo(() => {
    return assignments.find((entry) => entry.id === selectedAssignmentId) || null;
  }, [assignments, selectedAssignmentId]);

  const pendingAssignments = useMemo(() => {
    return assignments.filter((entry) => entry.status === 'submitted');
  }, [assignments]);

  const filteredAssignments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return assignments;
    }

    return assignments.filter((assignment) => {
      const haystack = `${assignment.templateName} ${assignment.employeeName} ${assignment.employeeEmail} ${assignment.status}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [assignments, searchQuery]);

  const bacWaitingAssignments = useMemo(() => {
    return assignments.filter((entry) => entry.status === 'bac_pending').length;
  }, [assignments]);

  const openAssignment = useCallback(async (assignment: ChecklistAssignment) => {
    setSelectedAssignmentId(assignment.id);
    setSelectedRevisionItemIds([]);
    setRevisionNote('');
    setIsInspectorVisible(true);
    setLoadingAssignmentId(assignment.id);
    try {
      const fresh = await getChecklistAssignment(assignment.id);
      upsertAssignment(fresh);
    } catch (error: any) {
      showToast(error?.message || 'Failed to load checklist review details.', 'error');
    } finally {
      setLoadingAssignmentId((current) => (current === assignment.id ? null : current));
    }
  }, [showToast, upsertAssignment]);

  useFocusEffect(
    useCallback(() => {
      const assignmentId = route?.params?.assignmentId;
      if (!assignmentId || assignments.length === 0) {
        return;
      }

      const matched = assignments.find((entry) => entry.id === assignmentId);
      if (!matched) {
        return;
      }

      void openAssignment(matched);
      navigation.setParams?.({ assignmentId: undefined });
    }, [assignments, navigation, openAssignment, route?.params?.assignmentId])
  );

  const toggleRevisionItem = useCallback((itemId: string) => {
    setSelectedRevisionItemIds((current) =>
      current.includes(itemId) ? current.filter((entry) => entry !== itemId) : [...current, itemId]
    );
  }, []);

  const handleApproveAssignment = useCallback(async (assignment: ChecklistAssignment) => {
    setActingAssignmentId(assignment.id);
    try {
      const updated = await approveChecklistAssignmentAsDeptHead(assignment.id);
      upsertAssignment(updated);
      setSelectedRevisionItemIds([]);
      setRevisionNote('');
      showToast(
        assignment.workflowType === 'bac'
          ? `${assignment.templateName} moved to BAC review.`
          : `${assignment.templateName} approved.`,
        'success'
      );
    } catch (error: any) {
      showToast(error?.message || 'Failed to approve checklist.', 'error');
    } finally {
      setActingAssignmentId((current) => (current === assignment.id ? null : current));
    }
  }, [showToast, upsertAssignment]);

  const handleRequestRevision = useCallback(async (assignment: ChecklistAssignment) => {
    if (selectedRevisionItemIds.length === 0) {
      showToast('Select at least one checklist item to return for revision.', 'warning');
      return;
    }

    setActingAssignmentId(assignment.id);
    try {
      const updated = await requestChecklistAssignmentRevision(
        assignment.id,
        selectedRevisionItemIds,
        revisionNote.trim() || undefined
      );
      upsertAssignment(updated);
      setSelectedRevisionItemIds([]);
      setRevisionNote('');
      showToast('Checklist returned for revision.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Failed to return checklist for revision.', 'error');
    } finally {
      setActingAssignmentId((current) => (current === assignment.id ? null : current));
    }
  }, [revisionNote, selectedRevisionItemIds, showToast, upsertAssignment]);

  const renderStatusPill = (status: ChecklistAssignment['status']) => {
    const isPending = status === 'submitted';
    const isComplete = status === 'dept_head_approved' || status === 'bac_pending' || status === 'bac_approved' || status === 'archived';
    const borderColor = isPending ? theme.colors.warning : isComplete ? theme.colors.success : theme.colors.border;
    const backgroundColor = isPending ? theme.colors.warningLight : isComplete ? theme.colors.successLight : theme.colors.surfaceElevated;
    const textColor = isPending ? theme.colors.warning : isComplete ? theme.colors.success : theme.colors.textSecondary;

    return (
      <View style={[styles.statusPill, { borderColor, backgroundColor }]}>
        <Text style={[styles.statusPillText, { color: textColor }]}>{getAssignmentStatusLabel(status)}</Text>
      </View>
    );
  };

  const renderItemRow = (item: ChecklistAssignmentItem, assignment: ChecklistAssignment) => {
    const selectedForRevision = selectedRevisionItemIds.includes(item.id);
    const canSelectForRevision = assignment.status === 'submitted' && item.status !== 'approved';
    const itemBorderColor = item.status === 'needs_revision'
      ? theme.colors.warning
      : item.status === 'approved'
        ? theme.colors.success
        : theme.colors.border;

    return (
      <View
        key={item.id}
        style={[
          styles.itemCard,
          {
            borderColor: itemBorderColor,
            backgroundColor: theme.colors.surfaceElevated,
          },
        ]}
      >
        <View style={styles.itemHeader}>
          <View style={styles.itemCopy}>
            <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{item.label}</Text>
            <Text style={[styles.itemMeta, { color: theme.colors.textSecondary }]}>
              {item.isRequired ? 'Required' : 'Optional'} • Files: {item.files.length} • Status: {item.status.replaceAll('_', ' ')}
            </Text>
          </View>
          <Pressable
            onPress={() => toggleRevisionItem(item.id)}
            disabled={!canSelectForRevision || actingAssignmentId === assignment.id}
            style={({ pressed }) => [
              styles.revisionSelectButton,
              pressed && canSelectForRevision && { opacity: 0.82 },
              (!canSelectForRevision || actingAssignmentId === assignment.id) && { opacity: 0.45 },
            ]}
          >
            <Ionicons
              name={selectedForRevision ? 'checkbox' : 'square-outline'}
              size={18}
              color={selectedForRevision ? theme.colors.warning : theme.colors.textTertiary}
            />
          </Pressable>
        </View>

        {item.instructions ? (
          <Text style={[styles.itemBodyText, { color: theme.colors.textSecondary }]}>{item.instructions}</Text>
        ) : null}
        {item.revisionNote ? (
          <Text style={[styles.revisionText, { color: theme.colors.warning }]}>{item.revisionNote}</Text>
        ) : null}

        {item.files.length > 0 ? (
          item.files.map((file) => (
            <Text key={file.id} style={[styles.fileRowText, { color: theme.colors.textTertiary }]}>
              {file.fileName} • uploaded {formatDateTime(file.uploadedAt)}
            </Text>
          ))
        ) : (
          <Text style={[styles.fileRowText, { color: theme.colors.textTertiary }]}>No files attached yet.</Text>
        )}
      </View>
    );
  };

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
          <Text style={[styles.blockedText, { color: theme.colors.textSecondary }]}>Switch to Department Head mode to review checklist submissions.</Text>
        </View>
      </View>
    );
  }

  const content = (
    <>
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
            onRefresh={() => void loadAssignments(true)}
            tintColor={theme.colors.primary}
          />
        }
      >
        {Platform.OS !== 'web' ? (
          <View style={styles.headerWrap}>
            <Text style={[styles.title, { color: theme.colors.text }]}>Checklist Review</Text>
            <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Review submitted employee checklists, approve clean submissions, or send back only the items that need correction.</Text>
          </View>
        ) : null}

        <View style={styles.metricRow}>
          <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Pending review</Text>
            <Text style={[styles.metricValue, { color: theme.colors.warning }]}>{pendingAssignments.length}</Text>
          </View>
          <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Waiting on BAC</Text>
            <Text style={[styles.metricValue, { color: theme.colors.info }]}>{bacWaitingAssignments}</Text>
          </View>
        </View>

        <View style={[styles.queueCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Queue</Text>
          <Text style={[styles.sectionHint, { color: theme.colors.textSecondary }]}>Open a checklist to inspect its files, then approve it or return specific items for revision.</Text>

          {isLoading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>Loading checklist queue...</Text>
            </View>
          ) : filteredAssignments.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.success} />
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>{assignments.length === 0 ? 'No checklist submissions in your queue yet.' : 'No checklist matches search.'}</Text>
            </View>
          ) : (
            filteredAssignments.map((assignment) => {
              const requiredCount = assignment.items.filter((item) => item.isRequired).length;
              const fileCount = assignment.items.reduce((sum, item) => sum + item.files.length, 0);
              return (
                <Pressable
                  key={assignment.id}
                  onPress={() => void openAssignment(assignment)}
                  style={({ pressed }) => [
                    styles.assignmentCard,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                    },
                    pressed && { opacity: 0.86 },
                  ]}
                >
                  <View style={styles.assignmentHeader}>
                    <View style={styles.assignmentCopy}>
                      <Text style={[styles.assignmentTitle, { color: theme.colors.text }]}>{assignment.templateName}</Text>
                      <Text style={[styles.assignmentMeta, { color: theme.colors.textSecondary }]}>
                        {assignment.employeeName} • {assignment.employeeEmail}
                      </Text>
                      <Text style={[styles.assignmentMeta, { color: theme.colors.textTertiary }]}>
                        {assignment.workflowType === 'bac' ? 'BAC workflow' : 'Department workflow'} • {requiredCount} required items • {fileCount} attached files
                      </Text>
                    </View>
                    {renderStatusPill(assignment.status)}
                  </View>
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>

      <Modal visible={isInspectorVisible} transparent animationType="fade" onRequestClose={() => setIsInspectorVisible(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setIsInspectorVisible(false)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
            onPress={() => {
              // Keep modal open while interacting with content.
            }}
          >
            {selectedAssignment ? (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.assignmentCopy}>
                    <Text style={[styles.modalTitle, { color: theme.colors.text }]}>{selectedAssignment.templateName}</Text>
                    <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}>
                      {selectedAssignment.employeeName} • Submitted {formatDateTime(selectedAssignment.submittedAt || selectedAssignment.updatedAt)}
                    </Text>
                  </View>
                  <Pressable onPress={() => setIsInspectorVisible(false)} style={({ pressed }) => [pressed && { opacity: 0.7 }]}>
                    <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
                  </Pressable>
                </View>

                {loadingAssignmentId === selectedAssignment.id ? (
                  <View style={styles.modalLoadingWrap}>
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                    <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>Refreshing checklist details...</Text>
                  </View>
                ) : null}

                <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
                  {selectedAssignment.items.map((item) => renderItemRow(item, selectedAssignment))}

                  <View style={[styles.revisionCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}>
                    <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Revision note</Text>
                    <Text style={[styles.sectionHint, { color: theme.colors.textSecondary }]}>Only the checked items will reopen for the employee.</Text>
                    <TextInput
                      value={revisionNote}
                      onChangeText={setRevisionNote}
                      placeholder="Tell the employee what to fix"
                      placeholderTextColor={theme.colors.inputPlaceholder}
                      multiline
                      style={[
                        styles.revisionInput,
                        {
                          color: theme.colors.text,
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    />
                  </View>
                </ScrollView>

                <View style={styles.modalActions}>
                  <Pressable
                    onPress={() => void handleRequestRevision(selectedAssignment)}
                    disabled={selectedAssignment.status !== 'submitted' || actingAssignmentId === selectedAssignment.id}
                    style={({ pressed }) => [
                      styles.revisionButton,
                      {
                        borderColor: theme.colors.warning,
                        backgroundColor: theme.colors.warningLight,
                      },
                      pressed && selectedAssignment.status === 'submitted' && { opacity: 0.84 },
                      (selectedAssignment.status !== 'submitted' || actingAssignmentId === selectedAssignment.id) && { opacity: 0.55 },
                    ]}
                  >
                    {actingAssignmentId === selectedAssignment.id ? (
                      <ActivityIndicator size="small" color={theme.colors.warning} />
                    ) : (
                      <>
                        <Ionicons name="return-down-back-outline" size={15} color={theme.colors.warning} />
                        <Text style={[styles.revisionButtonText, { color: theme.colors.warning }]}>Return selected items</Text>
                      </>
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() => void handleApproveAssignment(selectedAssignment)}
                    disabled={selectedAssignment.status !== 'submitted' || actingAssignmentId === selectedAssignment.id}
                    style={({ pressed }) => [
                      styles.approveButton,
                      {
                        backgroundColor: theme.colors.success,
                      },
                      pressed && selectedAssignment.status === 'submitted' && { opacity: 0.84 },
                      (selectedAssignment.status !== 'submitted' || actingAssignmentId === selectedAssignment.id) && { opacity: 0.55 },
                    ]}
                  >
                    {actingAssignmentId === selectedAssignment.id ? (
                      <ActivityIndicator size="small" color={theme.colors.textInverse} />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle-outline" size={15} color={theme.colors.textInverse} />
                        <Text style={[styles.approveButtonText, { color: theme.colors.textInverse }]}>Approve submission</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );

  if (Platform.OS === 'web') {
    return (
      <WebWorkspaceShell
        title="Dept Checklists"
        subtitle="Review submitted employee checklist packages"
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search employee checklists"
      >
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>{content}</View>
      </WebWorkspaceShell>
    );
  }

  return <View style={[styles.container, { backgroundColor: theme.colors.background }]}>{content}</View>;
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1 },
  headerWrap: { marginBottom: spacing.md },
  title: { fontSize: 24, fontWeight: '700' },
  subtitle: { marginTop: spacing.xs, fontSize: 13, lineHeight: 18 },
  metricRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  metricCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    ...shadow.sm,
  },
  metricLabel: { fontSize: 12, fontWeight: '600' },
  metricValue: { marginTop: spacing.xs, fontSize: 26, fontWeight: '800' },
  queueCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    ...shadow.sm,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  sectionHint: { marginTop: 2, fontSize: 12, lineHeight: 17 },
  loadingWrap: { paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.sm },
  loadingText: { fontSize: 12 },
  emptyWrap: { paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.sm },
  emptyText: { fontSize: 13, textAlign: 'center' },
  assignmentCard: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
  },
  assignmentHeader: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', justifyContent: 'space-between' },
  assignmentCopy: { flex: 1, minWidth: 0 },
  assignmentTitle: { fontSize: 15, fontWeight: '700' },
  assignmentMeta: { marginTop: 2, fontSize: 12, lineHeight: 17 },
  statusPill: {
    minHeight: 28,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  statusPillText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  blockedWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  blockedCard: {
    width: '100%',
    maxWidth: 360,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  blockedTitle: { fontSize: 18, fontWeight: '700' },
  blockedText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  modalOverlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 780,
    maxHeight: '88%',
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  modalHeader: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between', alignItems: 'flex-start' },
  modalTitle: { fontSize: 20, fontWeight: '800' },
  modalSubtitle: { marginTop: 2, fontSize: 12, lineHeight: 17 },
  modalLoadingWrap: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.md },
  modalScroll: { marginTop: spacing.md },
  modalScrollContent: { gap: spacing.sm, paddingBottom: spacing.sm },
  itemCard: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  itemHeader: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between', alignItems: 'flex-start' },
  itemCopy: { flex: 1, minWidth: 0 },
  itemTitle: { fontSize: 14, fontWeight: '700' },
  itemMeta: { marginTop: 2, fontSize: 11, lineHeight: 16 },
  revisionSelectButton: { width: 24, alignItems: 'center', justifyContent: 'center' },
  itemBodyText: { fontSize: 12, lineHeight: 18 },
  revisionText: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  fileRowText: { fontSize: 11, lineHeight: 16 },
  revisionCard: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  revisionInput: {
    minHeight: 86,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  modalActions: { marginTop: spacing.md, flexDirection: 'row', gap: spacing.sm },
  revisionButton: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  revisionButtonText: { fontSize: 13, fontWeight: '700' },
  approveButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  approveButtonText: { fontSize: 13, fontWeight: '700' },
});

export default DeptHeadChecklistsScreen;
