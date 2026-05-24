import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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

import { borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW, shadow, spacing, useTheme } from '../theme';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { normalizeOrgRole } from '../services/rbac';
import WebWorkspaceShell from '../components/web/WebWorkspaceShell';
import {
  approveChecklistAssignmentAsBacSec,
  archiveChecklistAssignment,
  getChecklistAssignment,
  listChecklistAssignments,
  requestChecklistAssignmentRevision,
} from '../api/checklistApi';
import { listItemsByParent } from '../api/filesApi';
import type { ChecklistAssignment, ChecklistAssignmentItem } from '@/types/checklists';

const BAC_CHECKLIST_POLL_INTERVAL_MS = 4000;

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

const normalizeName = (value?: string): string => String(value || '').trim().toLowerCase();

async function resolveArchiveProjectFolderId(params: {
  year: number;
  procurementType: string;
  projectName: string;
}): Promise<string | null> {
  const rootFolders = await listItemsByParent(null);
  const archiveRoot = rootFolders.find(
    (item) => item.type === 'folder' && normalizeName(item.name) === 'bac_archive'
  );

  if (!archiveRoot) {
    return null;
  }

  const yearFolders = await listItemsByParent(archiveRoot.id);
  const yearFolder = yearFolders.find(
    (item) => item.type === 'folder' && normalizeName(item.name) === String(params.year)
  );

  if (!yearFolder) {
    return null;
  }

  const procurementFolders = await listItemsByParent(yearFolder.id);
  const procurementFolder = procurementFolders.find(
    (item) => item.type === 'folder' && normalizeName(item.name) === normalizeName(params.procurementType)
  );

  if (!procurementFolder) {
    return null;
  }

  const projectFolders = await listItemsByParent(procurementFolder.id);
  const projectFolder = projectFolders.find(
    (item) => item.type === 'folder' && normalizeName(item.name) === normalizeName(params.projectName)
  );

  return projectFolder?.id || null;
}

const getStatusLabel = (status: ChecklistAssignment['status']): string => {
  switch (status) {
    case 'bac_pending':
      return 'Ready for BAC';
    case 'bac_approved':
      return 'BAC approved';
    case 'archived':
      return 'Archived';
    case 'needs_revision':
      return 'Needs revision';
    default:
      return status.replaceAll('_', ' ');
  }
};

