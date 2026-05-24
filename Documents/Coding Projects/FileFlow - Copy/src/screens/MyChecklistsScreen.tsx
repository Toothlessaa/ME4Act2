import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW, spacing, useTheme } from '../theme';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { normalizeOrgRole } from '../services/rbac';
import WebWorkspaceShell from '../components/web/WebWorkspaceShell';
import {
  attachChecklistAssignmentFile,
  getChecklistAssignment,
  listChecklistAssignments,
  submitChecklistAssignment,
} from '../api/checklistApi';
import { uploadFile } from '../api/filesApi';
import type { ChecklistAssignment, ChecklistAssignmentItem, ChecklistAssignmentStatus } from '@/types/checklists';

const formatDateTime = (value?: string): string => {
  if (!value) {
    return 'Not yet';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown';
  }

  return parsed.toLocaleString();
};

const normalizeEmail = (value?: string): string => String(value || '').trim().toLowerCase();

const getStatusLabel = (status: ChecklistAssignmentStatus): string => {
  switch (status) {
    case 'draft':
      return 'Draft';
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
      return status;
  }
};

const MyChecklistsScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const isBacSecretariat = normalizeOrgRole(user?.orgRole) === 'bac_secretariat';

  const [assignments, setAssignments] = useState<ChecklistAssignment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [isDetailsVisible, setIsDetailsVisible] = useState(false);
  const [loadingAssignmentId, setLoadingAssignmentId] = useState<string | null>(null);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [submittingAssignmentId, setSubmittingAssignmentId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const upsertAssignment = useCallback((nextAssignment: ChecklistAssignment) => {
    setAssignments((current) => {
      const index = current.findIndex((entry) => entry.id === nextAssignment.id);
      if (index < 0) {
        return [nextAssignment, ...current];
      }

      const next = current.slice();
      next[index] = nextAssignment;
      return next;
    });
  }, []);

  const loadAssignments = useCallback(async (pullRefresh: boolean) => {
    if (pullRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      const payload = await listChecklistAssignments({ mine: true });
      const currentEmail = normalizeEmail(user?.email);
      const strictlyMine = currentEmail
        ? payload.filter((assignment) => normalizeEmail(assignment.employeeEmail) === currentEmail)
        : [];
      setAssignments(strictlyMine);
    } catch (error: any) {
      showToast(error?.message || 'Failed to load checklists.', 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast, user?.email]);

  useFocusEffect(
    useCallback(() => {
      void loadAssignments(false);
    }, [loadAssignments])
  );

  const selectedAssignment = useMemo(() => {
    return assignments.find((assignment) => assignment.id === selectedAssignmentId) || null;
  }, [assignments, selectedAssignmentId]);

  const visibleAssignments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return assignments;
    }

    return assignments.filter((assignment) => {
      const haystack = `${assignment.templateName} ${assignment.status} ${assignment.workflowType}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [assignments, searchQuery]);

  const openAssignmentDetails = useCallback(async (assignment: ChecklistAssignment) => {
    setSelectedAssignmentId(assignment.id);
    setIsDetailsVisible(true);
    setLoadingAssignmentId(assignment.id);
    try {
      const fresh = await getChecklistAssignment(assignment.id);
      upsertAssignment(fresh);
    } catch (error: any) {
      showToast(error?.message || 'Failed to load checklist details.', 'error');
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

      void openAssignmentDetails(matched);
      navigation.setParams?.({ assignmentId: undefined });
    }, [assignments, navigation, openAssignmentDetails, route?.params?.assignmentId])
  );

  const handleAttachFile = useCallback(async (assignment: ChecklistAssignment, item: ChecklistAssignmentItem) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (result.canceled || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const ownerEmail = user?.email?.trim() || assignment.employeeEmail;
      if (!ownerEmail) {
        showToast('Sign in again before uploading checklist files.', 'warning');
        return;
      }

      setUploadingItemId(item.id);

      const uploaded = await uploadFile(null, {
        name: asset.name || `Checklist-${Date.now()}`,
        size: typeof asset.size === 'number' ? asset.size : 0,
        mimeType: asset.mimeType || 'application/octet-stream',
        owner: ownerEmail,
        previewUri: asset.uri,
      });

      const updatedAssignment = await attachChecklistAssignmentFile(assignment.id, item.id, {
        fileItemId: uploaded.id,
        fileName: uploaded.name,
      });

      upsertAssignment(updatedAssignment);
      showToast(`Attached ${uploaded.name} to ${item.label}.`, 'success');
    } catch (error: any) {
      showToast(error?.message || 'Failed to attach file to checklist item.', 'error');
    } finally {
      setUploadingItemId((current) => (current === item.id ? null : current));
    }
  }, [showToast, upsertAssignment, user?.email]);

  const handleSubmitAssignment = useCallback(async (assignment: ChecklistAssignment) => {
    setSubmittingAssignmentId(assignment.id);
    try {
      const updated = await submitChecklistAssignment(assignment.id);
      upsertAssignment(updated);
      showToast(`${assignment.templateName} submitted for review.`, 'success');
    } catch (error: any) {
      showToast(error?.message || 'Failed to submit checklist.', 'error');
    } finally {
      setSubmittingAssignmentId((current) => (current === assignment.id ? null : current));
    }
  }, [showToast, upsertAssignment]);

  const renderStatusBadge = (status: ChecklistAssignmentStatus) => {
    const isApproved = status === 'dept_head_approved' || status === 'bac_approved' || status === 'archived';
    const isNeedsAttention = status === 'needs_revision' || status === 'bac_pending';
    const backgroundColor = isApproved
      ? theme.colors.successLight
      : isNeedsAttention
        ? theme.colors.warningLight
        : theme.colors.surfaceElevated;
    const borderColor = isApproved
      ? theme.colors.success
      : isNeedsAttention
        ? theme.colors.warning
        : theme.colors.border;
    const textColor = isApproved
      ? theme.colors.success
      : isNeedsAttention
        ? theme.colors.warning
        : theme.colors.textSecondary;

    return (
      <View style={[styles.badge, { backgroundColor, borderColor }]}>
        <Text style={[styles.badgeText, { color: textColor }]}>{getStatusLabel(status)}</Text>
      </View>
    );
  };

  const content = (
    <>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + spacing.lg,
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.lg,
          gap: spacing.md,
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
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.colors.text }]}>My Checklists</Text>
            <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Upload required files, track approvals, and resubmit only the rejected items when a checklist is returned.</Text>
          </View>
        ) : null}

        {isBacSecretariat ? (
          <View style={[styles.quickActionCard, { backgroundColor: theme.colors.infoLight, borderColor: theme.colors.info }]}> 
            <View style={styles.quickActionCopy}>
              <Text style={[styles.quickActionTitle, { color: theme.colors.info }]}>BAC Secretariat tools</Text>
              <Text style={[styles.quickActionText, { color: theme.colors.textSecondary }]}>Open BAC Final Review to process submissions that were approved by department heads.</Text>
            </View>
            <Pressable
              onPress={() => navigation.navigate('BacChecklists')}
              style={({ pressed }) => [styles.quickActionButton, { backgroundColor: theme.colors.info }, pressed && { opacity: 0.84 }]}
            >
              <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.textInverse} />
              <Text style={[styles.quickActionButtonText, { color: theme.colors.textInverse }]}>Open BAC Review</Text>
            </Pressable>
          </View>
        ) : null}

        {isLoading ? (
          <View style={[styles.loadingCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>Loading your checklist assignments...</Text>
          </View>
        ) : visibleAssignments.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}> 
            <Ionicons name="clipboard-outline" size={22} color={theme.colors.textTertiary} />
            <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>{assignments.length === 0 ? 'No checklists assigned yet' : 'No checklist matches search'}</Text>
            <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>{assignments.length === 0 ? 'Once an admin assigns a checklist template to your account, it will appear here.' : 'Try a different checklist search keyword.'}</Text>
          </View>
        ) : (
          visibleAssignments.map((assignment) => {
            const uploadedCount = assignment.items.filter((item) => item.files.length > 0).length;
            const requiredCount = assignment.items.filter((item) => item.isRequired).length;
            const revisionCount = assignment.items.filter((item) => item.status === 'needs_revision').length;

            return (
              <Pressable
                key={assignment.id}
                onPress={() => void openAssignmentDetails(assignment)}
                style={({ pressed, hovered }: any) => [
                  styles.card,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                  hovered && { opacity: 0.97 },
                  pressed && { opacity: 0.86 },
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.cardTextWrap}>
                    <Text style={[styles.cardTitle, { color: theme.colors.text }]}>{assignment.templateName}</Text>
                    <Text style={[styles.cardMeta, { color: theme.colors.textSecondary }]}>Workflow: {assignment.workflowType === 'bac' ? 'BAC final approval' : 'Department head final approval'}</Text>
                  </View>
                  {renderStatusBadge(assignment.status)}
                </View>

                <View style={styles.metricsRow}>
                  <Text style={[styles.metricText, { color: theme.colors.textSecondary }]}>Files attached: {uploadedCount}/{assignment.items.length}</Text>
                  <Text style={[styles.metricText, { color: theme.colors.textSecondary }]}>Required items: {requiredCount}</Text>
                  <Text style={[styles.metricText, { color: revisionCount > 0 ? theme.colors.warning : theme.colors.textSecondary }]}>Needs revision: {revisionCount}</Text>
                </View>

                <Text style={[styles.cardMeta, { color: theme.colors.textTertiary }]}>Assigned {formatDateTime(assignment.assignedAt)}</Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <Modal visible={isDetailsVisible} transparent animationType="fade" onRequestClose={() => setIsDetailsVisible(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setIsDetailsVisible(false)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
            onPress={() => {
              // Keep modal open while interacting with content.
            }}
          >
            {selectedAssignment ? (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.cardTextWrap}>
                    <Text style={[styles.modalTitle, { color: theme.colors.text }]}>{selectedAssignment.templateName}</Text>
                    <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}>{selectedAssignment.workflowType === 'bac' ? 'BAC checklist' : 'Department checklist'} • {getStatusLabel(selectedAssignment.status)}</Text>
                  </View>
                  <Pressable onPress={() => setIsDetailsVisible(false)} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
                    <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
                  </Pressable>
                </View>

                {selectedAssignment.status === 'needs_revision' ? (
                  <View
                    style={[
                      styles.resubmitAlert,
                      {
                        borderColor: theme.colors.danger,
                        backgroundColor: theme.colors.dangerLight,
                      },
                    ]}
                  >
                    <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
                    <View style={styles.cardTextWrap}>
                      <Text style={[styles.resubmitAlertTitle, { color: theme.colors.danger }]}>Needs resubmission</Text>
                      <Text style={[styles.resubmitAlertText, { color: theme.colors.textSecondary }]}>Items marked in red were returned by reviewer. Re-upload those files first, then submit checklist again.</Text>
                    </View>
                  </View>
                ) : null}

                {loadingAssignmentId === selectedAssignment.id ? (
                  <View style={styles.modalLoadingWrap}>
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                    <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>Refreshing checklist details...</Text>
                  </View>
                ) : null}

                <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
                  {selectedAssignment.items.map((item) => {
                    const canEditItem = selectedAssignment.status === 'draft' || selectedAssignment.status === 'needs_revision';
                    const latestFile = item.files[0];
                    const isUploading = uploadingItemId === item.id;
                    const isLocked = item.status === 'approved';
                    const itemBorder = item.status === 'needs_revision'
                      ? theme.colors.danger
                      : item.status === 'approved'
                        ? theme.colors.success
                        : theme.colors.border;
                    const isRevisionItem = item.status === 'needs_revision';

                    return (
                      <View
                        key={item.id}
                        style={[styles.itemCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: itemBorder }]}
                      >
                        <View style={styles.itemHeader}>
                          <View style={styles.cardTextWrap}>
                            <Text style={[styles.itemTitle, { color: theme.colors.text }]}>{item.label}</Text>
                            <Text style={[styles.itemMeta, { color: theme.colors.textSecondary }]}> 
                              {item.isRequired ? 'Required' : 'Optional'} • {item.status.replaceAll('_', ' ')}
                            </Text>
                            {isRevisionItem ? (
                              <Text style={[styles.resubmitItemLabel, { color: theme.colors.danger }]}>Needs to be resubmitted</Text>
                            ) : null}
                          </View>
                          {item.status === 'approved' ? (
                            <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
                          ) : item.status === 'needs_revision' ? (
                            <Ionicons name="alert-circle" size={18} color={theme.colors.danger} />
                          ) : (
                            <Ionicons name="document-attach-outline" size={18} color={theme.colors.textSecondary} />
                          )}
                        </View>

                        {item.instructions ? (
                          <Text style={[styles.itemBodyText, { color: theme.colors.textSecondary }]}>{item.instructions}</Text>
                        ) : null}
                        {item.revisionNote ? (
                          <Text style={[styles.revisionNote, { color: theme.colors.danger }]}>{item.revisionNote}</Text>
                        ) : null}

                        <Text style={[styles.itemBodyText, { color: theme.colors.textTertiary }]}>Latest file: {latestFile ? latestFile.fileName : 'No file attached yet'}</Text>

                        <Pressable
                          onPress={() => void handleAttachFile(selectedAssignment, item)}
                          disabled={!canEditItem || isLocked || isUploading}
                          style={({ pressed, hovered }: any) => [
                            styles.attachButton,
                            {
                              borderColor: theme.colors.primary,
                              backgroundColor: theme.colors.primaryLight,
                            },
                            hovered && canEditItem && !isLocked && !isUploading && { opacity: 0.94 },
                            pressed && canEditItem && !isLocked && !isUploading && { opacity: 0.84 },
                            (!canEditItem || isLocked || isUploading) && { opacity: 0.5 },
                          ]}
                        >
                          {isUploading ? (
                            <ActivityIndicator size="small" color={theme.colors.primary} />
                          ) : (
                            <>
                              <Ionicons name="cloud-upload-outline" size={15} color={theme.colors.primary} />
                              <Text style={[styles.attachButtonText, { color: theme.colors.primary }]}>
                                {latestFile ? 'Replace file' : 'Upload file'}
                              </Text>
                            </>
                          )}
                        </Pressable>
                      </View>
                    );
                  })}

                  {selectedAssignment.reviewDecisions.length > 0 ? (
                    <View style={[styles.timelineCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}>
                      <Text style={[styles.timelineTitle, { color: theme.colors.text }]}>Review timeline</Text>
                      {selectedAssignment.reviewDecisions.slice(0, 6).map((decision) => (
                        <Text key={decision.id} style={[styles.timelineText, { color: theme.colors.textSecondary }]}>
                          {formatDateTime(decision.createdAt)} • {decision.action.replaceAll('_', ' ')} • {decision.stage}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </ScrollView>

                <View style={styles.modalFooter}>
                  <Pressable
                    onPress={() => void handleSubmitAssignment(selectedAssignment)}
                    disabled={!(selectedAssignment.status === 'draft' || selectedAssignment.status === 'needs_revision') || submittingAssignmentId === selectedAssignment.id}
                    style={({ pressed, hovered }: any) => [
                      styles.submitButton,
                      { backgroundColor: theme.colors.primary },
                      hovered && { opacity: 0.94 },
                      pressed && { opacity: 0.84 },
                      (!(selectedAssignment.status === 'draft' || selectedAssignment.status === 'needs_revision') ||
                        submittingAssignmentId === selectedAssignment.id) && { opacity: 0.6 },
                    ]}
                  >
                    {submittingAssignmentId === selectedAssignment.id ? (
                      <ActivityIndicator size="small" color={theme.colors.textInverse} />
                    ) : (
                      <Text style={[styles.submitButtonText, { color: theme.colors.textInverse }]}>Submit checklist</Text>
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
        title="My Checklists"
        subtitle="Upload required files, track approvals, and resubmit only rejected items"
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search checklists"
      >
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>{content}</View>
      </WebWorkspaceShell>
    );
  }

  return <View style={[styles.container, { backgroundColor: theme.colors.background }]}>{content}</View>;
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    gap: spacing.xs,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  quickActionCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  quickActionCopy: {
    gap: 4,
  },
  quickActionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  quickActionText: {
    fontSize: 12,
    lineHeight: 17,
  },
  quickActionButton: {
    minHeight: 36,
    borderRadius: borderRadius.round,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  quickActionButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  loadingCard: {
    minHeight: 92,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  loadingText: {
    fontSize: 12,
  },
  emptyCard: {
    minHeight: 180,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 340,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  cardTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  cardMeta: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
  },
  metricsRow: {
    gap: spacing.xs,
  },
  metricText: {
    fontSize: 12,
  },
  badge: {
    minHeight: 28,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 720,
    maxHeight: '88%',
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  modalSubtitle: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
  },
  modalLoadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  resubmitAlert: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  resubmitAlertTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  resubmitAlertText: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
  },
  modalScroll: {
    marginTop: spacing.md,
  },
  modalScrollContent: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  itemCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  itemMeta: {
    marginTop: 2,
    fontSize: 11,
    textTransform: 'uppercase',
  },
  resubmitItemLabel: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  itemBodyText: {
    fontSize: 12,
    lineHeight: 17,
  },
  revisionNote: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  attachButton: {
    minHeight: 38,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  attachButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  timelineCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  timelineTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  timelineText: {
    fontSize: 12,
    lineHeight: 17,
  },
  modalFooter: {
    marginTop: spacing.md,
  },
  submitButton: {
    minHeight: 46,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButtonText: {
    fontSize: 14,
    fontWeight: '800',
  },
});

export default MyChecklistsScreen;
