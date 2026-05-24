import { dataFetch } from '../config/dataApi';
import type {
  ChecklistAssignment,
  ChecklistTemplate,
  UpsertChecklistTemplateInput,
  ChecklistWorkflowType,
  ChecklistAssignmentStatus,
} from '@/types/checklists';

type ChecklistTemplateApiRecord = Omit<ChecklistTemplate, 'items'> & {
  items?: Array<{
    id?: string;
    checklistTemplateId?: string;
    label?: string;
    instructions?: string;
    isRequired?: boolean;
    sortOrder?: number;
    allowedFileTypes?: string | string[];
  }>;
};

type ChecklistAssignmentApiRecord = Omit<ChecklistAssignment, 'items' | 'reviewDecisions'> & {
  items?: Array<{
    id?: string;
    checklistAssignmentId?: string;
    checklistTemplateItemId?: string;
    label?: string;
    instructions?: string;
    isRequired?: boolean;
    sortOrder?: number;
    status?: ChecklistAssignment['items'][number]['status'];
    revisionNote?: string;
    approvedAt?: string;
    approvedByEmail?: string;
    updatedAt?: string;
    files?: Array<{
      id?: string;
      checklistAssignmentItemId?: string;
      fileItemId?: string;
      fileName?: string;
      uploadedByEmail?: string;
      uploadedAt?: string;
    }>;
  }>;
  reviewDecisions?: Array<{
    id?: string;
    checklistAssignmentId?: string;
    checklistAssignmentItemId?: string;
    stage?: string;
    action?: string;
    actorUserId?: string;
    actorEmail?: string;
    note?: string;
    createdAt?: string;
  }>;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(init?.headers ?? {}),
  };

  const response = await dataFetch(path, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `Checklist request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload?.message) {
        message = payload.message;
      }
    } catch {
      // Keep fallback message.
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function parseAllowedFileTypes(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === 'string').map((entry) => entry.trim()).filter(Boolean);
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parseAllowedFileTypes(parsed);
    } catch {
      return value.split(',').map((entry) => entry.trim()).filter(Boolean);
    }
  }

  return [];
}

function toChecklistTemplate(record: ChecklistTemplateApiRecord): ChecklistTemplate {
  return {
    id: String(record.id || ''),
    name: String(record.name || '').trim(),
    description: typeof record.description === 'string' ? record.description : undefined,
    workflowType: record.workflowType === 'bac' ? 'bac' : 'normal',
    departmentScope: typeof record.departmentScope === 'string' ? record.departmentScope : undefined,
    isActive: record.isActive !== false,
    version: Number.isFinite(record.version) ? Number(record.version) : 1,
    createdByEmail: typeof record.createdByEmail === 'string' ? record.createdByEmail : undefined,
    createdAt: String(record.createdAt || new Date().toISOString()),
    updatedAt: String(record.updatedAt || new Date().toISOString()),
    items: Array.isArray(record.items)
      ? record.items.map((item, index) => ({
          id: String(item.id || ''),
          checklistTemplateId: String(item.checklistTemplateId || record.id || ''),
          label: String(item.label || '').trim(),
          instructions: typeof item.instructions === 'string' ? item.instructions : undefined,
          isRequired: item.isRequired !== false,
          sortOrder: Number.isFinite(item.sortOrder) ? Number(item.sortOrder) : index + 1,
          allowedFileTypes: parseAllowedFileTypes(item.allowedFileTypes),
        }))
      : [],
  };
}

function toChecklistAssignment(record: ChecklistAssignmentApiRecord): ChecklistAssignment {
  return {
    id: String(record.id || ''),
    checklistTemplateId: String(record.checklistTemplateId || ''),
    templateName: String(record.templateName || '').trim(),
    templateVersion: Number.isFinite(record.templateVersion) ? Number(record.templateVersion) : 1,
    workflowType: record.workflowType === 'bac' ? 'bac' : 'normal',
    status: (record.status || 'draft') as ChecklistAssignmentStatus,
    employeeUserId: String(record.employeeUserId || ''),
    employeeEmail: String(record.employeeEmail || '').trim().toLowerCase(),
    employeeName: String(record.employeeName || '').trim(),
    department: typeof record.department === 'string' ? record.department : undefined,
    departmentHeadUserId: typeof record.departmentHeadUserId === 'string' ? record.departmentHeadUserId : undefined,
    departmentHeadEmail: typeof record.departmentHeadEmail === 'string' ? record.departmentHeadEmail : undefined,
    departmentHeadName: typeof record.departmentHeadName === 'string' ? record.departmentHeadName : undefined,
    assignedByEmail: String(record.assignedByEmail || '').trim().toLowerCase(),
    assignedAt: String(record.assignedAt || new Date().toISOString()),
    submittedAt: typeof record.submittedAt === 'string' ? record.submittedAt : undefined,
    lastReturnedAt: typeof record.lastReturnedAt === 'string' ? record.lastReturnedAt : undefined,
    deptHeadApprovedAt: typeof record.deptHeadApprovedAt === 'string' ? record.deptHeadApprovedAt : undefined,
    deptHeadApprovedByEmail:
      typeof record.deptHeadApprovedByEmail === 'string' ? record.deptHeadApprovedByEmail : undefined,
    bacApprovedAt: typeof record.bacApprovedAt === 'string' ? record.bacApprovedAt : undefined,
    bacApprovedByEmail: typeof record.bacApprovedByEmail === 'string' ? record.bacApprovedByEmail : undefined,
    archivedAt: typeof record.archivedAt === 'string' ? record.archivedAt : undefined,
    archivedByEmail: typeof record.archivedByEmail === 'string' ? record.archivedByEmail : undefined,
    archivedItemId: typeof record.archivedItemId === 'string' ? record.archivedItemId : undefined,
    updatedAt: String(record.updatedAt || new Date().toISOString()),
    items: Array.isArray(record.items)
      ? record.items.map((item, index) => ({
          id: String(item.id || ''),
          checklistAssignmentId: String(item.checklistAssignmentId || record.id || ''),
          checklistTemplateItemId:
            typeof item.checklistTemplateItemId === 'string' ? item.checklistTemplateItemId : undefined,
          label: String(item.label || '').trim(),
          instructions: typeof item.instructions === 'string' ? item.instructions : undefined,
          isRequired: item.isRequired !== false,
          sortOrder: Number.isFinite(item.sortOrder) ? Number(item.sortOrder) : index + 1,
          status: item.status || 'pending',
          revisionNote: typeof item.revisionNote === 'string' ? item.revisionNote : undefined,
          approvedAt: typeof item.approvedAt === 'string' ? item.approvedAt : undefined,
          approvedByEmail: typeof item.approvedByEmail === 'string' ? item.approvedByEmail : undefined,
          updatedAt: String(item.updatedAt || new Date().toISOString()),
          files: Array.isArray(item.files)
            ? item.files.map((file) => ({
                id: String(file.id || ''),
                checklistAssignmentItemId: String(file.checklistAssignmentItemId || item.id || ''),
                fileItemId: String(file.fileItemId || ''),
                fileName: String(file.fileName || '').trim(),
                uploadedByEmail: String(file.uploadedByEmail || '').trim().toLowerCase(),
                uploadedAt: String(file.uploadedAt || new Date().toISOString()),
              }))
            : [],
        }))
      : [],
    reviewDecisions: Array.isArray(record.reviewDecisions)
      ? record.reviewDecisions.map((decision) => ({
          id: String(decision.id || ''),
          checklistAssignmentId: String(decision.checklistAssignmentId || record.id || ''),
          checklistAssignmentItemId:
            typeof decision.checklistAssignmentItemId === 'string' ? decision.checklistAssignmentItemId : undefined,
          stage: String(decision.stage || ''),
          action: String(decision.action || ''),
          actorUserId: String(decision.actorUserId || ''),
          actorEmail: String(decision.actorEmail || '').trim().toLowerCase(),
          note: typeof decision.note === 'string' ? decision.note : undefined,
          createdAt: String(decision.createdAt || new Date().toISOString()),
        }))
      : [],
  };
}

export async function listChecklistTemplates(): Promise<ChecklistTemplate[]> {
  const payload = await request<ChecklistTemplateApiRecord[]>('/checklistTemplates');
  return Array.isArray(payload) ? payload.map(toChecklistTemplate) : [];
}

export async function createChecklistTemplate(input: UpsertChecklistTemplateInput): Promise<ChecklistTemplate> {
  const payload = await request<ChecklistTemplateApiRecord>('/checklistTemplates', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return toChecklistTemplate(payload);
}

export async function updateChecklistTemplate(id: string, input: Partial<UpsertChecklistTemplateInput>): Promise<ChecklistTemplate> {
  const payload = await request<ChecklistTemplateApiRecord>(`/checklistTemplates/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return toChecklistTemplate(payload);
}

