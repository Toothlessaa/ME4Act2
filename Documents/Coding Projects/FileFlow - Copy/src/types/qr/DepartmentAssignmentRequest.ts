export type DepartmentAssignmentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface DepartmentAssignmentRequest {
  id: string;
  requesterUserId: string;
  requesterEmail: string;
  requesterName: string;
  requesterDepartment?: string;
  departmentHeadUserId: string;
  departmentHeadEmail: string;
  departmentHeadName: string;
  department?: string;
  sourceInviteId: string;
  sourceInviteTokenHash: string;
  status: DepartmentAssignmentRequestStatus;
  createdAt: string;
  updatedAt: string;
  decidedAt?: string;
  decidedByUserId?: string;
  decidedByEmail?: string;
  decisionNote?: string;
}