const BacChecklistsScreen: React.FC = () => {
  const { theme } = useTheme();
  const { user } = useAuth();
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
  const [activeQueueTab, setActiveQueueTab] = useState<'pending' | 'approved' | 'archived'>('pending');
  const [isArchiveModalVisible, setIsArchiveModalVisible] = useState(false);
  const [archiveYear, setArchiveYear] = useState(String(new Date().getFullYear()));
  const [archiveProcurementType, setArchiveProcurementType] = useState<'Goods' | 'Infrastructure' | 'Services' | 'Others'>('Goods');
  const [archiveProjectName, setArchiveProjectName] = useState('');
  const [archiveResolutionNumber, setArchiveResolutionNumber] = useState('');
  const [archiveSupplierContractor, setArchiveSupplierContractor] = useState('');
  const [archiveDocumentDate, setArchiveDocumentDate] = useState('');
  const [isOpeningArchivePath, setIsOpeningArchivePath] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const isBacSecretariat = normalizeOrgRole(user?.orgRole) === 'bac_secretariat';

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
    if (!isBacSecretariat) {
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
      const payload = await listChecklistAssignments({ workflowType: 'bac' });
      setAssignments(payload);
    } catch (error: any) {
      showToast(error?.message || 'Failed to load BAC checklist queue.', 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [isBacSecretariat, showToast]);

  useFocusEffect(
    useCallback(() => {
      void loadAssignments(false);
    }, [loadAssignments])
  );

  useEffect(() => {
    if (!isFocused || !isBacSecretariat) {
      return;
    }

    const intervalId = setInterval(() => {
      if (silentPollInFlightRef.current) {
        return;
      }

      silentPollInFlightRef.current = true;
      void listChecklistAssignments({ workflowType: 'bac' })
        .then((payload) => setAssignments(payload))
        .catch(() => undefined)
        .finally(() => {
          silentPollInFlightRef.current = false;
        });
    }, BAC_CHECKLIST_POLL_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [isBacSecretariat, isFocused]);

  const selectedAssignment = useMemo(() => {
    return assignments.find((entry) => entry.id === selectedAssignmentId) || null;
  }, [assignments, selectedAssignmentId]);

  const pendingAssignments = useMemo(() => assignments.filter((entry) => entry.status === 'bac_pending'), [assignments]);
  const approvedAssignments = useMemo(() => assignments.filter((entry) => entry.status === 'bac_approved'), [assignments]);
  const archivedAssignments = useMemo(() => assignments.filter((entry) => entry.status === 'archived'), [assignments]);
  const visibleQueueAssignments = useMemo(() => {
    if (activeQueueTab === 'approved') {
      return approvedAssignments;
    }

    if (activeQueueTab === 'archived') {
      return archivedAssignments;
    }

    return pendingAssignments;
  }, [activeQueueTab, approvedAssignments, archivedAssignments, pendingAssignments]);

  const filteredQueueAssignments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return visibleQueueAssignments;
    }

    return visibleQueueAssignments.filter((assignment) => {
      const haystack = `${assignment.templateName} ${assignment.employeeName} ${assignment.department || ''} ${assignment.status}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [searchQuery, visibleQueueAssignments]);

  const openAssignment = useCallback(async (assignment: ChecklistAssignment) => {
    setSelectedAssignmentId(assignment.id);
    setSelectedRevisionItemIds([]);
    setRevisionNote('');
    setIsInspectorVisible(true);
    setLoadingAssignmentId(assignment.id);
    try {
      const fresh = await getChecklistAssignment(assignment.id);
      upsertAssignment(fresh);
      const normalizedProjectName = String(fresh.templateName || assignment.templateName || '').trim();
      setArchiveProjectName(normalizedProjectName);
      setArchiveProcurementType('Goods');
      setArchiveYear(String(new Date().getFullYear()));
      setArchiveResolutionNumber('');
      setArchiveSupplierContractor('');
      setArchiveDocumentDate('');
    } catch (error: any) {
      showToast(error?.message || 'Failed to load BAC checklist details.', 'error');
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

  const handleApprove = useCallback(async (assignment: ChecklistAssignment) => {
    setActingAssignmentId(assignment.id);
    try {
      const updated = await approveChecklistAssignmentAsBacSec(assignment.id);
      upsertAssignment(updated);
      showToast(`${assignment.templateName} approved for BAC finalization.`, 'success');
    } catch (error: any) {
      showToast(error?.message || 'Failed to approve BAC checklist.', 'error');
    } finally {
      setActingAssignmentId((current) => (current === assignment.id ? null : current));
    }
  }, [showToast, upsertAssignment]);

  const handleArchive = useCallback(async (assignment: ChecklistAssignment) => {
    const parsedYear = Number.parseInt(archiveYear.trim(), 10);
    if (!Number.isFinite(parsedYear) || parsedYear < 2000 || parsedYear > 9999) {
      showToast('Enter a valid archive year.', 'warning');
      return;
    }

    const normalizedProjectName = archiveProjectName.trim();
    if (!normalizedProjectName) {
      showToast('Project name is required for BAC archive path.', 'warning');
      return;
    }

    setActingAssignmentId(assignment.id);
    try {
      const updated = await archiveChecklistAssignment(assignment.id, {
        archiveRoot: 'BAC_ARCHIVE',
        documentYear: parsedYear,
        procurementType: archiveProcurementType,
        projectName: normalizedProjectName,
        bacResolutionNumber: archiveResolutionNumber.trim() || undefined,
        supplierContractor: archiveSupplierContractor.trim() || undefined,
        documentDate: archiveDocumentDate.trim() || undefined,
        note: `Archived by BAC secretariat to BAC_ARCHIVE/${parsedYear}/${archiveProcurementType}/${normalizedProjectName}`,
      });
      upsertAssignment(updated);

      const resolvedFolderId = await resolveArchiveProjectFolderId({
        year: parsedYear,
        procurementType: archiveProcurementType,
        projectName: normalizedProjectName,
      });

      setIsArchiveModalVisible(false);
      const archivePath = `BAC_ARCHIVE/${parsedYear}/${archiveProcurementType}/${normalizedProjectName}`;
      if (resolvedFolderId) {
        navigation.navigate('Drive', {
          screen: 'Folder',
          params: {
            folderId: resolvedFolderId,
            folderName: normalizedProjectName,
          },
        });
        showToast(`${assignment.templateName} copied to ${archivePath}.`, 'success');
      } else {
        showToast(`${assignment.templateName} archived, but folder could not be opened automatically. Path: ${archivePath}`, 'info');
      }
      setIsInspectorVisible(false);
      setSelectedAssignmentId(null);
    } catch (error: any) {
      showToast(error?.message || 'Failed to archive BAC checklist.', 'error');
    } finally {
      setActingAssignmentId((current) => (current === assignment.id ? null : current));
    }
  }, [archiveDocumentDate, archiveProcurementType, archiveProjectName, archiveResolutionNumber, archiveSupplierContractor, archiveYear, showToast, upsertAssignment]);

  const handleOpenArchivePath = useCallback(async () => {
    const parsedYear = Number.parseInt(archiveYear.trim(), 10);
    if (!Number.isFinite(parsedYear) || parsedYear < 2000 || parsedYear > 9999) {
      showToast('Enter a valid archive year first.', 'warning');
      return;
    }

    const normalizedProjectName = archiveProjectName.trim();
    if (!normalizedProjectName) {
      showToast('Enter project name first.', 'warning');
      return;
    }

    setIsOpeningArchivePath(true);
    try {
      const projectFolderId = await resolveArchiveProjectFolderId({
        year: parsedYear,
        procurementType: archiveProcurementType,
        projectName: normalizedProjectName,
      });

      if (!projectFolderId) {
        showToast(`Project folder ${normalizedProjectName} not found yet.`, 'info');
        return;
      }

      setIsArchiveModalVisible(false);
      setIsInspectorVisible(false);
      setSelectedAssignmentId(null);
      navigation.navigate('Drive', {
        screen: 'Folder',
        params: {
          folderId: projectFolderId,
          folderName: normalizedProjectName,
        },
      });
      showToast(`Opened BAC_ARCHIVE/${parsedYear}/${archiveProcurementType}/${normalizedProjectName}.`, 'success');
    } catch (error: any) {
      showToast(error?.message || 'Failed to open BAC archive path.', 'error');
    } finally {
      setIsOpeningArchivePath(false);
    }
  }, [archiveProcurementType, archiveProjectName, archiveYear, navigation, showToast]);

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
      showToast('Checklist returned to the employee for revision.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Failed to request BAC revision.', 'error');
    } finally {
      setActingAssignmentId((current) => (current === assignment.id ? null : current));
    }
  }, [revisionNote, selectedRevisionItemIds, showToast, upsertAssignment]);

  const renderStatusPill = (status: ChecklistAssignment['status']) => {
    const isPending = status === 'bac_pending';
    const isApproved = status === 'bac_approved' || status === 'archived';
    return (
      <View
        style={[
          styles.statusPill,
          {
            borderColor: isPending ? theme.colors.warning : isApproved ? theme.colors.success : theme.colors.border,
            backgroundColor: isPending ? theme.colors.warningLight : isApproved ? theme.colors.successLight : theme.colors.surfaceElevated,
          },
        ]}
      >
        <Text
          style={[
            styles.statusPillText,
            { color: isPending ? theme.colors.warning : isApproved ? theme.colors.success : theme.colors.textSecondary },
          ]}
        >
          {getStatusLabel(status)}
        </Text>
      </View>
    );
  };

  const renderItemRow = (item: ChecklistAssignmentItem, assignment: ChecklistAssignment) => {
    const selectedForRevision = selectedRevisionItemIds.includes(item.id);
    const canSelectForRevision = assignment.status === 'bac_pending' && item.status !== 'approved';
    return (
      <View
        key={item.id}
        style={[
          styles.itemCard,
          {
            borderColor:
              item.status === 'needs_revision'
                ? theme.colors.warning
                : item.status === 'approved'
                  ? theme.colors.success
                  : theme.colors.border,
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

        {item.instructions ? <Text style={[styles.itemBodyText, { color: theme.colors.textSecondary }]}>{item.instructions}</Text> : null}
        {item.revisionNote ? <Text style={[styles.revisionText, { color: theme.colors.warning }]}>{item.revisionNote}</Text> : null}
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

  if (!isBacSecretariat) {
    return (
      <View style={[styles.blockedWrap, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.blockedCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Ionicons name="lock-closed-outline" size={24} color={theme.colors.warning} />
          <Text style={[styles.blockedTitle, { color: theme.colors.text }]}>BAC workspace unavailable</Text>
          <Text style={[styles.blockedText, { color: theme.colors.textSecondary }]}>This account is not a BAC Secretariat account.</Text>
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
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void loadAssignments(true)} tintColor={theme.colors.primary} />}
      >
        {Platform.OS !== 'web' ? (
          <View style={styles.headerWrap}>
            <Text style={[styles.title, { color: theme.colors.text }]}>BAC Final Review</Text>
            <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Review BAC-routed checklist submissions after department-head approval, approve them, or send only specific items back for correction.</Text>
          </View>
        ) : null}

        <View style={styles.metricRow}>
          <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Ready for BAC</Text>
            <Text style={[styles.metricValue, { color: theme.colors.warning }]}>{pendingAssignments.length}</Text>
          </View>
          <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Approved</Text>
            <Text style={[styles.metricValue, { color: theme.colors.success }]}>{approvedAssignments.length}</Text>
          </View>
          <View style={[styles.metricCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Text style={[styles.metricLabel, { color: theme.colors.textSecondary }]}>Archived</Text>
            <Text style={[styles.metricValue, { color: theme.colors.info }]}>{archivedAssignments.length}</Text>
          </View>
        </View>

        <View style={[styles.queueCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Queue</Text>
          <Text style={[styles.sectionHint, { color: theme.colors.textSecondary }]}>Open a submission to inspect its documents, approve final review, or mark it archived once BAC filing is done.</Text>

          <View style={styles.queueTabsRow}>
            {([
              { key: 'pending' as const, label: 'Ready', count: pendingAssignments.length },
              { key: 'approved' as const, label: 'Approved', count: approvedAssignments.length },
              { key: 'archived' as const, label: 'Archived', count: archivedAssignments.length },
            ]).map((option) => {
              const selected = activeQueueTab === option.key;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setActiveQueueTab(option.key)}
                  style={({ pressed }) => [
                    styles.queueTab,
                    {
                      borderColor: selected ? theme.colors.primary : theme.colors.border,
                      backgroundColor: selected ? theme.colors.primaryLight : theme.colors.surfaceElevated,
                    },
                    pressed && { opacity: 0.84 },
                  ]}
                >
                  <Text style={[styles.queueTabText, { color: selected ? theme.colors.primary : theme.colors.textSecondary }]}>
                    {option.label} ({option.count})
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {isLoading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>Loading BAC queue...</Text>
            </View>
          ) : filteredQueueAssignments.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.success} />
              <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>{visibleQueueAssignments.length === 0 ? 'No submissions in this queue tab right now.' : 'No submission matches search.'}</Text>
            </View>
          ) : (
            filteredQueueAssignments.map((assignment) => (
              <Pressable
                key={assignment.id}
                onPress={() => void openAssignment(assignment)}
                style={({ pressed }) => [
                  styles.assignmentCard,
                  { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border },
                  pressed && { opacity: 0.86 },
                ]}
              >
                <View style={styles.assignmentHeader}>
                  <View style={styles.assignmentCopy}>
                    <Text style={[styles.assignmentTitle, { color: theme.colors.text }]}>{assignment.templateName}</Text>
                    <Text style={[styles.assignmentMeta, { color: theme.colors.textSecondary }]}>
                      {assignment.employeeName} • {assignment.department || 'Unassigned department'}
                    </Text>
                    {assignment.status === 'archived' ? (
                      <Text style={[styles.assignmentMeta, { color: theme.colors.textTertiary }]}>Archived {formatDateTime(assignment.archivedAt || assignment.updatedAt)}</Text>
                    ) : (
                      <Text style={[styles.assignmentMeta, { color: theme.colors.textTertiary }]}>Dept head approved {formatDateTime(assignment.deptHeadApprovedAt || assignment.updatedAt)}</Text>
                    )}
                  </View>
                  {renderStatusPill(assignment.status)}
                </View>
              </Pressable>
            ))
          )}
        </View>
      </ScrollView>

      <Modal visible={isInspectorVisible} transparent animationType="fade" onRequestClose={() => setIsInspectorVisible(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setIsInspectorVisible(false)}>
          <Pressable style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]} onPress={() => {}}>
            {selectedAssignment ? (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.assignmentCopy}>
                    <Text style={[styles.modalTitle, { color: theme.colors.text }]}>{selectedAssignment.templateName}</Text>
                    <Text style={[styles.modalSubtitle, { color: theme.colors.textSecondary }]}>Dept head approved {formatDateTime(selectedAssignment.deptHeadApprovedAt || selectedAssignment.updatedAt)}</Text>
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
                      placeholder="Tell the employee what to fix before BAC approval"
                      placeholderTextColor={theme.colors.inputPlaceholder}
                      multiline
                      style={[
                        styles.revisionInput,
                        { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                      ]}
                    />
                  </View>
                </ScrollView>

                <View style={styles.modalActions}>
                  <Pressable
                    onPress={() => void handleRequestRevision(selectedAssignment)}
                    disabled={selectedAssignment.status !== 'bac_pending' || actingAssignmentId === selectedAssignment.id}
                    style={({ pressed }) => [
                      styles.revisionButton,
                      { borderColor: theme.colors.warning, backgroundColor: theme.colors.warningLight },
                      pressed && selectedAssignment.status === 'bac_pending' && { opacity: 0.84 },
                      (selectedAssignment.status !== 'bac_pending' || actingAssignmentId === selectedAssignment.id) && { opacity: 0.55 },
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
                    onPress={() => {
                      if (selectedAssignment.status === 'bac_approved') {
                        setIsArchiveModalVisible(true);
                        return;
                      }

                      void handleApprove(selectedAssignment);
                    }}
                    disabled={!['bac_pending', 'bac_approved'].includes(selectedAssignment.status) || actingAssignmentId === selectedAssignment.id}
                    style={({ pressed }) => [
                      styles.approveButton,
                      { backgroundColor: selectedAssignment.status === 'bac_approved' ? theme.colors.info : theme.colors.success },
                      pressed && ['bac_pending', 'bac_approved'].includes(selectedAssignment.status) && { opacity: 0.84 },
                      (!['bac_pending', 'bac_approved'].includes(selectedAssignment.status) || actingAssignmentId === selectedAssignment.id) && { opacity: 0.55 },
                    ]}
                  >
                    {actingAssignmentId === selectedAssignment.id ? (
                      <ActivityIndicator size="small" color={theme.colors.textInverse} />
                    ) : (
                      <>
                        <Ionicons
                          name={selectedAssignment.status === 'bac_approved' ? 'archive-outline' : 'checkmark-circle-outline'}
                          size={15}
                          color={theme.colors.textInverse}
                        />
                        <Text style={[styles.approveButtonText, { color: theme.colors.textInverse }]}>
                          {selectedAssignment.status === 'bac_approved' ? 'Mark archived' : 'Approve final review'}
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={isArchiveModalVisible} transparent animationType="fade" onRequestClose={() => setIsArchiveModalVisible(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setIsArchiveModalVisible(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.archiveModalWrap}>
            <Pressable style={[styles.archiveModalCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]} onPress={() => {}}>
              <Text style={[styles.archiveModalTitle, { color: theme.colors.text }]}>Pass to BAC Archive</Text>
              <Text style={[styles.archiveModalHint, { color: theme.colors.textSecondary }]}>Choose destination metadata. Files are copied into BAC_ARCHIVE and original submitted files are kept.</Text>

              <ScrollView style={styles.archiveModalScroll} contentContainerStyle={styles.archiveModalContent}>
                <View style={styles.archiveFieldWrap}>
                  <Text style={[styles.archiveFieldLabel, { color: theme.colors.textSecondary }]}>Year</Text>
                  <TextInput
                    value={archiveYear}
                    onChangeText={setArchiveYear}
                    keyboardType="numeric"
                    placeholder="2026"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                    style={[styles.archiveInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
                  />
                </View>

                <View style={styles.archiveFieldWrap}>
                  <Text style={[styles.archiveFieldLabel, { color: theme.colors.textSecondary }]}>Procurement Type</Text>
                  <View style={styles.archiveTypeRow}>
                    {(['Goods', 'Infrastructure', 'Services', 'Others'] as const).map((option) => {
                      const selected = archiveProcurementType === option;
                      return (
                        <Pressable
                          key={option}
                          onPress={() => setArchiveProcurementType(option)}
                          style={({ pressed }) => [
                            styles.archiveTypeChip,
                            {
                              borderColor: selected ? theme.colors.primary : theme.colors.border,
                              backgroundColor: selected ? theme.colors.primaryLight : theme.colors.surfaceElevated,
                            },
                            pressed && { opacity: 0.84 },
                          ]}
                        >
                          <Text style={[styles.archiveTypeChipText, { color: selected ? theme.colors.primary : theme.colors.textSecondary }]}>{option}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.archiveFieldWrap}>
                  <Text style={[styles.archiveFieldLabel, { color: theme.colors.textSecondary }]}>Project Name</Text>
                  <TextInput
                    value={archiveProjectName}
                    onChangeText={setArchiveProjectName}
                    placeholder="Project name"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                    style={[styles.archiveInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
                  />
                </View>

                <View style={styles.archiveFieldWrap}>
                  <Text style={[styles.archiveFieldLabel, { color: theme.colors.textSecondary }]}>BAC Resolution Number (optional)</Text>
                  <TextInput
                    value={archiveResolutionNumber}
                    onChangeText={setArchiveResolutionNumber}
                    placeholder="Resolution no."
                    placeholderTextColor={theme.colors.inputPlaceholder}
                    style={[styles.archiveInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
                  />
                </View>

                <View style={styles.archiveFieldWrap}>
                  <Text style={[styles.archiveFieldLabel, { color: theme.colors.textSecondary }]}>Supplier/Contractor (optional)</Text>
                  <TextInput
                    value={archiveSupplierContractor}
                    onChangeText={setArchiveSupplierContractor}
                    placeholder="Supplier or contractor"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                    style={[styles.archiveInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
                  />
                </View>

                <View style={styles.archiveFieldWrap}>
                  <Text style={[styles.archiveFieldLabel, { color: theme.colors.textSecondary }]}>Document Date (optional)</Text>
                  <TextInput
                    value={archiveDocumentDate}
                    onChangeText={setArchiveDocumentDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                    style={[styles.archiveInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
                  />
                </View>
              </ScrollView>

              <View style={styles.archiveActions}>
                <Pressable
                  onPress={() => void handleOpenArchivePath()}
                  disabled={isOpeningArchivePath}
                  style={({ pressed }) => [styles.archivePreviewButton, { borderColor: theme.colors.info }, pressed && { opacity: 0.84 }, isOpeningArchivePath ? { opacity: 0.6 } : null]}
                >
                  {isOpeningArchivePath ? (
                    <ActivityIndicator size="small" color={theme.colors.info} />
                  ) : (
                    <Text style={[styles.archivePreviewText, { color: theme.colors.info }]}>Check path</Text>
                  )}
                </Pressable>
                <Pressable onPress={() => setIsArchiveModalVisible(false)} style={({ pressed }) => [styles.archiveCancelButton, { borderColor: theme.colors.border }, pressed && { opacity: 0.84 }]}>
                  <Text style={[styles.archiveCancelText, { color: theme.colors.textSecondary }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => selectedAssignment && void handleArchive(selectedAssignment)}
                  disabled={Boolean(selectedAssignment && actingAssignmentId === selectedAssignment.id)}
                  style={({ pressed }) => [styles.archiveConfirmButton, { backgroundColor: theme.colors.success }, pressed && { opacity: 0.84 }, selectedAssignment && actingAssignmentId === selectedAssignment.id ? { opacity: 0.6 } : null]}
                >
                  {selectedAssignment && actingAssignmentId === selectedAssignment.id ? (
                    <ActivityIndicator size="small" color={theme.colors.textInverse} />
                  ) : (
                    <Text style={[styles.archiveConfirmText, { color: theme.colors.textInverse }]}>Copy to BAC_ARCHIVE</Text>
                  )}
                </Pressable>
              </View>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>
    </>
  );

  if (Platform.OS === 'web') {
    return (
      <WebWorkspaceShell
        title="BAC Final Review"
        subtitle="Finalize BAC-routed checklist submissions"
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search BAC checklist queue"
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
  metricCard: { flex: 1, borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, ...shadow.sm },
  metricLabel: { fontSize: 12, fontWeight: '600' },
  metricValue: { marginTop: spacing.xs, fontSize: 26, fontWeight: '800' },
  queueCard: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, ...shadow.sm },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  sectionHint: { marginTop: 2, fontSize: 12, lineHeight: 17 },
  queueTabsRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  queueTab: {
    minHeight: 32,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  loadingWrap: { paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.sm },
  loadingText: { fontSize: 12 },
  emptyWrap: { paddingVertical: spacing.lg, alignItems: 'center', gap: spacing.sm },
  emptyText: { fontSize: 13, textAlign: 'center' },
  assignmentCard: { marginTop: spacing.md, borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.md },
  assignmentHeader: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', justifyContent: 'space-between' },
  assignmentCopy: { flex: 1, minWidth: 0 },
  assignmentTitle: { fontSize: 15, fontWeight: '700' },
  assignmentMeta: { marginTop: 2, fontSize: 12, lineHeight: 17 },
  statusPill: { minHeight: 28, borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.sm, justifyContent: 'center' },
  statusPillText: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  blockedWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  blockedCard: { width: '100%', maxWidth: 360, borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.lg, alignItems: 'center', gap: spacing.sm },
  blockedTitle: { fontSize: 18, fontWeight: '700' },
  blockedText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  modalOverlay: { flex: 1, backgroundColor: MODAL_BACKDROP_COLOR, padding: spacing.lg, alignItems: 'center', justifyContent: 'center' },
  modalCard: { width: '100%', maxWidth: 780, maxHeight: '88%', borderWidth: 1, borderRadius: borderRadius.xl, padding: spacing.lg, ...MODAL_SURFACE_SHADOW },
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
  revisionInput: { minHeight: 86, borderWidth: 1, borderRadius: borderRadius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 13, textAlignVertical: 'top' },
  modalActions: { marginTop: spacing.md, flexDirection: 'row', gap: spacing.sm },
  revisionButton: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: borderRadius.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.xs },
  revisionButtonText: { fontSize: 13, fontWeight: '700' },
  approveButton: { flex: 1, minHeight: 44, borderRadius: borderRadius.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.xs },
  approveButtonText: { fontSize: 13, fontWeight: '700' },
  archiveModalWrap: {
    width: '100%',
    maxWidth: 640,
  },
  archiveModalCard: {
    width: '100%',
    maxHeight: '88%',
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  archiveModalTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  archiveModalHint: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 17,
  },
  archiveModalScroll: {
    marginTop: spacing.md,
  },
  archiveModalContent: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  archiveFieldWrap: {
    gap: spacing.xs,
  },
  archiveFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  archiveInput: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: 14,
  },
  archiveTypeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  archiveTypeChip: {
    minHeight: 34,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveTypeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  archiveActions: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  archivePreviewButton: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archivePreviewText: {
    fontSize: 13,
    fontWeight: '700',
  },
  archiveCancelButton: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveCancelText: {
    fontSize: 13,
    fontWeight: '700',
  },
  archiveConfirmButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveConfirmText: {
    fontSize: 13,
    fontWeight: '700',
  },
});

export default BacChecklistsScreen;