export async function assignChecklistTemplate(templateId: string, employeeUserIds: string[]): Promise<ChecklistAssignment[]> {
  const payload = await request<ChecklistAssignmentApiRecord[]>(`/checklistTemplates/${encodeURIComponent(templateId)}/assignments`, {
    method: 'POST',
    body: JSON.stringify({ employeeUserIds }),
  });
  return Array.isArray(payload) ? payload.map(toChecklistAssignment) : [];
}

export async function listChecklistAssignments(options?: {
  status?: ChecklistAssignmentStatus;
  workflowType?: ChecklistWorkflowType;
  employeeUserId?: string;
  templateId?: string;
  mine?: boolean;
}): Promise<ChecklistAssignment[]> {
  const query = new URLSearchParams();
  if (options?.status) {
    query.set('status', options.status);
  }
  if (options?.workflowType) {
    query.set('workflowType', options.workflowType);
  }
  if (options?.employeeUserId) {
    query.set('employeeUserId', options.employeeUserId);
  }
  if (options?.templateId) {
    query.set('templateId', options.templateId);
  }
  if (options?.mine) {
    query.set('mine', 'true');
  }
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  const payload = await request<ChecklistAssignmentApiRecord[]>(`/checklistAssignments${suffix}`);
  return Array.isArray(payload) ? payload.map(toChecklistAssignment) : [];
}

