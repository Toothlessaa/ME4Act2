export type UploadCategory = 'normal' | 'bac';

export type ProcurementType = 'Goods' | 'Infrastructure' | 'Services' | 'Others';

export interface BacDocumentMetadata {
  uploadCategory?: UploadCategory;
  storagePath?: string;
  archiveRoot?: string;
  documentYear?: number;
  procurementType?: ProcurementType;
  projectName?: string;
  documentType?: string;
  bacResolutionNumber?: string;
  supplierContractor?: string;
  documentDate?: string;
  uploadedBy?: string;
  uploadedAt?: string;
}
