import type { ChecklistAssignmentItemStatus } from './ChecklistAssignmentItemStatus';
import type { ChecklistAssignmentStatus } from './ChecklistAssignmentStatus';
import type { ChecklistWorkflowType } from './ChecklistWorkflowType';

export interface ChecklistAssignmentFile {
  id: string;
  checklistAssignmentItemId: string;
  fileItemId: string;
  fileName: string;
  uploadedByEmail: string;
  uploadedAt: string;
}

export interface ChecklistAssignmentItem {
  id: string;
  checklistAssignmentId: string;
  checklistTemplateItemId?: string;
  label: string;
  instructions?: string;
  isRequired: boolean;
  sortOrder: number;
  status: ChecklistAssignmentItemStatus;
  revisionNote?: string;
  approvedAt?: string;
  approvedByEmail?: string;
  updatedAt: string;
  files: ChecklistAssignmentFile[];
}

export interface ChecklistReviewDecision {
  id: string;
  checklistAssignmentId: string;
  checklistAssignmentItemId?: string;
  stage: string;
  action: string;
  actorUserId: string;
  actorEmail: string;
  note?: string;
  createdAt: string;
}

export interface ChecklistAssignment {
  id: string;
  checklistTemplateId: string;
  templateName: string;
  templateVersion: number;
  workflowType: ChecklistWorkflowType;
  status: ChecklistAssignmentStatus;
  employeeUserId: string;
  employeeEmail: string;
  employeeName: string;
  department?: string;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  assignedByEmail: string;
  assignedAt: string;
  submittedAt?: string;
  lastReturnedAt?: string;
  deptHeadApprovedAt?: string;
  deptHeadApprovedByEmail?: string;
  bacApprovedAt?: string;
  bacApprovedByEmail?: string;
  archivedAt?: string;
  archivedByEmail?: string;
  archivedItemId?: string;
  updatedAt: string;
  items: ChecklistAssignmentItem[];
  reviewDecisions: ChecklistReviewDecision[];
}