export async function getChecklistAssignment(id: string): Promise<ChecklistAssignment> {
  const payload = await request<ChecklistAssignmentApiRecord>(`/checklistAssignments/${encodeURIComponent(id)}`);
  return toChecklistAssignment(payload);
}

export async function attachChecklistAssignmentFile(
  assignmentId: string,
  assignmentItemId: string,
  input: { fileItemId: string; fileName?: string }
): Promise<ChecklistAssignment> {
  const payload = await request<ChecklistAssignmentApiRecord>(
    `/checklistAssignments/${encodeURIComponent(assignmentId)}/items/${encodeURIComponent(assignmentItemId)}/files`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  return toChecklistAssignment(payload);
}

export async function submitChecklistAssignment(id: string): Promise<ChecklistAssignment> {
  const payload = await request<ChecklistAssignmentApiRecord>(`/checklistAssignments/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
  });
  return toChecklistAssignment(payload);
}

export async function requestChecklistAssignmentRevision(
  id: string,
  checklistAssignmentItemIds: string[],
  note?: string
): Promise<ChecklistAssignment> {
  const payload = await request<ChecklistAssignmentApiRecord>(`/checklistAssignments/${encodeURIComponent(id)}/request-revision`, {
    method: 'POST',
    body: JSON.stringify({ checklistAssignmentItemIds, note }),
  });
  return toChecklistAssignment(payload);
}

export async function approveChecklistAssignmentAsDeptHead(id: string): Promise<ChecklistAssignment> {
  const payload = await request<ChecklistAssignmentApiRecord>(`/checklistAssignments/${encodeURIComponent(id)}/dept-head-approve`, {
    method: 'POST',
  });
  return toChecklistAssignment(payload);
}

export async function approveChecklistAssignmentAsBacSec(id: string): Promise<ChecklistAssignment> {
  const payload = await request<ChecklistAssignmentApiRecord>(`/checklistAssignments/${encodeURIComponent(id)}/bac-approve`, {
    method: 'POST',
  });
  return toChecklistAssignment(payload);
}

export async function archiveChecklistAssignment(
  id: string,
  input?: {
    archivedItemId?: string;
    archiveRoot?: string;
    documentYear?: number;
    procurementType?: 'Goods' | 'Infrastructure' | 'Services' | 'Others';
    projectName?: string;
    bacResolutionNumber?: string;
    supplierContractor?: string;
    documentDate?: string;
    note?: string;
  }
): Promise<ChecklistAssignment> {
  const payload = await request<ChecklistAssignmentApiRecord>(`/checklistAssignments/${encodeURIComponent(id)}/archive`, {
    method: 'POST',
    body: JSON.stringify(input || {}),
  });
  return toChecklistAssignment(payload);
}
