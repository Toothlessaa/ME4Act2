import type { ChecklistWorkflowType } from './ChecklistWorkflowType';

export interface ChecklistTemplateItem {
  id: string;
  checklistTemplateId: string;
  label: string;
  instructions?: string;
  isRequired: boolean;
  sortOrder: number;
  allowedFileTypes: string[];
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  description?: string;
  workflowType: ChecklistWorkflowType;
  departmentScope?: string;
  isActive: boolean;
  version: number;
  createdByEmail?: string;
  createdAt: string;
  updatedAt: string;
  items: ChecklistTemplateItem[];
}

export type UpsertChecklistTemplateInput = {
  name: string;
  description?: string;
  workflowType: ChecklistWorkflowType;
  departmentScope?: string;
  isActive?: boolean;
  items: Array<{
    id?: string;
    label: string;
    instructions?: string;
    isRequired: boolean;
    sortOrder: number;
    allowedFileTypes?: string[];
  }>;
};
