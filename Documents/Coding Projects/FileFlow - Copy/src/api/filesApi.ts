import type { ActivityLog } from '@/types/activity';
import type { ApiError, DbUserRecord, ItemPatch } from '@/types/api';
import type { UserRole } from '@/types/auth';
import type { FileItem, FileMeta, FolderItem, Item } from '@/types/file';
import type { ProcurementType } from '@/types/file';
import { MIME_TYPES, isFileItem } from '@/types/file';
import type {
  CreateInAppNotificationInput,
  InAppNotification,
  InAppNotificationType,
  NotificationSettings,
} from '@/types/notification';
import type {
  CreateSecureShareLinkInput,
  CreateSecureShareLinkResult,
  InviteableUser,
  SecureShareLink,
  ShareEntry,
  ShareLinkTargetType,
} from '@/types/sharing';
import type {
  StorageCleanupCandidate,
  StorageCleanupDuplicateGroup,
  StorageCleanupInsights,
  StorageCleanupLocationType,
  StorageTypeId,
  UserStorageUsage,
} from '@/types/storage';
import type {
  CreateQrInviteInput,
  CreateQrInviteResult,
  DepartmentAssignmentRequest,
  DepartmentAssignmentRequestStatus,
  OrgRole,
  QrInvite,
  RedeemQrInviteResult,
} from '@/types/qr';
import { API_BASE_URL, getCurrentUser } from '../config/mockServer';
import { dataFetch } from '../config/dataApi';
import { getStoredAccessToken } from '../services/AuthSession';
import {
  canDeleteArchive,
  canCreateArchiveFolder,
  canCreateOrPromoteAdmin,
  canManageArchive,
  canRenameArchive,
  canShareArchive,
  canUploadArchive,
  isAdminRole,
  normalizeOrgRole,
  normalizeSystemRole,
} from '@/services/rbac';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';

const BAC_ARCHIVE_ROOT_NAME = 'BAC_ARCHIVE';

export type {
  CreateInAppNotificationInput,
  CreateQrInviteInput,
  CreateQrInviteResult,
  DepartmentAssignmentRequest,
  DepartmentAssignmentRequestStatus,
  CreateSecureShareLinkInput,
  CreateSecureShareLinkResult,
  InviteableUser,
  OrgRole,
  QrInvite,
  RedeemQrInviteResult,
  StorageCleanupCandidate,
  StorageCleanupDuplicateGroup,
  StorageCleanupInsights,
  StorageCleanupLocationType,
  StorageTypeId,
  UserStorageUsage,
};

export type BacUploadSuggestions = {
  projectNames: string[];
  supplierContractors: string[];
};

// Upload size limit: 250MB
const MAX_FILE_SIZE = 250 * 1024 * 1024;
export const DEFAULT_STORAGE_LIMIT_BYTES = 15 * 1024 * 1024 * 1024;

const STORAGE_TYPE_LABELS: Record<StorageTypeId, string> = {
  image: 'Images',
  video: 'Videos',
  audio: 'Audio',
  pdf: 'PDF',
  document: 'Documents',
  spreadsheet: 'Spreadsheets',
  presentation: 'Presentations',
  archive: 'Archives',
  code: 'Code',
  other: 'Other',
};

const STORAGE_TYPE_BY_EXTENSION: Record<string, StorageTypeId> = {
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  heic: 'image',
  tiff: 'image',
  tif: 'image',

  mp4: 'video',
  mov: 'video',
  avi: 'video',
  mkv: 'video',
  webm: 'video',
  m4v: 'video',

  mp3: 'audio',
  wav: 'audio',
  aac: 'audio',
  flac: 'audio',
  ogg: 'audio',
  m4a: 'audio',

  pdf: 'pdf',

  doc: 'document',
  docx: 'document',
  txt: 'document',
  md: 'document',
  rtf: 'document',
  odt: 'document',

  xls: 'spreadsheet',
  xlsx: 'spreadsheet',
  csv: 'spreadsheet',
  ods: 'spreadsheet',

  ppt: 'presentation',
  pptx: 'presentation',
  odp: 'presentation',

  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  bz2: 'archive',

  js: 'code',
  jsx: 'code',
  ts: 'code',
  tsx: 'code',
  json: 'code',
  html: 'code',
  css: 'code',
  xml: 'code',
  yml: 'code',
  yaml: 'code',
};

const SHARE_LINK_BASE_URL = 'https://fileflow.app/share';
const QR_INVITE_BASE_URL = 'https://fileflow.app/qr/invite';
const CLEANUP_STALE_DAYS = 90;
const CLEANUP_LARGEST_LIMIT = 12;
const DEFAULT_QR_INVITE_EXPIRY_MINUTES = 60;
const MAX_QR_INVITE_EXPIRY_MINUTES = 60 * 24 * 7;
const MOCK_REST_STORAGE_KEY_PREFIX = '@fileflow_mock_rest_v1';
const MOCK_UPLOAD_PREVIEW_STORAGE_KEY = '@fileflow_mock_upload_preview_v1';
const MOCK_UPLOAD_PREVIEW_HISTORY_LIMIT = 8;
const MOCK_UPLOAD_PREVIEW_MAX_INLINE_BYTES = 5 * 1024 * 1024;
const MOCK_REST_PREVIEW_DATA_URI_TRIM_THRESHOLD = 180_000;
const NOTIFICATION_SETTINGS_STORAGE_KEY = '@fileflow_notification_settings';
const STORAGE_QUOTA_EXCEEDED_CODE = 'STORAGE_QUOTA_EXCEEDED';
const STORAGE_QUOTA_EXCEEDED_MESSAGE =
  'Browser storage is full. Clear site/app storage or move large previews to backend file storage.';
const DEPARTMENT_ASSIGNMENT_REQUESTS_UNAVAILABLE_MESSAGE =
  'Department requests are unavailable. Verify the backend API and database schema, then try again.';

const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  fileUpdates: true,
  commentNotifications: true,
  weeklyDigest: false,
};

type UploadPreviewPayload = {
  mimeType: string;
  dataBase64: string;
  byteLength: number;
};

type UploadPreviewPersistenceMode = 'backend' | 'asyncStorage';

type MockUploadPreviewRecord = {
  id: string;
  fileName: string;
  mimeType: string;
  dataBase64: string;
  byteLength: number;
  createdAt: string;
};

type MockRestRecord = Record<string, unknown> & {
  id?: string | number;
};

type ApiItemRecord = Record<string, unknown> & {
  id?: unknown;
  parentId?: unknown;
  name?: unknown;
  description?: unknown;
  type?: unknown;
  owner?: unknown;
  department?: unknown;
  createdAt?: unknown;
  modifiedAt?: unknown;
  sharedWith?: unknown;
  sharedWithJson?: unknown;
  starred?: unknown;
  deletedAt?: unknown;
  mimeType?: unknown;
  size?: unknown;
  extension?: unknown;
  previewUri?: unknown;
  uploadCategory?: unknown;
  storagePath?: unknown;
  archiveRoot?: unknown;
  documentYear?: unknown;
  procurementType?: unknown;
  projectName?: unknown;
  documentType?: unknown;
  bacResolutionNumber?: unknown;
  supplierContractor?: unknown;
  documentDate?: unknown;
  uploadedBy?: unknown;
  uploadedAt?: unknown;
};

type InviteableUserScope = 'all' | 'dept_head_assigned';

function coerceBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeShareEntries(value: unknown): ShareEntry[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (!entry || typeof entry !== 'object') {
          return null;
        }

        const record = entry as Record<string, unknown>;
        const email = typeof record.email === 'string' ? record.email.trim().toLowerCase() : '';
        const permission = typeof record.permission === 'string' ? record.permission : 'view';
        if (!email) {
          return null;
        }

        return { email, permission } as ShareEntry;
      })
      .filter(Boolean) as ShareEntry[];
  }

  if (typeof value === 'string' && value.trim()) {
    try {
      return normalizeShareEntries(JSON.parse(value));
    } catch {
      return [];
    }
  }

  return [];
}

function normalizeApiItem(record: ApiItemRecord): Item {
  const type = record.type === 'folder' ? 'folder' : 'file';
  const base = {
    id: String(record.id || ''),
    parentId: typeof record.parentId === 'string' ? record.parentId : null,
    name: String(record.name || ''),
    description: typeof record.description === 'string' ? record.description : undefined,
    type,
    owner: String(record.owner || ''),
    department: typeof record.department === 'string' ? record.department : undefined,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    modifiedAt: typeof record.modifiedAt === 'string' ? record.modifiedAt : new Date().toISOString(),
    sharedWith: normalizeShareEntries(record.sharedWith ?? record.sharedWithJson),
    starred: typeof record.starred === 'boolean' ? record.starred : false,
    deletedAt: typeof record.deletedAt === 'string' ? record.deletedAt : undefined,
    uploadCategory: record.uploadCategory === 'bac' ? 'bac' : 'normal',
    storagePath: typeof record.storagePath === 'string' ? record.storagePath : undefined,
    archiveRoot: typeof record.archiveRoot === 'string' ? record.archiveRoot : undefined,
    documentYear: typeof record.documentYear === 'number' ? record.documentYear : undefined,
    procurementType: typeof record.procurementType === 'string' ? (record.procurementType as ProcurementType) : undefined,
    projectName: typeof record.projectName === 'string' ? record.projectName : undefined,
    documentType: typeof record.documentType === 'string' ? record.documentType : undefined,
    bacResolutionNumber: typeof record.bacResolutionNumber === 'string' ? record.bacResolutionNumber : undefined,
    supplierContractor: typeof record.supplierContractor === 'string' ? record.supplierContractor : undefined,
    documentDate: typeof record.documentDate === 'string' ? record.documentDate : undefined,
    uploadedBy: typeof record.uploadedBy === 'string' ? record.uploadedBy : undefined,
    uploadedAt: typeof record.uploadedAt === 'string' ? record.uploadedAt : new Date().toISOString(),
  };

  if (type === 'folder') {
    return base as FolderItem;
  }

  return {
    ...base,
    mimeType: typeof record.mimeType === 'string' ? record.mimeType : 'application/octet-stream',
    size: typeof record.size === 'number' ? record.size : 0,
    extension: typeof record.extension === 'string' ? record.extension : '',
    previewUri: typeof record.previewUri === 'string' ? record.previewUri : undefined,
  } as FileItem;
}

function normalizeApiResponse<T>(path: string, payload: unknown): T {
  if (path.startsWith('/items')) {
    if (Array.isArray(payload)) {
      return payload.map((entry) => normalizeApiItem((entry || {}) as ApiItemRecord)) as T;
    }

    if (payload && typeof payload === 'object') {
      return normalizeApiItem(payload as ApiItemRecord) as T;
    }
  }

  return payload as T;
}

function normalizeNotificationSettings(value: unknown): NotificationSettings {
  if (!value || typeof value !== 'object') {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }

  const record = value as Record<string, unknown>;

  return {
    enabled: coerceBoolean(record.enabled, DEFAULT_NOTIFICATION_SETTINGS.enabled),
    fileUpdates: coerceBoolean(record.fileUpdates, DEFAULT_NOTIFICATION_SETTINGS.fileUpdates),
    commentNotifications: coerceBoolean(
      record.commentNotifications,
      DEFAULT_NOTIFICATION_SETTINGS.commentNotifications
    ),
    weeklyDigest: coerceBoolean(record.weeklyDigest, DEFAULT_NOTIFICATION_SETTINGS.weeklyDigest),
  };
}

async function getNotificationSettingsSnapshot(): Promise<NotificationSettings> {
  try {
    const rawSettings = await AsyncStorage.getItem(NOTIFICATION_SETTINGS_STORAGE_KEY);
    if (!rawSettings) {
      return DEFAULT_NOTIFICATION_SETTINGS;
    }

    const parsed = JSON.parse(rawSettings) as unknown;
    return normalizeNotificationSettings(parsed);
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }
}

function shouldIncludeInAppNotification(
  notification: InAppNotification,
  settings: NotificationSettings
): boolean {
  if (!settings.enabled) {
    return false;
  }

  if (notification.type === 'item_shared') {
    return settings.fileUpdates;
  }

  if (notification.type === 'general') {
    const metadataEvent = String(notification.metadata?.event || '').trim().toLowerCase();
    if (metadataEvent === 'account_suspended' || metadataEvent === 'account_reactivated') {
      return true;
    }

    return settings.fileUpdates;
  }

  if (
    notification.type === 'share_link_created' ||
    notification.type === 'share_link_revoked' ||
    notification.type === 'share_link_accessed' ||
    notification.type === 'qr_invite_created' ||
    notification.type === 'qr_invite_applied' ||
    notification.type === 'qr_invite_redeemed' ||
    notification.type === 'storage_cleanup'
  ) {
    return settings.fileUpdates;
  }

  return true;
}

function hashValue(value: string): string {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return Math.abs(hash >>> 0).toString(36);
}

function generateShareToken(): string {
  return `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function getShareLinkUrl(token: string): string {
  return `${SHARE_LINK_BASE_URL}/${token}`;
}

function getQrInviteUrlInternal(token: string, signatureHash: string): string {
  return `${QR_INVITE_BASE_URL}?token=${encodeURIComponent(token)}&sig=${encodeURIComponent(signatureHash)}`;
}

function normalizeEmailValue(value: string): string {
  return value.trim().toLowerCase();
}

function isOwnedByEmail(owner: string | undefined, email: string): boolean {
  return normalizeEmailValue(owner || '') === normalizeEmailValue(email || '');
}

function normalizeOrgRoleValue(value: unknown): OrgRole | undefined {
  return normalizeOrgRole(value);
}

function mapOrgRoleToUserRole(role: OrgRole): 'admin' | 'user' {
  return role === 'admin' ? 'admin' : 'user';
}

function resolveSystemUserRole(
  record: Pick<DbUserRecord, 'role' | 'orgRole'>
): 'super_admin' | 'admin' | 'user' {
  return normalizeSystemRole({ role: record.role, orgRole: record.orgRole });
}

function clampQrInviteExpiryMinutes(value?: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_QR_INVITE_EXPIRY_MINUTES;
  }

  return Math.min(
    Math.max(Math.round(value as number), 1),
    MAX_QR_INVITE_EXPIRY_MINUTES
  );
}

function buildQrInviteSignature(input: {
  token: string;
  createdBy: string;
  inviteType: QrInvite['inviteType'];
  expiresAt: string;
  role?: OrgRole;
  departmentHeadUserId?: string;
  departmentHeadEmail?: string;
  departmentHeadName?: string;
  department?: string;
  note?: string;
}): string {
  return hashValue(
    [
      input.token,
      input.createdBy,
      input.inviteType,
      input.expiresAt,
      input.role || '',
      input.departmentHeadUserId || '',
      input.departmentHeadEmail || '',
      input.departmentHeadName || '',
      input.department || '',
      input.note || '',
    ].join('|')
  );
}

function parseQrInvitePayload(rawValue: string): { token: string; signatureHash?: string } {
  const trimmed = rawValue.trim();

  if (!trimmed) {
    throw { code: 'QR_INVITE_INVALID', message: 'QR code is empty.' } as ApiError;
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const payload = JSON.parse(trimmed) as { token?: string; sig?: string; signatureHash?: string };
      if (payload.token?.trim()) {
        return {
          token: payload.token.trim(),
          signatureHash: payload.sig?.trim() || payload.signatureHash?.trim() || undefined,
        };
      }
    } catch {
      // Fallback to URL/plain parsing below.
    }
  }

  try {
    const parsed = new URL(trimmed);
    const token = parsed.searchParams.get('token')?.trim();
    const signatureHash =
      parsed.searchParams.get('sig')?.trim() ||
      parsed.searchParams.get('signature')?.trim() ||
      undefined;

    if (token) {
      return { token, signatureHash };
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      return {
        token: segments[segments.length - 1],
        signatureHash,
      };
    }
  } catch {
    // Fallback to plain token mode.
  }

  return { token: trimmed };
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeItemNameForComparison(name: string): string {
  return name.trim().toLowerCase();
}

function splitNameForDuplicateSuffix(name: string, itemType: Item['type']): {
  baseName: string;
  extension: string;
} {
  const trimmed = name.trim();

  if (itemType !== 'file') {
    return {
      baseName: trimmed,
      extension: '',
    };
  }

  const dotIndex = trimmed.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) {
    return {
      baseName: trimmed,
      extension: '',
    };
  }

  return {
    baseName: trimmed.slice(0, dotIndex),
    extension: trimmed.slice(dotIndex),
  };
}

function resolveNameConflictWithCounter(
  desiredName: string,
  existingNames: string[],
  itemType: Item['type']
): string {
  const normalizedDesiredName = normalizeItemNameForComparison(desiredName);
  const takenNames = new Set(
    existingNames.map((name) => normalizeItemNameForComparison(name)).filter(Boolean)
  );

  if (!normalizedDesiredName || !takenNames.has(normalizedDesiredName)) {
    return desiredName;
  }

  const { baseName, extension } = splitNameForDuplicateSuffix(desiredName, itemType);
  const suffixMatch = baseName.match(/^(.*)\s\((\d+)\)$/);
  const rawRootName = suffixMatch ? suffixMatch[1] : baseName;
  const rootName = rawRootName.trim() || baseName.trim() || (itemType === 'file' ? 'File' : 'Untitled');
  let suffix = suffixMatch ? Number.parseInt(suffixMatch[2], 10) + 1 : 1;

  while (true) {
    const candidate = `${rootName} (${suffix})${extension}`;
    const normalizedCandidate = normalizeItemNameForComparison(candidate);

    if (!takenNames.has(normalizedCandidate)) {
      return candidate;
    }

    suffix += 1;
  }
}

async function resolveUniquePersonalItemName(
  parentId: string | null,
  desiredName: string,
  itemType: Item['type'],
  options?: { excludeItemId?: string }
): Promise<string> {
  const items = await getAllItems();
  const currentOwner = normalizeEmailValue(getCurrentUser());
  const siblingNames = items
    .filter(
      (item) =>
        !item.deletedAt &&
        item.parentId === parentId &&
        normalizeEmailValue(item.owner || '') === currentOwner &&
        (!options?.excludeItemId || item.id !== options.excludeItemId)
    )
    .map((item) => item.name);

  return resolveNameConflictWithCounter(desiredName, siblingNames, itemType);
}

function toApiError(error: unknown): ApiError {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return {
      code: 'REQUEST_FAILED',
      message: String((error as { message: unknown }).message),
    };
  }

  return {
    code: 'REQUEST_FAILED',
    message: 'Request failed. Verify your data backend configuration.',
  };
}

function sanitizeArchiveSegment(value: string, fallback: string): string {
  const normalized = String(value || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized || fallback;
}

function normalizeDocumentDateValue(value: string | undefined): string | undefined {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return undefined;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw {
      code: 'BAC_DOCUMENT_INVALID_DATE',
      message: 'Enter a valid document date.',
    } as ApiError;
  }

  return parsed.toISOString().slice(0, 10);
}

function normalizeProcurementTypeValue(value: string): ProcurementType {
  switch (value.trim()) {
    case 'Goods':
    case 'Infrastructure':
    case 'Services':
    case 'Others':
      return value.trim() as ProcurementType;
    default:
      throw {
        code: 'BAC_DOCUMENT_INVALID_PROCUREMENT_TYPE',
        message: 'Choose a valid procurement type.',
      } as ApiError;
  }
}

async function findExistingFolderByName(
  parentId: string | null,
  folderName: string,
  expectedDepartment?: string,
  expectedOwnerEmail?: string
): Promise<FolderItem | null> {
  const items = await getAllItems();
  const targetName = normalizeItemNameForComparison(folderName);
  const targetDepartment = normalizeDepartmentValue(expectedDepartment);
  const targetOwnerEmail = normalizeEmailValue(expectedOwnerEmail || '');
  const isArchiveRootLookup = parentId === null && targetName === normalizeItemNameForComparison(BAC_ARCHIVE_ROOT_NAME);

  const match = items.find(
    (item) =>
      item.type === 'folder' &&
      !item.deletedAt &&
      item.parentId === parentId &&
      normalizeItemNameForComparison(item.name) === targetName &&
      (targetOwnerEmail ? normalizeEmailValue(item.owner || '') === targetOwnerEmail : true) &&
      (isArchiveRootLookup
        ? true
        : targetDepartment
        ? normalizeDepartmentValue(item.department) === targetDepartment
        : true)
  );

  return match && match.type === 'folder' ? match : null;
}

async function ensurePersonalFolder(
  parentId: string | null,
  name: string,
  expectedDepartment?: string,
  expectedOwnerEmail?: string,
  options?: { description?: string }
): Promise<FolderItem> {
  const existing = await findExistingFolderByName(
    parentId,
    name,
    expectedDepartment,
    expectedOwnerEmail
  );
  if (existing) {
    return existing;
  }

  return createFolder(parentId, name, {
    ...options,
    ownerEmail: expectedOwnerEmail,
  });
}

async function resolveBacArchiveOwnerEmail(archiveRootName: string): Promise<string | undefined> {
  const currentRecord = await getCurrentUserRecordOrThrow();
  const currentEmail = normalizeEmailValue(currentRecord.email || '');

  const assignedHeadEmail = normalizeEmailValue(currentRecord.departmentHeadEmail || '');
  const assignedHeadId = String(currentRecord.departmentHeadUserId || '').trim();

  let preferredHeadEmail = assignedHeadEmail;
  if (!preferredHeadEmail && assignedHeadId) {
    const users = await request<DbUserRecord[]>('/users').catch(() => [] as DbUserRecord[]);
    const assignedHead = users.find((candidate) => String(candidate.id ?? '').trim() === assignedHeadId);
    preferredHeadEmail = normalizeEmailValue(assignedHead?.email || '');
  }

  if (!preferredHeadEmail || preferredHeadEmail === currentEmail) {
    return currentEmail || undefined;
  }

  const sharedArchiveRoot = await findExistingFolderByName(
    null,
    archiveRootName,
    undefined,
    preferredHeadEmail
  );

  if (sharedArchiveRoot) {
    return preferredHeadEmail;
  }

  return currentEmail || undefined;
}

async function ensurePersonalFolderPath(pathSegments: string[]): Promise<{ rootFolder: FolderItem; projectFolder: FolderItem }> {
  const currentRecord = await getCurrentUserRecordOrThrow();
  const expectedDepartment = normalizeDepartmentValue(currentRecord.department);
  const archiveRootName = sanitizeArchiveSegment(pathSegments[0], BAC_ARCHIVE_ROOT_NAME);
  const expectedOwnerEmail = await resolveBacArchiveOwnerEmail(archiveRootName);
  const sanitizedSegments = pathSegments.map((segment, index) =>
    sanitizeArchiveSegment(segment, index === 0 ? BAC_ARCHIVE_ROOT_NAME : 'Untitled')
  );

  const rootFolder = await ensurePersonalFolder(
    null,
    sanitizedSegments[0],
    expectedDepartment || undefined,
    expectedOwnerEmail || undefined
  );
  let currentFolder = rootFolder;

  for (const segment of sanitizedSegments.slice(1)) {
    currentFolder = await ensurePersonalFolder(
      currentFolder.id,
      segment,
      expectedDepartment || undefined,
      expectedOwnerEmail || undefined
    );
  }

  return {
    rootFolder,
    projectFolder: currentFolder,
  };
}

export async function uploadBacDocument(fileMeta: FileMeta): Promise<FileItem> {
  await assertCanUploadFiles();

  if (fileMeta.size > MAX_FILE_SIZE) {
    throw {
      code: 'FILE_TOO_LARGE',
      message: 'File exceeds 250MB limit.',
    } as ApiError;
  }

  const rawProcurementType = String(fileMeta.procurementType || '').trim();
  const rawProjectName = String(fileMeta.projectName || '').trim();
  const rawDocumentType = String(fileMeta.documentType || '').trim();
  const rawResolutionNumber = String(fileMeta.bacResolutionNumber || '').trim();
  const rawSupplierContractor = String(fileMeta.supplierContractor || '').trim();
  const requestedName = fileMeta.name.trim() || `File-${Date.now()}`;
  const normalizedName = sanitizeArchiveSegment(requestedName, `File-${Date.now()}`);

  const resolvedYear = Number.isFinite(fileMeta.documentYear)
    ? Math.trunc(fileMeta.documentYear as number)
    : new Date().getFullYear();

  if (!rawProcurementType || !rawProjectName || !rawResolutionNumber || !rawSupplierContractor) {
    throw {
      code: 'BAC_DOCUMENT_REQUIRED_FIELDS',
      message: 'Complete all mandatory BAC document fields before uploading.',
    } as ApiError;
  }

  if (!Number.isFinite(resolvedYear) || resolvedYear < 2000 || resolvedYear > 9999) {
    throw {
      code: 'BAC_DOCUMENT_INVALID_YEAR',
      message: 'Enter a valid document year.',
    } as ApiError;
  }

  const documentDate = normalizeDocumentDateValue(fileMeta.documentDate);
  if (!documentDate) {
    throw {
      code: 'BAC_DOCUMENT_INVALID_DATE',
      message: 'Enter a valid document date.',
    } as ApiError;
  }

  const archiveRoot = sanitizeArchiveSegment(fileMeta.archiveRoot || BAC_ARCHIVE_ROOT_NAME, BAC_ARCHIVE_ROOT_NAME);
  const procurementType = normalizeProcurementTypeValue(rawProcurementType);
  const projectName = sanitizeArchiveSegment(rawProjectName, 'Untitled Project');

  // Automatic Document Type Analysis
  let documentType = rawDocumentType;
  if (!documentType || documentType === 'Document') {
    const fileNameLower = normalizedName.toLowerCase();
    if (fileNameLower.includes('itb')) documentType = 'Invitation to Bid';
    else if (fileNameLower.includes('noa')) documentType = 'Notice of Award';
    else if (fileNameLower.includes('ntp')) documentType = 'Notice to Proceed';
    else if (fileNameLower.includes('resolution')) documentType = 'BAC Resolution';
    else if (fileNameLower.includes('contract')) documentType = 'Contract';
    else if (fileNameLower.includes('pbd')) documentType = 'Philippine Bidding Documents';
    else if (fileNameLower.includes('abstract')) documentType = 'Abstract of Bids';
    else if (fileNameLower.includes('po')) documentType = 'Purchase Order';
    else if (fileNameLower.includes('pr')) documentType = 'Purchase Request';
    else documentType = sanitizeArchiveSegment(rawDocumentType, 'Document');
  } else {
    documentType = sanitizeArchiveSegment(rawDocumentType, 'Document');
  }

  const { rootFolder, projectFolder } = await ensurePersonalFolderPath([
    archiveRoot,
    String(resolvedYear),
    procurementType,
    projectName,
  ]);

  return uploadFile(projectFolder.id, {
    ...fileMeta,
    name: normalizedName,
    uploadCategory: 'bac',
    archiveRoot: rootFolder.name,
    documentYear: resolvedYear,
    procurementType,
    projectName,
    documentType,
    bacResolutionNumber: rawResolutionNumber,
    supplierContractor: rawSupplierContractor,
    documentDate,
    storagePath: [rootFolder.name, String(resolvedYear), procurementType, projectName, normalizedName].join('/'),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const candidate = error as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
  };

  if (candidate.name === 'QuotaExceededError') {
    return true;
  }

  if (candidate.code === 22 || candidate.code === 1014) {
    return true;
  }

  if (typeof candidate.message === 'string' && candidate.message.toLowerCase().includes('exceeded the quota')) {
    return true;
  }

  return false;
}

function compactMockRecordForStorage(collection: string, record: MockRestRecord): MockRestRecord {
  if (collection !== 'items') {
    return record;
  }

  const previewUri = record.previewUri;
  if (typeof previewUri !== 'string') {
    return record;
  }

  if (
    previewUri.startsWith('data:') &&
    previewUri.length > MOCK_REST_PREVIEW_DATA_URI_TRIM_THRESHOLD
  ) {
    const { previewUri: _discardPreviewUri, ...rest } = record;
    return rest;
  }

  return record;
}

function aggressivelyCompactMockRecordForStorage(record: MockRestRecord): MockRestRecord {
  if (typeof record.previewUri !== 'string') {
    return record;
  }

  const { previewUri: _discardPreviewUri, ...rest } = record;
  return rest;
}

function buildMockRestStorageKey(collection: string): string {
  return `${MOCK_REST_STORAGE_KEY_PREFIX}:${collection}`;
}

function parseMockRestPath(path: string): {
  collection: string;
  itemId?: string;
  query: URLSearchParams;
} | null {
  try {
    const parsed = new URL(path, 'http://fileflow.local');
    const segments = parsed.pathname
      .split('/')
      .map((segment) => segment.trim())
      .filter(Boolean);

    if (segments.length === 0 || segments.length > 2) {
      return null;
    }

    const collection = decodeURIComponent(segments[0]);
    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(collection)) {
      return null;
    }

    const itemId = segments[1] ? decodeURIComponent(segments[1]) : undefined;
    return {
      collection,
      itemId,
      query: parsed.searchParams,
    };
  } catch {
    return null;
  }
}

function parseRequestBody(init?: RequestInit): Record<string, unknown> {
  const body = init?.body;
  if (typeof body !== 'string' || !body.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(body) as unknown;
    if (isRecord(parsed)) {
      return parsed;
    }
  } catch {
    // Ignore malformed JSON body in mock mode.
  }

  return {};
}

async function readMockRestCollection(collection: string): Promise<MockRestRecord[]> {
  try {
    const rawValue = await AsyncStorage.getItem(buildMockRestStorageKey(collection));
    if (!rawValue) {
      return [];
    }

    const parsed = JSON.parse(rawValue) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((entry): entry is MockRestRecord => isRecord(entry));
  } catch {
    return [];
  }
}

async function writeMockRestCollection(collection: string, records: MockRestRecord[]): Promise<void> {
  const storageKey = buildMockRestStorageKey(collection);
  const compactedRecords = records.map((record) => compactMockRecordForStorage(collection, record));

  try {
    await AsyncStorage.setItem(storageKey, JSON.stringify(compactedRecords));
  } catch (error) {
    if (!isQuotaExceededError(error)) {
      throw error;
    }

    const aggressivelyCompactedRecords = compactedRecords.map((record) =>
      aggressivelyCompactMockRecordForStorage(record)
    );

    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(aggressivelyCompactedRecords));
    } catch (compactError) {
      if (isQuotaExceededError(compactError)) {
        throw {
          code: STORAGE_QUOTA_EXCEEDED_CODE,
          message: STORAGE_QUOTA_EXCEEDED_MESSAGE,
        } as ApiError;
      }

      throw compactError;
    }
  }
}

function applyMockQueryFilters(records: MockRestRecord[], query: URLSearchParams): MockRestRecord[] {
  const filters = Array.from(query.entries());
  if (filters.length === 0) {
    return records;
  }

  return records.filter((record) => {
    return filters.every(([key, value]) => {
      const candidate = record[key];

      if (candidate === undefined || candidate === null) {
        return false;
      }

      if (Array.isArray(candidate)) {
        return candidate.some((entry) => String(entry) === value);
      }

      return String(candidate) === value;
    });
  });
}

function createMockNotFoundError(): ApiError {
  return {
    code: 'HTTP_404',
    message: 'Request failed (404)',
  };
}

async function tryRequestFromAsyncStorageMock<T>(
  path: string,
  init?: RequestInit
): Promise<{ handled: boolean; data?: T }> {
  const parsedPath = parseMockRestPath(path);
  if (!parsedPath) {
    return { handled: false };
  }

  const method = (init?.method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
    return { handled: false };
  }

  const records = await readMockRestCollection(parsedPath.collection);

  if (method === 'GET') {
    if (parsedPath.itemId) {
      const item = records.find((record) => String(record.id ?? '') === parsedPath.itemId);
      if (!item) {
        throw createMockNotFoundError();
      }

      return {
        handled: true,
        data: item as T,
      };
    }

    return {
      handled: true,
      data: applyMockQueryFilters(records, parsedPath.query) as T,
    };
  }

  if (method === 'POST') {
    const payload = parseRequestBody(init);
    const createdRecord: MockRestRecord = {
      ...payload,
    };

    if (!createdRecord.id || `${createdRecord.id}`.trim() === '') {
      createdRecord.id = generateId();
    }

    const createdId = String(createdRecord.id);
    const existingIndex = records.findIndex((record) => String(record.id ?? '') === createdId);

    if (existingIndex >= 0) {
      records[existingIndex] = createdRecord;
    } else {
      records.push(createdRecord);
    }

    await writeMockRestCollection(parsedPath.collection, records);
    return {
      handled: true,
      data: createdRecord as T,
    };
  }

  if (method === 'PATCH') {
    if (!parsedPath.itemId) {
      return { handled: false };
    }

    const patchPayload = parseRequestBody(init);
    const targetIndex = records.findIndex((record) => String(record.id ?? '') === parsedPath.itemId);

    if (targetIndex < 0) {
      throw createMockNotFoundError();
    }

    const updatedRecord: MockRestRecord = {
      ...records[targetIndex],
      ...patchPayload,
    };

    records[targetIndex] = updatedRecord;
    await writeMockRestCollection(parsedPath.collection, records);
    return {
      handled: true,
      data: updatedRecord as T,
    };
  }

  if (!parsedPath.itemId) {
    return { handled: false };
  }

  const targetIndex = records.findIndex((record) => String(record.id ?? '') === parsedPath.itemId);
  if (targetIndex < 0) {
    throw createMockNotFoundError();
  }

  records.splice(targetIndex, 1);
  await writeMockRestCollection(parsedPath.collection, records);
  return {
    handled: true,
    data: undefined as T,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(binary);
  }

  throw new Error('Base64 encoding is not supported on this platform.');
}

function parseDataUriPayload(uri: string): UploadPreviewPayload | null {
  const match = uri.match(/^data:([^,]+),(.*)$/i);
  if (!match) {
    return null;
  }

  const metadata = match[1] || '';
  if (!metadata.toLowerCase().includes(';base64')) {
    return null;
  }

  const mimeType = metadata.split(';')[0]?.trim() || 'application/octet-stream';
  const dataBase64 = (match[2] || '').trim();
  if (!dataBase64) {
    return null;
  }

  return {
    mimeType,
    dataBase64,
    byteLength: Math.floor((dataBase64.length * 3) / 4),
  };
}

function toDataUri(payload: UploadPreviewPayload): string {
  return `data:${payload.mimeType};base64,${payload.dataBase64}`;
}

function parseMockUploadPreviewRecords(rawValue: string | null): MockUploadPreviewRecord[] {
  if (!rawValue) {
    return [];
  }

  try {
    const parsed = JSON.parse(rawValue) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((entry): entry is MockUploadPreviewRecord => {
      return (
        isRecord(entry) &&
        typeof entry.id === 'string' &&
        typeof entry.fileName === 'string' &&
        typeof entry.mimeType === 'string' &&
        typeof entry.dataBase64 === 'string' &&
        typeof entry.byteLength === 'number' &&
        typeof entry.createdAt === 'string'
      );
    });
  } catch {
    return [];
  }
}

function isAlreadyPersistentPreviewUri(previewUri: string): boolean {
  if (previewUri.startsWith('/files/') || previewUri.includes('/files/')) {
    return true;
  }

  if (/^https?:\/\//i.test(previewUri)) {
    return true;
  }

  return false;
}

function resolvePreviewPersistenceOrder(): UploadPreviewPersistenceMode[] {
  const mode = (process.env.EXPO_PUBLIC_UPLOAD_PREVIEW_MODE || '').trim().toLowerCase();
  if (mode === 'async-storage' || mode === 'asyncstorage') {
    return ['asyncStorage', 'backend'];
  }

  return ['backend', 'asyncStorage'];
}

function buildApiUrl(path: string): string {
  return `${API_BASE_URL.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

function sanitizePreviewObjectName(fileName: string): string {
  const trimmed = fileName.trim() || `upload-${Date.now()}`;
  const cleaned = trimmed.replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').replace(/\s+/g, '-');
  return cleaned || `upload-${Date.now()}`;
}

function decodeBase64ToBytes(base64Value: string): Uint8Array {
  const normalized = String(base64Value || '').trim();
  if (!normalized) {
    return new Uint8Array();
  }

  const decodeBase64 = (globalThis as { atob?: (value: string) => string }).atob;
  if (typeof decodeBase64 === 'function') {
    const binary = decodeBase64(normalized);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  }

  const maybeBuffer = (globalThis as { Buffer?: { from: (value: string, encoding: string) => Uint8Array } }).Buffer;
  if (maybeBuffer?.from) {
    return Uint8Array.from(maybeBuffer.from(normalized, 'base64'));
  }

  throw new Error('Base64 decoding is not supported in this runtime.');
}

async function readUploadPreviewPayload(
  fileMeta: FileMeta,
  previewUri: string
): Promise<UploadPreviewPayload | null> {
  const dataUriPayload = parseDataUriPayload(previewUri);
  if (dataUriPayload) {
    return dataUriPayload;
  }

  if (previewUri.startsWith('file://') || previewUri.startsWith('content://')) {
    try {
      const dataBase64 = await FileSystem.readAsStringAsync(previewUri, {
        encoding: 'base64',
      });

      if (dataBase64.trim()) {
        return {
          mimeType: fileMeta.mimeType || 'application/octet-stream',
          dataBase64,
          byteLength: Math.floor((dataBase64.length * 3) / 4),
        };
      }
    } catch {
      // Fall back to fetch-based reading.
    }
  }

  try {
    const sourceResponse = await fetch(previewUri);
    if (!sourceResponse.ok) {
      return null;
    }

    const fileBlob = await sourceResponse.blob();
    const fileArrayBuffer = await fileBlob.arrayBuffer();
    const mimeType = fileMeta.mimeType || fileBlob.type || 'application/octet-stream';

    return {
      mimeType,
      dataBase64: arrayBufferToBase64(fileArrayBuffer),
      byteLength: fileArrayBuffer.byteLength,
    };
  } catch {
    return null;
  }
}

async function persistPreviewViaBackendStorage(
  fileMeta: FileMeta,
  payload: UploadPreviewPayload
): Promise<string | null> {
  const accessToken = await getStoredAccessToken();
  if (!accessToken) {
    return null;
  }

  const objectName = sanitizePreviewObjectName(fileMeta.name || `upload-${Date.now()}`);

  try {
    if (!payload.dataBase64.trim()) {
      return null;
    }

    const fileBlob = await fetch(toDataUri(payload)).then((response) => response.blob());
    const formData = new FormData();
    formData.append('file', fileBlob, objectName);

    const uploadResponse = await fetch(buildApiUrl('/api/files/upload'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: formData,
    });

    if (!uploadResponse.ok) {
      return null;
    }

    const uploadPayload = (await uploadResponse.json()) as { url?: string };
    const uploadedUrl = String(uploadPayload?.url || '').trim();

    if (!uploadedUrl) {
      return null;
    }

    return uploadedUrl.startsWith('http') ? uploadedUrl : buildApiUrl(uploadedUrl);
  } catch {
    return null;
  }
}

async function persistPreviewViaAsyncStorage(
  fileMeta: FileMeta,
  payload: UploadPreviewPayload
): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  const dataUri = toDataUri(payload);

  if (payload.byteLength > MOCK_UPLOAD_PREVIEW_MAX_INLINE_BYTES) {
    return dataUri;
  }

  try {
    const existing = parseMockUploadPreviewRecords(
      await AsyncStorage.getItem(MOCK_UPLOAD_PREVIEW_STORAGE_KEY)
    );

    const nextRecord: MockUploadPreviewRecord = {
      id: generateId(),
      fileName: fileMeta.name,
      mimeType: payload.mimeType,
      dataBase64: payload.dataBase64,
      byteLength: payload.byteLength,
      createdAt: new Date().toISOString(),
    };

    const nextRecords = [nextRecord, ...existing].slice(0, MOCK_UPLOAD_PREVIEW_HISTORY_LIMIT);
    await AsyncStorage.setItem(MOCK_UPLOAD_PREVIEW_STORAGE_KEY, JSON.stringify(nextRecords));
  } catch {
    // Return preview URI even if mock persistence fails.
  }

  return dataUri;
}

async function persistPreviewFileForTesting(fileMeta: FileMeta): Promise<string | undefined> {
  const previewUri = fileMeta.previewUri?.trim();
  if (!previewUri) {
    return undefined;
  }

  if (isAlreadyPersistentPreviewUri(previewUri)) {
    return previewUri;
  }

  const isTemporaryPreview =
    previewUri.startsWith('blob:') ||
    previewUri.startsWith('data:') ||
    previewUri.startsWith('file://') ||
    previewUri.startsWith('content://');

  if (!isTemporaryPreview) {
    return previewUri;
  }

  const payload = await readUploadPreviewPayload(fileMeta, previewUri);
  if (!payload) {
    return previewUri;
  }

  const order = resolvePreviewPersistenceOrder();

  for (const mode of order) {
    if (mode === 'backend') {
      const backendPreviewUri = await persistPreviewViaBackendStorage(fileMeta, payload);
      if (backendPreviewUri) {
        return backendPreviewUri;
      }
      continue;
    }

    const asyncStoragePreviewUri = await persistPreviewViaAsyncStorage(fileMeta, payload);
    if (asyncStoragePreviewUri) {
      return asyncStoragePreviewUri;
    }
  }

  return previewUri;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    const response = await dataFetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });

    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const payload = (await response.json()) as { message?: string };
        if (payload?.message) {
          message = payload.message;
        }
      } catch {
        // Ignore JSON parse errors for non-JSON responses
      }
      throw { code: `HTTP_${response.status}`, message } as ApiError;
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return normalizeApiResponse<T>(path, await response.json());
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      throw error;
    }

    if (isQuotaExceededError(error)) {
      throw {
        code: STORAGE_QUOTA_EXCEEDED_CODE,
        message: STORAGE_QUOTA_EXCEEDED_MESSAGE,
      } as ApiError;
    }

    throw toApiError(error);
  }
}

async function addActivity(
  itemId: string,
  itemName: string,
  action: ActivityLog['action'],
  details?: string
): Promise<void> {
  const activity: ActivityLog = {
    id: generateId(),
    itemId,
    itemName,
    action,
    actor: getCurrentUser(),
    timestamp: new Date().toISOString(),
    details,
  };

  try {
    await request<ActivityLog>('/activityLogs', {
      method: 'POST',
      body: JSON.stringify(activity),
    });
  } catch {
    // Activity logging should never block core file actions.
  }
}

async function getCurrentUserRecordOrThrow(): Promise<DbUserRecord> {
  const email = normalizeEmailValue(getCurrentUser());
  const users = await request<DbUserRecord[]>(`/users?email=${encodeURIComponent(email)}`);

  const user = users.find((candidate) => normalizeEmailValue(candidate.email) === email);
  if (!user || user.id === undefined || user.id === null) {
    throw {
      code: 'USER_NOT_FOUND',
      message: 'Current account was not found. Sign in again and retry.',
    } as ApiError;
  }

  return user;
}

type ItemVisibilityContext = {
  currentEmail: string;
  currentRecord: DbUserRecord;
  currentRole: UserRole;
  currentDepartment: string;
  usersByEmail: Map<string, DbUserRecord>;
};

function resolveItemDepartmentValue(
  item: Pick<Item, 'department' | 'owner'>,
  usersByEmail: Map<string, DbUserRecord>
): string {
  const itemDepartment = normalizeDepartmentValue(item.department);
  if (itemDepartment) {
    return itemDepartment;
  }

  const ownerRecord = usersByEmail.get(normalizeEmailValue(item.owner || ''));
  return normalizeDepartmentValue(ownerRecord?.department);
}

async function getItemVisibilityContext(): Promise<ItemVisibilityContext> {
  const [currentRecord, users] = await Promise.all([
    getCurrentUserRecordOrThrow(),
    request<DbUserRecord[]>('/users').catch(() => [] as DbUserRecord[]),
  ]);

  const currentEmail = normalizeEmailValue(currentRecord.email);
  const currentRole = resolveSystemUserRole(currentRecord);
  const currentDepartment = normalizeDepartmentValue(currentRecord.department);
  const usersByEmail = new Map(
    users.map((candidate) => [normalizeEmailValue(candidate.email || ''), candidate] as const)
  );

  if (!usersByEmail.has(currentEmail)) {
    usersByEmail.set(currentEmail, currentRecord);
  }

  return {
    currentEmail,
    currentRecord,
    currentRole,
    currentDepartment,
    usersByEmail,
  };
}

function canReadScopedItem(item: Item, context: ItemVisibilityContext): boolean {
  const ownerEmail = normalizeEmailValue(item.owner || '');

  if (ownerEmail === context.currentEmail) {
    return true;
  }

  if (
    item.sharedWith.some(
      (entry) => normalizeEmailValue(entry.email || '') === context.currentEmail
    )
  ) {
    return true;
  }

  if (isAdminRole(context.currentRole)) {
    return true;
  }

  const itemDepartment = resolveItemDepartmentValue(item, context.usersByEmail);
  return Boolean(context.currentDepartment) && Boolean(itemDepartment) && itemDepartment === context.currentDepartment;
}

async function listVisibleItems(includeDeleted: boolean = false): Promise<{ items: Item[]; context: ItemVisibilityContext }> {
  const [items, context] = await Promise.all([getAllItems(includeDeleted), getItemVisibilityContext()]);

  return {
    items: items.filter((item) => canReadScopedItem(item, context)),
    context,
  };
}

async function resolveItemDepartmentForCreation(parentId: string | null): Promise<string | undefined> {
  const currentRecord = await getCurrentUserRecordOrThrow();
  if (parentId) {
    const parent = await getItemOrThrow(parentId).catch(() => null);
    if (parent) {
      const explicitDepartment = parent.department?.trim();
      if (explicitDepartment) {
        return explicitDepartment;
      }
    }
  }

  const creatorDepartment = currentRecord.department?.trim();
  return creatorDepartment || undefined;
}

async function assertCanCreateFolder(): Promise<void> {
  const currentUser = await getCurrentUserRecordOrThrow();
  if (!canCreateArchiveFolder(currentUser)) {
    throw {
      code: 'FORBIDDEN',
      message: 'Your account is view-only. Only admins, BAC Secretariat, and department heads can create folders.',
    } as ApiError;
  }
}

async function assertCanUploadFiles(): Promise<void> {
  const currentUser = await getCurrentUserRecordOrThrow();
  if (!canUploadArchive(currentUser)) {
    throw {
      code: 'FORBIDDEN',
      message: 'Your account is view-only. Only admins, BAC Secretariat, and department heads can upload files.',
    } as ApiError;
  }
}

async function assertCanManageArchiveItems(): Promise<void> {
  const currentUser = await getCurrentUserRecordOrThrow();
  if (!canManageArchive(currentUser)) {
    throw {
      code: 'FORBIDDEN',
      message: 'Your account is view-only. You do not have permission to modify archived files.',
    } as ApiError;
  }
}

async function assertCanRenameArchiveItems(): Promise<void> {
  const currentUser = await getCurrentUserRecordOrThrow();
  if (!canRenameArchive(currentUser)) {
    throw {
      code: 'FORBIDDEN',
      message: 'Your account does not have permission to rename or move archived items.',
    } as ApiError;
  }
}

async function assertCanDeleteArchiveItems(): Promise<void> {
  const currentUser = await getCurrentUserRecordOrThrow();
  if (!canDeleteArchive(currentUser)) {
    throw {
      code: 'FORBIDDEN',
      message: 'Your account does not have permission to delete or restore archived items.',
    } as ApiError;
  }
}

async function assertCanShareArchiveItems(): Promise<void> {
  const currentUser = await getCurrentUserRecordOrThrow();
  if (!canShareArchive(currentUser)) {
    throw {
      code: 'FORBIDDEN',
      message:
        'Your account can manage files but cannot share them. Only admins, BAC Secretariat, and department heads can share archived files.',
    } as ApiError;
  }
}

function resolveDisplayNameForUser(record: Pick<DbUserRecord, 'name' | 'email'>): string {
  const normalizedEmail = normalizeEmailValue(record.email || '');
  return record.name?.trim() || normalizedEmail.split('@')[0] || 'User';
}

function normalizeDepartmentValue(value: string | undefined): string {
  return String(value || '').trim().toLowerCase();
}

function isSameDepartment(
  left: Pick<DbUserRecord, 'department'>,
  right: Pick<DbUserRecord, 'department'>
): boolean {
  const leftDepartment = normalizeDepartmentValue(left.department);
  const rightDepartment = normalizeDepartmentValue(right.department);

  return Boolean(leftDepartment) && Boolean(rightDepartment) && leftDepartment === rightDepartment;
}

function isEmployeeAssignedToHead(
  employeeRecord: Pick<
    DbUserRecord,
    'departmentHeadUserId' | 'departmentHeadEmail' | 'id' | 'email' | 'orgRole' | 'role'
  >,
  headRecord: Pick<DbUserRecord, 'id' | 'email' | 'orgRole' | 'role'>
): boolean {
  const employeeRole = resolveSystemUserRole(employeeRecord);
  const employeeOrgRole = normalizeOrgRoleValue(employeeRecord.orgRole) || 'employee';
  if (employeeRole !== 'user' || employeeOrgRole !== 'employee') {
    return false;
  }

  const employeeHeadId = String(employeeRecord.departmentHeadUserId || '').trim();
  const employeeHeadEmail = normalizeEmailValue(employeeRecord.departmentHeadEmail || '');
  const headId = String(headRecord.id || '').trim();
  const headEmail = normalizeEmailValue(headRecord.email || '');

  return (headId && employeeHeadId === headId) || employeeHeadEmail === headEmail;
}

function isEligibleDeptHeadDriveMember(
  candidate: Pick<
    DbUserRecord,
    | 'departmentHeadUserId'
    | 'departmentHeadEmail'
    | 'id'
    | 'email'
    | 'orgRole'
    | 'role'
    | 'department'
    | 'suspendedAt'
  >,
  headRecord: Pick<DbUserRecord, 'id' | 'email' | 'orgRole' | 'role' | 'department'>
): boolean {
  if (typeof candidate.suspendedAt === 'string' && candidate.suspendedAt.trim().length > 0) {
    return false;
  }

  if (!isEmployeeAssignedToHead(candidate, headRecord)) {
    return false;
  }

  const headDepartment = normalizeDepartmentValue(headRecord.department);
  if (!headDepartment) {
    return true;
  }

  return normalizeDepartmentValue(candidate.department) === headDepartment;
}

async function notifyHigherUpsForUpload(input: {
  itemId: string;
  itemName: string;
  uploaderRecord: DbUserRecord;
}): Promise<void> {
  const uploaderEmail = normalizeEmailValue(input.uploaderRecord.email || '');
  if (!uploaderEmail) {
    return;
  }

  let allUsers: DbUserRecord[] = [];
  try {
    allUsers = await request<DbUserRecord[]>('/users');
  } catch {
    return;
  }

  const uploaderRole = resolveSystemUserRole(input.uploaderRecord);
  const uploaderOrgRole = normalizeOrgRoleValue(input.uploaderRecord.orgRole) || 'employee';
  const uploaderName = resolveDisplayNameForUser(input.uploaderRecord);
  const locationText = 'in the document archive';

  const recipients = new Set<string>();
  for (const candidate of allUsers) {
    const candidateEmail = normalizeEmailValue(candidate.email || '');
    if (!candidateEmail || candidateEmail === uploaderEmail) {
      continue;
    }

    const candidateRole = resolveSystemUserRole(candidate);
    if (candidateRole === 'super_admin') {
      recipients.add(candidateEmail);
      continue;
    }

    if (candidateRole === 'admin' && uploaderRole !== 'super_admin') {
      recipients.add(candidateEmail);
    }
  }

  if (uploaderRole === 'user' && uploaderOrgRole === 'employee') {
    const deptHeadCandidates = allUsers.filter((candidate) => {
      const candidateEmail = normalizeEmailValue(candidate.email || '');
      if (!candidateEmail || candidateEmail === uploaderEmail) {
        return false;
      }

      return normalizeOrgRoleValue(candidate.orgRole) === 'dept_head';
    });

    const assignedSameDepartmentHead = deptHeadCandidates.find((candidate) => {
      return isEmployeeAssignedToHead(input.uploaderRecord, candidate) && isSameDepartment(input.uploaderRecord, candidate);
    });

    if (assignedSameDepartmentHead?.email) {
      recipients.add(normalizeEmailValue(assignedSameDepartmentHead.email));
    } else {
      for (const candidate of deptHeadCandidates) {
        if (!isSameDepartment(input.uploaderRecord, candidate)) {
          continue;
        }

        recipients.add(normalizeEmailValue(candidate.email || ''));
      }
    }
  }

  const recipientList = Array.from(recipients);
  if (recipientList.length === 0) {
    return;
  }

  await Promise.all(
    recipientList.map((recipientEmail) =>
      createInAppNotification({
        recipientEmail,
        actorEmail: uploaderEmail,
        type: 'general',
        title: 'New file uploaded',
        message: `${uploaderName} uploaded "${input.itemName}" ${locationText}.`,
        itemId: input.itemId,
        itemName: input.itemName,
        metadata: {
          source: 'personal',
          uploaderRole,
          uploaderOrgRole,
        },
      }).catch(() => undefined)
    )
  );
}

async function listAllQrInvites(): Promise<QrInvite[]> {
  try {
    return await request<QrInvite[]>('/qrInvites');
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as ApiError).code === 'HTTP_404'
    ) {
      return [];
    }

    throw error;
  }
}

function normalizeDepartmentAssignmentRequestStatus(
  value: unknown
): DepartmentAssignmentRequestStatus {
  if (value === 'approved') {
    return 'approved';
  }

  if (value === 'rejected') {
    return 'rejected';
  }

  return 'pending';
}

async function listAllDepartmentAssignmentRequests(): Promise<DepartmentAssignmentRequest[]> {
  try {
    const payload = await request<DepartmentAssignmentRequest[]>('/departmentAssignmentRequests');
    return payload
      .map((entry) => {
        const id = String(entry.id || '').trim();
        const requesterUserId = String(entry.requesterUserId || '').trim();
        const requesterEmail = normalizeEmailValue(String(entry.requesterEmail || ''));
        const departmentHeadUserId = String(entry.departmentHeadUserId || '').trim();
        const departmentHeadEmail = normalizeEmailValue(String(entry.departmentHeadEmail || ''));

        if (!id || !requesterUserId || !requesterEmail || !departmentHeadUserId || !departmentHeadEmail) {
          return null;
        }

        return {
          ...entry,
          id,
          requesterUserId,
          requesterEmail,
          departmentHeadUserId,
          departmentHeadEmail,
          status: normalizeDepartmentAssignmentRequestStatus(entry.status),
        };
      })
      .filter((entry): entry is DepartmentAssignmentRequest => Boolean(entry));
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as ApiError).code === 'HTTP_404'
    ) {
      throw {
        code: 'DEPARTMENT_ASSIGNMENT_REQUESTS_UNAVAILABLE',
        message: DEPARTMENT_ASSIGNMENT_REQUESTS_UNAVAILABLE_MESSAGE,
      } as ApiError;
    }

    throw error;
  }
}

async function getAllItems(includeDeleted: boolean = false): Promise<Item[]> {
  const query = includeDeleted ? '?includeDeleted=true' : '';
  return request<Item[]>(`/items${query}`);
}

async function getItemOrThrow(id: string): Promise<Item> {
  try {
    const item = await request<Item>(`/items/${id}`);
    if (!item) {
      throw { code: 'NOT_FOUND', message: 'Item not found' } as ApiError;
    }
    return item;
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as ApiError).code === 'HTTP_404'
    ) {
      throw { code: 'NOT_FOUND', message: 'Item not found' } as ApiError;
    }
    throw error;
  }
}

async function patchItem(id: string, patch: ItemPatch): Promise<Item> {
  return request<Item>(`/items/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

function normalizeSuggestionValue(value: string | undefined | null): string {
  return String(value || '').trim().toLowerCase();
}

function dedupeAndSortSuggestions(values: Iterable<string>): string[] {
  const uniqueValues = new Map<string, string>();

  for (const value of values) {
    const trimmedValue = value.trim();
    if (!trimmedValue) {
      continue;
    }

    const normalizedValue = normalizeSuggestionValue(trimmedValue);
    if (!normalizedValue || uniqueValues.has(normalizedValue)) {
      continue;
    }

    uniqueValues.set(normalizedValue, trimmedValue);
  }

  return Array.from(uniqueValues.values()).sort((left, right) => left.localeCompare(right));
}

function collectProjectFolderNames(
  items: Item[],
  documentYear: number,
  procurementType: ProcurementType,
  archiveRootName: string = BAC_ARCHIVE_ROOT_NAME
): string[] {
  const targetYear = String(documentYear);
  const normalizedProcurementType = normalizeSuggestionValue(procurementType);
  const normalizedArchiveRootName = normalizeSuggestionValue(archiveRootName);
  const folders = items.filter((item) => item.type === 'folder' && !item.deletedAt);
  const folderIdsByNormalizedName = new Map<string, Set<string>>();

  folders.forEach((folder) => {
    const normalizedName = normalizeSuggestionValue(folder.name);
    if (!normalizedName) {
      return;
    }

    const existingIds = folderIdsByNormalizedName.get(normalizedName) || new Set<string>();
    existingIds.add(folder.id);
    folderIdsByNormalizedName.set(normalizedName, existingIds);
  });

  const archiveFolderIds = folderIdsByNormalizedName.get(normalizedArchiveRootName) || new Set<string>();
  if (archiveFolderIds.size === 0) {
    return [];
  }

  const yearFolderIds = new Set<string>();
  folders.forEach((folder) => {
    if (folder.parentId && archiveFolderIds.has(folder.parentId) && folder.name.trim() === targetYear) {
      yearFolderIds.add(folder.id);
    }
  });

  if (yearFolderIds.size === 0) {
    return [];
  }

  const procurementFolderIds = new Set<string>();
  folders.forEach((folder) => {
    if (
      folder.parentId &&
      yearFolderIds.has(folder.parentId) &&
      normalizeSuggestionValue(folder.name) === normalizedProcurementType
    ) {
      procurementFolderIds.add(folder.id);
    }
  });

  if (procurementFolderIds.size === 0) {
    return [];
  }

  return dedupeAndSortSuggestions(
    folders
      .filter((folder) => folder.parentId && procurementFolderIds.has(folder.parentId))
      .map((folder) => folder.name)
  );
}

function buildBacUploadSuggestions(
  items: Item[],
  criteria: {
    documentYear: number;
    procurementType: ProcurementType;
    projectName?: string;
    archiveRootName?: string;
  }
): BacUploadSuggestions {
  const relevantItems = items.filter((item) => !item.deletedAt);
  const projectNamesFromFolders = collectProjectFolderNames(
    relevantItems,
    criteria.documentYear,
    criteria.procurementType,
    criteria.archiveRootName
  );
  const projectNamesFromMetadata = relevantItems
    .filter(
      (item) =>
        item.uploadCategory === 'bac' &&
        item.documentYear === criteria.documentYear &&
        item.procurementType === criteria.procurementType &&
        typeof item.projectName === 'string'
    )
    .map((item) => item.projectName as string);
  const projectNames = dedupeAndSortSuggestions([...projectNamesFromFolders, ...projectNamesFromMetadata]);

  const normalizedSelectedProject = normalizeSuggestionValue(criteria.projectName);
  const supplierContractors = dedupeAndSortSuggestions(
    relevantItems
      .filter((item) => item.uploadCategory === 'bac')
      .filter((item) => item.documentYear === criteria.documentYear)
      .filter((item) => item.procurementType === criteria.procurementType)
      .filter((item) => {
        if (!normalizedSelectedProject) {
          return true;
        }

        return normalizeSuggestionValue(item.projectName) === normalizedSelectedProject;
      })
      .map((item) => String(item.supplierContractor || ''))
  );

  return {
    projectNames,
    supplierContractors,
  };
}

async function getAnyItemOrThrow(
  itemId: string
): Promise<{ item: Item; targetType: ShareLinkTargetType }> {
  const item = await getItemOrThrow(itemId);
  return { item, targetType: 'item' };
}

async function assertCanAccessResolvedItem(input: {
  item: Item;
  targetType: ShareLinkTargetType;
}): Promise<void> {
  const context = await getItemVisibilityContext().catch(() => null);
  if (!context || !canReadScopedItem(input.item, context)) {
    throw { code: 'FORBIDDEN', message: 'You do not have access to this item.' } as ApiError;
  }
}

export async function listItems(parentId: string | null): Promise<Item[]> {
  const { items } = await listVisibleItems();

  return items.filter((item) => item.parentId === parentId && !item.deletedAt);
}

// ============================================================================
// Optimized folder loading with caching
// ============================================================================

type CachedVisibilityContext = {
  context: ItemVisibilityContext;
  fetchedAt: number;
};

let cachedVisibilityContext: CachedVisibilityContext | null = null;
const VISIBILITY_CONTEXT_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function getCachedVisibilityContext(): Promise<ItemVisibilityContext> {
  const now = Date.now();

  if (
    cachedVisibilityContext &&
    now - cachedVisibilityContext.fetchedAt < VISIBILITY_CONTEXT_CACHE_TTL_MS
  ) {
    return cachedVisibilityContext.context;
  }

  const context = await getItemVisibilityContext();
  cachedVisibilityContext = {
    context,
    fetchedAt: now,
  };

  return context;
}

export function invalidateVisibilityContextCache(): void {
  cachedVisibilityContext = null;
}

/**
 * Optimized folder listing that queries only items with matching parentId
 * from the database instead of fetching all items and filtering client-side.
 */
export async function listItemsByParent(parentId: string | null): Promise<Item[]> {
  const context = await getCachedVisibilityContext();

  // Build query with parentId filter; null roots use the `is.null` query value.
  const parentIdParam = parentId === null ? 'is.null' : `eq.${parentId}`;
  const queryPath = `/items?parentId=${parentIdParam}&deletedAt=is.null`;

  const items = await request<Item[]>(queryPath);

  // Apply visibility filtering
  return items.filter((item) => canReadScopedItem(item, context));
}

/**
 * Get folder path breadcrumbs efficiently using single query with id filter.
 */
export async function getFolderPathOptimized(folderId: string | null): Promise<FolderItem[]> {
  if (!folderId) {
    return [];
  }

  const path: FolderItem[] = [];
  let currentId: string | null = folderId;
  const visitedIds = new Set<string>();

  while (currentId && !visitedIds.has(currentId)) {
    visitedIds.add(currentId);

    try {
      const fetchedItem: Item = await request<Item>(`/items/${currentId}`);
      if (!fetchedItem || fetchedItem.deletedAt || fetchedItem.type !== 'folder') {
        break;
      }

      path.unshift(fetchedItem);
      currentId = fetchedItem.parentId;
    } catch {
      break;
    }
  }

  return path;
}

export async function getBacUploadSuggestions(input: {
  documentYear: number;
  procurementType: ProcurementType;
  projectName?: string;
  archiveRootName?: string;
}): Promise<BacUploadSuggestions> {
  const { items } = await listVisibleItems();
  return buildBacUploadSuggestions(items.filter((item) => !item.deletedAt), input);
}

export async function getItemDetails(id: string): Promise<Item> {
  const item = await getItemOrThrow(id);
  await assertCanAccessResolvedItem({ item, targetType: 'item' });
  return item;
}

export async function getAnyItemDetails(id: string): Promise<Item> {
  const result = await getAnyItemOrThrow(id);
  await assertCanAccessResolvedItem(result);
  return result.item;
}

export async function createFolder(
  parentId: string | null,
  name: string,
  options?: {
    description?: string;
    ownerEmail?: string;
  }
): Promise<FolderItem> {
  await assertCanCreateFolder();

  const requestedName = name.trim() || 'Untitled Folder';
  const resolvedName = await resolveUniquePersonalItemName(parentId, requestedName, 'folder');
  const now = new Date().toISOString();
  const resolvedDescription = options?.description?.trim();
  const department = await resolveItemDepartmentForCreation(parentId);
  const newFolder: FolderItem = {
    id: generateId(),
    parentId,
    name: resolvedName,
    description: resolvedDescription || undefined,
    type: 'folder',
    owner: normalizeEmailValue(options?.ownerEmail || '') || getCurrentUser(),
    department,
    createdAt: now,
    modifiedAt: now,
    sharedWith: [],
    starred: false,
  };

  const created = await request<FolderItem>('/items', {
    method: 'POST',
    body: JSON.stringify(newFolder),
  });

  await addActivity(created.id, created.name, 'created', 'Folder created');
  return created;
}

export async function uploadFile(
  parentId: string | null,
  fileMeta: FileMeta
): Promise<FileItem> {
  await assertCanUploadFiles();

  if (fileMeta.size > MAX_FILE_SIZE) {
    throw {
      code: 'FILE_TOO_LARGE',
      message: 'File exceeds 250MB limit.',
    } as ApiError;
  }

  const requestedName = fileMeta.name.trim() || `File-${Date.now()}`;
  const resolvedName = await resolveUniquePersonalItemName(parentId, requestedName, 'file');
  const extension = resolvedName.split('.').pop()?.toLowerCase() || 'unknown';
  const now = new Date().toISOString();
  const previewUri = await persistPreviewFileForTesting(fileMeta);
  const department = await resolveItemDepartmentForCreation(parentId);

  const newFile: FileItem = {
    id: generateId(),
    parentId,
    name: resolvedName,
    description: fileMeta.description?.trim() || undefined,
    type: 'file',
    mimeType: fileMeta.mimeType || MIME_TYPES[extension] || 'application/octet-stream',
    size: fileMeta.size,
    extension,
    owner: fileMeta.owner || getCurrentUser(),
    department,
    previewUri,
    createdAt: now,
    modifiedAt: now,
    sharedWith: [],
    starred: false,
  };

  const created = await request<FileItem>('/items', {
    method: 'POST',
    body: JSON.stringify(newFile),
  });

  await addActivity(created.id, created.name, 'uploaded', `Uploaded (${formatFileSize(created.size)})`);
  const uploaderRecord = await getCurrentUserRecordOrThrow().catch(() => null);
  if (uploaderRecord) {
    await notifyHigherUpsForUpload({
      itemId: created.id,
      itemName: created.name,
      uploaderRecord,
    });
  }
  return created;
}

export async function renameItem(id: string, newName: string): Promise<Item> {
  await assertCanRenameArchiveItems();

  const item = await getItemOrThrow(id);
  const requestedName = newName.trim() || item.name;
  const resolvedName = await resolveUniquePersonalItemName(item.parentId, requestedName, item.type, {
    excludeItemId: id,
  });

  const updated = await patchItem(id, {
    name: resolvedName,
    modifiedAt: new Date().toISOString(),
  });

  await addActivity(item.id, resolvedName, 'renamed', `Renamed from "${item.name}"`);
  return updated;
}

export async function moveItem(
  id: string,
  targetFolderId: string | null
): Promise<Item> {
  await assertCanRenameArchiveItems();

  const item = await getItemOrThrow(id);
  const allItems = await getAllItems();

  let targetFolder: Item | undefined;

  if (targetFolderId !== null) {
    targetFolder = allItems.find((candidate) => candidate.id === targetFolderId);
    if (!targetFolder || targetFolder.type !== 'folder') {
      throw { code: 'INVALID_TARGET', message: 'Target folder not found' } as ApiError;
    }
  }

  const updated = await patchItem(id, {
    parentId: targetFolderId,
    department: targetFolder?.department || item.department,
    modifiedAt: new Date().toISOString(),
  });

  const targetName =
    targetFolderId === null
      ? 'root'
      : allItems.find((candidate) => candidate.id === targetFolderId)?.name || 'folder';

  await addActivity(item.id, item.name, 'moved', `Moved to ${targetName}`);
  return updated;
}

export async function toggleStar(id: string): Promise<Item> {
  await assertCanManageArchiveItems();

  const item = await getItemOrThrow(id);
  const updated = await patchItem(id, {
    starred: !item.starred,
    modifiedAt: new Date().toISOString(),
  });

  await addActivity(item.id, item.name, updated.starred ? 'starred' : 'unstarred');
  return updated;
}

export async function shareItem(id: string, share: ShareEntry[]): Promise<Item> {
  await assertCanShareArchiveItems();

  const item = await getItemOrThrow(id);
  const updated = await patchItem(id, {
    sharedWith: share,
    modifiedAt: new Date().toISOString(),
  });

  const emails = share.map((entry) => entry.email).join(', ');
  await addActivity(item.id, item.name, 'shared', `Shared with ${emails || 'no one'}`);
  return updated;
}

export async function shareAnyItem(itemId: string, share: ShareEntry[]): Promise<Item> {
  await getAnyItemOrThrow(itemId);
  return shareItem(itemId, share);
}

export async function deleteItem(id: string): Promise<void> {
  await assertCanDeleteArchiveItems();

  const item = await getItemOrThrow(id);
  await patchItem(id, { deletedAt: new Date().toISOString() });
  await addActivity(item.id, item.name, 'deleted', 'Moved to bin');
}

export async function batchDeleteItems(ids: string[]): Promise<{ success: string[]; failed: string[] }> {
  await assertCanDeleteArchiveItems();

  const success: string[] = [];
  const failed: string[] = [];

  await Promise.all(
    ids.map(async (id) => {
      try {
        const item = await getItemOrThrow(id);
        if (item.deletedAt) {
          failed.push(id);
          return;
        }
        await patchItem(id, { deletedAt: new Date().toISOString() });
        await addActivity(item.id, item.name, 'deleted', 'Moved to bin');
        success.push(id);
      } catch {
        failed.push(id);
      }
    })
  );

  return { success, failed };
}

export async function listTrash(): Promise<Item[]> {
  const { items } = await listVisibleItems(true);
  return items.filter((item) => Boolean(item.deletedAt));
}

export async function restoreItem(id: string): Promise<void> {
  await assertCanDeleteArchiveItems();

  const item = await getItemOrThrow(id);
  if (!item.deletedAt) {
    throw { code: 'NOT_IN_TRASH', message: 'Item is not in bin' } as ApiError;
  }

  await patchItem(id, {
    deletedAt: null,
    modifiedAt: new Date().toISOString(),
  });

  await addActivity(item.id, item.name, 'restored', 'Restored from bin');
}

export async function permanentlyDelete(id: string): Promise<void> {
  await assertCanDeleteArchiveItems();

  const item = await getItemOrThrow(id);
  if (!item.deletedAt) {
    throw { code: 'NOT_IN_TRASH', message: 'Item must be in bin first' } as ApiError;
  }

  await request<void>(`/items/${id}?hard=true`, { method: 'DELETE' });
}

export async function getRecentActivity(): Promise<ActivityLog[]> {
  const [logs, users] = await Promise.all([
    request<ActivityLog[]>('/activityLogs'),
    request<DbUserRecord[]>('/users').catch(() => [] as DbUserRecord[]),
  ]);

  const currentEmail = normalizeEmailValue(getCurrentUser());
  const currentRecord = users.find(
    (candidate) => normalizeEmailValue(candidate.email) === currentEmail
  );
  const currentRole = currentRecord
    ? resolveSystemUserRole(currentRecord)
    : ('user' as 'super_admin' | 'admin' | 'user');
  const currentOrgRole = normalizeOrgRoleValue(currentRecord?.orgRole);
  const currentDepartment = normalizeDepartmentValue(currentRecord?.department);

  const usersByEmail = new Map(users.map((candidate) => [normalizeEmailValue(candidate.email), candidate]));

  const visibleLogs = logs.filter((entry) => {
    const actorEmail = normalizeEmailValue(entry.actor || '');
    const actorRecord = usersByEmail.get(actorEmail);
    const actorRole = actorRecord
      ? resolveSystemUserRole(actorRecord)
      : ('user' as 'super_admin' | 'admin' | 'user');

    if (currentRole === 'super_admin') {
      return true;
    }

    if (currentRole === 'admin') {
      return actorRole === 'user';
    }

    if (actorEmail === currentEmail) {
      return true;
    }

    if (!actorRecord) {
      return false;
    }

    if (currentDepartment) {
      return normalizeDepartmentValue(actorRecord.department) === currentDepartment;
    }

    if (currentOrgRole === 'dept_head') {
      return isEmployeeAssignedToHead(actorRecord, {
        id: currentRecord?.id,
        email: currentRecord?.email || currentEmail,
        role: currentRecord?.role,
        orgRole: currentRecord?.orgRole,
      });
    }

    return false;
  });

  return visibleLogs
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 50);
}

export async function listSharedWithMe(): Promise<Item[]> {
  const items = await getAllItems();
  return items.filter(
    (item) =>
      !item.deletedAt &&
      item.owner !== getCurrentUser() &&
      item.sharedWith.some((share) => share.email === getCurrentUser())
  );
}

export async function listSharedByMe(): Promise<Item[]> {
  const items = await getAllItems();
  return items.filter(
    (item) =>
      !item.deletedAt &&
      item.owner === getCurrentUser() &&
      item.sharedWith.length > 0
  );
}

export async function listStarred(): Promise<Item[]> {
  const items = await getAllItems();
  const currentEmail = normalizeEmailValue(getCurrentUser());

  return items.filter(
    (item) => !item.deletedAt && Boolean(item.starred) && isOwnedByEmail(item.owner, currentEmail)
  );
}

export async function searchItems(query: string): Promise<Item[]> {
  const lowerQuery = query.toLowerCase();
  const { items } = await listVisibleItems();

  return items.filter(
    (item) =>
      !item.deletedAt &&
      item.name.toLowerCase().includes(lowerQuery)
  );
}

export async function getItemPath(id: string): Promise<Item[]> {
  const { items: scopedItems } = await listVisibleItems();
  const path: Item[] = [];
  let currentId: string | null = id;

  while (currentId) {
    const item = scopedItems.find((candidate) => candidate.id === currentId);
    if (!item) {
      break;
    }
    path.unshift(item);
    currentId = item.parentId;
  }

  return path;
}

export async function getFolderPath(folderId: string | null): Promise<FolderItem[]> {
  const { items: scopedItems } = await listVisibleItems();
  const path: FolderItem[] = [];
  let currentId: string | null = folderId;

  while (currentId) {
    const folder = scopedItems.find(
      (candidate) => candidate.id === currentId && candidate.type === 'folder'
    ) as FolderItem | undefined;

    if (!folder) {
      break;
    }

    path.unshift(folder);
    currentId = folder.parentId;
  }

  return path;
}

export async function listInviteableUsers(options?: {
  scope?: InviteableUserScope;
}): Promise<InviteableUser[]> {
  const users = await request<DbUserRecord[]>('/users');
  const scope = options?.scope || 'all';
  let scopedUsers = users;

  if (scope === 'dept_head_assigned') {
    const currentRecord = await getCurrentUserRecordOrThrow();
    const currentOrgRole = normalizeOrgRoleValue(currentRecord.orgRole);

    if (currentOrgRole !== 'dept_head') {
      return [];
    }

    scopedUsers = users.filter((candidate) => isEligibleDeptHeadDriveMember(candidate, currentRecord));
  }

  const seen = new Set<string>();

  return scopedUsers
    .map((user) => {
      const email = user.email.trim().toLowerCase();
      return {
        email,
        name: user.name?.trim() || email.split('@')[0] || 'User',
      };
    })
    .filter((user) => {
      if (!user.email || seen.has(user.email)) {
        return false;
      }

      seen.add(user.email);
      return true;
    })
    .sort((left, right) =>
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    );
}

function resolveStorageTypeId(extension: string): StorageTypeId {
  const normalized = extension.replace(/^\./, '').toLowerCase();
  return STORAGE_TYPE_BY_EXTENSION[normalized] || 'other';
}

export async function getCurrentUserStorageUsage(
  limitBytes: number = DEFAULT_STORAGE_LIMIT_BYTES
): Promise<UserStorageUsage> {
  const currentUser = getCurrentUser().toLowerCase();
  const personalItems = await getAllItems();

  const ownedPersonalFiles: FileItem[] = [];
  for (const item of personalItems) {
    if (!item.deletedAt && isFileItem(item) && item.owner.toLowerCase() === currentUser) {
      ownedPersonalFiles.push(item);
    }
  }

  const allOwnedFiles = [...ownedPersonalFiles];
  const personalBytes = ownedPersonalFiles.reduce((total, file) => total + file.size, 0);
  const usedBytes = personalBytes;

  const typeTotals = new Map<StorageTypeId, { bytes: number; fileCount: number }>();
  for (const file of allOwnedFiles) {
    const storageTypeId = resolveStorageTypeId(file.extension);
    const current = typeTotals.get(storageTypeId) || { bytes: 0, fileCount: 0 };

    typeTotals.set(storageTypeId, {
      bytes: current.bytes + file.size,
      fileCount: current.fileCount + 1,
    });
  }

  const typeBreakdown = Array.from(typeTotals.entries())
    .map(([id, value]) => ({
      id,
      label: STORAGE_TYPE_LABELS[id],
      bytes: value.bytes,
      fileCount: value.fileCount,
      percentage: usedBytes === 0 ? 0 : (value.bytes / usedBytes) * 100,
    }))
    .sort((left, right) => right.bytes - left.bytes);

  const usagePercentage =
    limitBytes > 0 ? Math.min((usedBytes / limitBytes) * 100, 100) : 0;

  return {
    usedBytes,
    personalBytes,
    limitBytes,
    remainingBytes: Math.max(limitBytes - usedBytes, 0),
    usagePercentage,
    fileCount: allOwnedFiles.length,
    largestType: typeBreakdown[0] || null,
    typeBreakdown,
  };
}

function toCleanupCandidate(
  file: FileItem,
  locationType: StorageCleanupLocationType
): StorageCleanupCandidate {
  return {
    id: file.id,
    name: file.name,
    size: file.size,
    extension: file.extension,
    owner: file.owner,
    modifiedAt: file.modifiedAt,
    locationType,
  };
}

function getCleanupCandidateKey(candidate: StorageCleanupCandidate): string {
  return `${candidate.locationType}:${candidate.id}`;
}

function sortCandidatesByNewest(left: StorageCleanupCandidate, right: StorageCleanupCandidate): number {
  return new Date(right.modifiedAt).getTime() - new Date(left.modifiedAt).getTime();
}

export async function getStorageCleanupInsights(): Promise<StorageCleanupInsights> {
  const currentUser = getCurrentUser().toLowerCase();
  const personalItems = await getAllItems();

  const personalCandidates = personalItems
    .filter(
      (item): item is FileItem =>
        !item.deletedAt &&
        isFileItem(item) &&
        item.owner.toLowerCase() === currentUser
    )
    .map((file) => toCleanupCandidate(file, 'personal'));

  const allCandidates = [...personalCandidates];

  const largestFiles = [...allCandidates]
    .sort((left, right) => right.size - left.size)
    .slice(0, CLEANUP_LARGEST_LIMIT);

  const duplicateBuckets = new Map<string, StorageCleanupCandidate[]>();
  for (const candidate of allCandidates) {
    const key = `${candidate.name.trim().toLowerCase()}|${candidate.size}|${candidate.extension.toLowerCase()}`;
    const bucket = duplicateBuckets.get(key) || [];
    bucket.push(candidate);
    duplicateBuckets.set(key, bucket);
  }

  const duplicateGroups = Array.from(duplicateBuckets.entries())
    .filter(([, bucket]) => bucket.length > 1)
    .map(([bucketKey, bucket]) => {
      const sorted = [...bucket].sort(sortCandidatesByNewest);
      return {
        id: bucketKey,
        label: `${sorted[0].name} (${sorted.length} copies)`,
        totalBytes: sorted.reduce((sum, candidate) => sum + candidate.size, 0),
        duplicateCount: sorted.length,
        items: sorted,
      } satisfies StorageCleanupDuplicateGroup;
    })
    .sort((left, right) => right.totalBytes - left.totalBytes);

  const staleThreshold = Date.now() - CLEANUP_STALE_DAYS * 24 * 60 * 60 * 1000;
  const oldFiles = allCandidates
    .filter((candidate) => {
      const timestamp = new Date(candidate.modifiedAt).getTime();
      return Number.isFinite(timestamp) && timestamp < staleThreshold;
    })
    .sort((left, right) => new Date(left.modifiedAt).getTime() - new Date(right.modifiedAt).getTime())
    .slice(0, CLEANUP_LARGEST_LIMIT);

  const recoverableCandidateMap = new Map<string, StorageCleanupCandidate>();

  for (const group of duplicateGroups) {
    const duplicatesToDelete = group.items.slice(1);
    for (const duplicate of duplicatesToDelete) {
      recoverableCandidateMap.set(getCleanupCandidateKey(duplicate), duplicate);
    }
  }

  for (const candidate of oldFiles) {
    recoverableCandidateMap.set(getCleanupCandidateKey(candidate), candidate);
  }

  const recoverableBytes = Array.from(recoverableCandidateMap.values()).reduce(
    (total, candidate) => total + candidate.size,
    0
  );

  return {
    recoverableBytes,
    largestFiles,
    duplicateGroups,
    oldFiles,
  };
}

export async function moveStorageCleanupCandidateToBin(
  candidate: StorageCleanupCandidate
): Promise<void> {
  await deleteItem(candidate.id);
}

export async function moveDuplicateGroupToBin(
  group: StorageCleanupDuplicateGroup
): Promise<{ moved: number; failed: number }> {
  const duplicatesToDelete = group.items.slice(1);
  let moved = 0;
  let failed = 0;

  for (const duplicate of duplicatesToDelete) {
    try {
      await moveStorageCleanupCandidateToBin(duplicate);
      moved += 1;
    } catch {
      failed += 1;
    }
  }

  return { moved, failed };
}

export async function createInAppNotification(
  input: CreateInAppNotificationInput
): Promise<InAppNotification> {
  const notification: InAppNotification = {
    id: `notif-${generateId()}`,
    recipientEmail: input.recipientEmail.trim().toLowerCase(),
    actorEmail: input.actorEmail?.trim().toLowerCase(),
    type: input.type,
    title: input.title.trim(),
    message: input.message.trim(),
    read: false,
    createdAt: new Date().toISOString(),
    itemId: input.itemId,
    itemName: input.itemName,
    metadata: input.metadata,
  };

  return request<InAppNotification>('/notifications', {
    method: 'POST',
    body: JSON.stringify(notification),
  });
}

export async function listMyInAppNotifications(limit: number = 80): Promise<InAppNotification[]> {
  const currentUser = getCurrentUser().toLowerCase();
  const settings = await getNotificationSettingsSnapshot();
  let notifications: InAppNotification[] = [];

  try {
    notifications = await request<InAppNotification[]>('/notifications');
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as ApiError).code === 'HTTP_404'
    ) {
      return [];
    }

    throw error;
  }

  return notifications
    .filter((entry) => entry.recipientEmail.toLowerCase() === currentUser)
    .filter((entry) => shouldIncludeInAppNotification(entry, settings))
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, limit);
}

export async function getUnreadInAppNotificationCount(): Promise<number> {
  const notifications = await listMyInAppNotifications();
  return notifications.filter((entry) => !entry.read).length;
}

export async function markInAppNotificationRead(notificationId: string): Promise<InAppNotification> {
  return request<InAppNotification>(`/notifications/${notificationId}`, {
    method: 'PATCH',
    body: JSON.stringify({ read: true }),
  });
}

export async function markAllMyInAppNotificationsRead(): Promise<void> {
  const notifications = await listMyInAppNotifications();
  const unreadIds = notifications.filter((entry) => !entry.read).map((entry) => entry.id);

  await Promise.all(
    unreadIds.map((notificationId) =>
      request<InAppNotification>(`/notifications/${notificationId}`, {
        method: 'PATCH',
        body: JSON.stringify({ read: true }),
      })
    )
  );
}

export async function clearReadInAppNotifications(): Promise<number> {
  const notifications = await listMyInAppNotifications();
  const readIds = notifications.filter((entry) => entry.read).map((entry) => entry.id);

  await Promise.all(readIds.map((notificationId) => request<void>(`/notifications/${notificationId}`, { method: 'DELETE' })));
  return readIds.length;
}

export function getSecureShareLinkUrl(token: string): string {
  return getShareLinkUrl(token);
}

export function getQrInviteUrl(token: string, signatureHash: string): string {
  return getQrInviteUrlInternal(token, signatureHash);
}

export async function listMyCreatedQrInvites(limit: number = 40): Promise<QrInvite[]> {
  const currentUser = normalizeEmailValue(getCurrentUser());
  const invites = await listAllQrInvites();

  return invites
    .filter((invite) => normalizeEmailValue(invite.createdBy) === currentUser)
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, limit);
}

function isQrInviteActive(invite: QrInvite): boolean {
  if (invite.revokedAt) {
    return false;
  }

  const expiresAt = new Date(invite.expiresAt).getTime();
  if (Number.isNaN(expiresAt) || expiresAt < Date.now()) {
    return false;
  }

  if (invite.oneTime && invite.redeemedAt) {
    return false;
  }

  return true;
}

export async function getDepartmentHeadAssignmentQrInvite(options?: {
  regenerate?: boolean;
}): Promise<CreateQrInviteResult> {
  const regenerate = options?.regenerate === true;
  const creator = await getCurrentUserRecordOrThrow();
  const creatorOrgRole = normalizeOrgRoleValue(creator.orgRole);
  const creatorEmail = normalizeEmailValue(creator.email);

  if (creatorOrgRole !== 'dept_head') {
    throw {
      code: 'FORBIDDEN',
      message: 'Only department heads can manage department assignment QR invites.',
    } as ApiError;
  }

  const invites = await listAllQrInvites();
  const departmentInvites = invites
    .filter(
      (invite) =>
        invite.inviteType === 'department_assignment' &&
        normalizeEmailValue(invite.createdBy) === creatorEmail
    )
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());

  const latestActiveInvite = departmentInvites.find((invite) => isQrInviteActive(invite));
  if (latestActiveInvite && !regenerate) {
    return {
      invite: latestActiveInvite,
      qrValue: getQrInviteUrlInternal(latestActiveInvite.token, latestActiveInvite.signatureHash),
    };
  }

  if (regenerate) {
    const now = new Date().toISOString();
    const activeInviteIds = departmentInvites
      .filter((invite) => !invite.revokedAt)
      .map((invite) => invite.id);

    await Promise.all(
      activeInviteIds.map((inviteId) =>
        request<QrInvite>(`/qrInvites/${encodeURIComponent(inviteId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ revokedAt: now }),
        })
      )
    );
  }

  return createQrInvite({
    inviteType: 'department_assignment',
    oneTime: false,
    expiresInMinutes: MAX_QR_INVITE_EXPIRY_MINUTES,
  });
}

function isDepartmentAssignmentRequestOwnedByHead(
  assignmentRequest: Pick<DepartmentAssignmentRequest, 'departmentHeadUserId' | 'departmentHeadEmail'>,
  departmentHeadUserId: string,
  departmentHeadEmail: string
): boolean {
  const requestHeadUserId = String(assignmentRequest.departmentHeadUserId || '').trim();
  const requestHeadEmail = normalizeEmailValue(assignmentRequest.departmentHeadEmail || '');

  if (departmentHeadUserId && requestHeadUserId === departmentHeadUserId) {
    return true;
  }

  return requestHeadEmail === departmentHeadEmail;
}

async function getCurrentDepartmentHeadContextOrThrow(): Promise<{
  record: DbUserRecord;
  departmentHeadUserId: string;
  departmentHeadEmail: string;
  departmentHeadName: string;
}> {
  const headRecord = await getCurrentUserRecordOrThrow();
  const headOrgRole = normalizeOrgRoleValue(headRecord.orgRole);
  if (headOrgRole !== 'dept_head') {
    throw {
      code: 'FORBIDDEN',
      message: 'Only department heads can manage department assignment requests.',
    } as ApiError;
  }

  return {
    record: headRecord,
    departmentHeadUserId: String(headRecord.id ?? '').trim(),
    departmentHeadEmail: normalizeEmailValue(headRecord.email),
    departmentHeadName:
      headRecord.name?.trim() || normalizeEmailValue(headRecord.email).split('@')[0] || 'Department Head',
  };
}

async function getDepartmentAssignmentRequestForCurrentHeadOrThrow(
  requestId: string
): Promise<{
  assignmentRequest: DepartmentAssignmentRequest;
  context: {
    record: DbUserRecord;
    departmentHeadUserId: string;
    departmentHeadEmail: string;
    departmentHeadName: string;
  };
}> {
  const normalizedRequestId = requestId.trim();
  if (!normalizedRequestId) {
    throw {
      code: 'DEPARTMENT_ASSIGNMENT_REQUEST_INVALID',
      message: 'Department assignment request ID is required.',
    } as ApiError;
  }

  const context = await getCurrentDepartmentHeadContextOrThrow();
  const requests = await listAllDepartmentAssignmentRequests();
  const assignmentRequest = requests.find((entry) => entry.id === normalizedRequestId);
  if (!assignmentRequest) {
    throw {
      code: 'DEPARTMENT_ASSIGNMENT_REQUEST_NOT_FOUND',
      message: 'Department assignment request not found.',
    } as ApiError;
  }

  if (
    !isDepartmentAssignmentRequestOwnedByHead(
      assignmentRequest,
      context.departmentHeadUserId,
      context.departmentHeadEmail
    )
  ) {
    throw {
      code: 'FORBIDDEN',
      message: 'You can only manage requests assigned to your department.',
    } as ApiError;
  }

  return {
    assignmentRequest: {
      ...assignmentRequest,
      status: normalizeDepartmentAssignmentRequestStatus(assignmentRequest.status),
    },
    context,
  };
}

export async function listDepartmentAssignmentRequestsForCurrentHead(options?: {
  status?: DepartmentAssignmentRequestStatus | 'all';
}): Promise<DepartmentAssignmentRequest[]> {
  const context = await getCurrentDepartmentHeadContextOrThrow();
  const allRequests = await listAllDepartmentAssignmentRequests();

  const requestedStatus =
    options?.status === 'approved' || options?.status === 'rejected' || options?.status === 'pending'
      ? options.status
      : null;

  return allRequests
    .filter((assignmentRequest) =>
      isDepartmentAssignmentRequestOwnedByHead(
        assignmentRequest,
        context.departmentHeadUserId,
        context.departmentHeadEmail
      )
    )
    .filter((assignmentRequest) => (requestedStatus ? assignmentRequest.status === requestedStatus : true))
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .map((assignmentRequest) => ({
      ...assignmentRequest,
      status: normalizeDepartmentAssignmentRequestStatus(assignmentRequest.status),
    }));
}

export async function approveDepartmentAssignmentRequest(
  requestId: string,
  decisionNote?: string
): Promise<DepartmentAssignmentRequest> {
  const { assignmentRequest, context } = await getDepartmentAssignmentRequestForCurrentHeadOrThrow(requestId);

  if (assignmentRequest.status !== 'pending') {
    throw {
      code: 'DEPARTMENT_ASSIGNMENT_REQUEST_STATE_INVALID',
      message: 'Only pending department assignment requests can be approved.',
    } as ApiError;
  }

  const now = new Date().toISOString();
  let requesterRecord: DbUserRecord | null = null;

  try {
    requesterRecord = await request<DbUserRecord>(
      `/users/${encodeURIComponent(assignmentRequest.requesterUserId)}`
    );
  } catch {
    requesterRecord = null;
  }

  if (!requesterRecord) {
    const requesterEmail = normalizeEmailValue(assignmentRequest.requesterEmail);
    const matches = await request<DbUserRecord[]>(
      `/users?email=${encodeURIComponent(requesterEmail)}`
    );
    requesterRecord = matches[0] || null;
  }

  if (!requesterRecord || requesterRecord.id === undefined || requesterRecord.id === null) {
    throw {
      code: 'USER_NOT_FOUND',
      message: 'The requesting employee account no longer exists.',
    } as ApiError;
  }

  const requesterEmail = normalizeEmailValue(requesterRecord.email);
  if (requesterEmail === context.departmentHeadEmail) {
    throw {
      code: 'DEPARTMENT_ASSIGNMENT_REQUEST_INVALID',
      message: 'Department heads cannot approve assignment requests for their own account.',
    } as ApiError;
  }

  const requesterOrgRole = normalizeOrgRoleValue(requesterRecord.orgRole) || 'employee';
  if (requesterOrgRole !== 'employee') {
    throw {
      code: 'FORBIDDEN',
      message: 'Only employee accounts can be assigned under a department head.',
    } as ApiError;
  }

  const requesterId = String(requesterRecord.id);
  const userPatch: Partial<DbUserRecord> = {
    departmentHeadUserId: assignmentRequest.departmentHeadUserId,
    departmentHeadEmail: assignmentRequest.departmentHeadEmail,
    departmentHeadName: assignmentRequest.departmentHeadName,
    departmentHeadAssignedAt: now,
  };

  const requestedDepartment = assignmentRequest.department?.trim();
  const headDepartment = context.record.department?.trim();
  if (requestedDepartment) {
    userPatch.department = requestedDepartment;
  } else if (headDepartment) {
    userPatch.department = headDepartment;
  }

  await request<DbUserRecord>(`/users/${encodeURIComponent(requesterId)}`, {
    method: 'PATCH',
    body: JSON.stringify(userPatch),
  });

  const normalizedDecisionNote = decisionNote?.trim();
  const updatedRequest = await request<DepartmentAssignmentRequest>(
    `/departmentAssignmentRequests/${encodeURIComponent(assignmentRequest.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'approved',
        updatedAt: now,
        decidedAt: now,
        decidedByUserId: context.departmentHeadUserId || undefined,
        decidedByEmail: context.departmentHeadEmail,
        decisionNote: normalizedDecisionNote || undefined,
      }),
    }
  );

  await createInAppNotification({
    recipientEmail: requesterEmail,
    actorEmail: context.departmentHeadEmail,
    type: 'qr_invite_applied',
    title: 'Department request approved',
    message: `${context.departmentHeadName} approved your department assignment request.`,
    metadata: {
      inviteType: 'department_assignment',
      requestStatus: 'approved',
    },
  }).catch(() => undefined);

  return {
    ...updatedRequest,
    status: normalizeDepartmentAssignmentRequestStatus(updatedRequest.status),
  };
}

export async function rejectDepartmentAssignmentRequest(
  requestId: string,
  decisionNote?: string
): Promise<DepartmentAssignmentRequest> {
  const { assignmentRequest, context } = await getDepartmentAssignmentRequestForCurrentHeadOrThrow(requestId);

  if (assignmentRequest.status !== 'pending') {
    throw {
      code: 'DEPARTMENT_ASSIGNMENT_REQUEST_STATE_INVALID',
      message: 'Only pending department assignment requests can be rejected.',
    } as ApiError;
  }

  const now = new Date().toISOString();
  const normalizedDecisionNote = decisionNote?.trim();

  const updatedRequest = await request<DepartmentAssignmentRequest>(
    `/departmentAssignmentRequests/${encodeURIComponent(assignmentRequest.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'rejected',
        updatedAt: now,
        decidedAt: now,
        decidedByUserId: context.departmentHeadUserId || undefined,
        decidedByEmail: context.departmentHeadEmail,
        decisionNote: normalizedDecisionNote || undefined,
      }),
    }
  );

  await createInAppNotification({
    recipientEmail: normalizeEmailValue(assignmentRequest.requesterEmail),
    actorEmail: context.departmentHeadEmail,
    type: 'qr_invite_applied',
    title: 'Department request rejected',
    message: `${context.departmentHeadName} rejected your department assignment request.`,
    metadata: {
      inviteType: 'department_assignment',
      requestStatus: 'rejected',
    },
  }).catch(() => undefined);

  return {
    ...updatedRequest,
    status: normalizeDepartmentAssignmentRequestStatus(updatedRequest.status),
  };
}

export async function createQrInvite(input: CreateQrInviteInput): Promise<CreateQrInviteResult> {
  const creator = await getCurrentUserRecordOrThrow();
  const creatorEmail = normalizeEmailValue(creator.email);
  const creatorOrgRole = normalizeOrgRoleValue(creator.orgRole);

  if (
    input.inviteType !== 'org_role' &&
    input.inviteType !== 'department_assignment'
  ) {
    throw { code: 'QR_INVITE_INVALID', message: 'Invalid QR invite type.' } as ApiError;
  }

  let role: OrgRole | undefined;
  let departmentHeadUserId: string | undefined;
  let departmentHeadEmail: string | undefined;
  let departmentHeadName: string | undefined;
  let department: string | undefined;

  if (input.inviteType === 'org_role') {
    const canManageOrgRoles = canCreateOrPromoteAdmin(resolveSystemUserRole(creator));

    if (!canManageOrgRoles) {
      throw {
        code: 'FORBIDDEN',
        message: 'Only admins can create role assignment QR invites.',
      } as ApiError;
    }

    const normalizedRole = normalizeOrgRoleValue(input.role);
    if (!normalizedRole) {
      throw {
        code: 'QR_INVITE_INVALID',
        message: 'Choose a valid organization role for this invite.',
      } as ApiError;
    }

    role = normalizedRole;
  }

  if (input.inviteType === 'department_assignment') {
    if (creatorOrgRole !== 'dept_head') {
      throw {
        code: 'FORBIDDEN',
        message: 'Only department heads can create department assignment QR invites.',
      } as ApiError;
    }

    departmentHeadUserId = String(creator.id);
    departmentHeadEmail = creatorEmail;
    departmentHeadName = creator.name?.trim() || creatorEmail.split('@')[0] || 'Department Head';
    department = creator.department?.trim() || undefined;
  }

  const now = new Date();
  const expiresInMinutes = clampQrInviteExpiryMinutes(input.expiresInMinutes);
  const expiresAt = new Date(now.getTime() + expiresInMinutes * 60 * 1000).toISOString();
  const token = generateShareToken();

  const signatureHash = buildQrInviteSignature({
    token,
    createdBy: creatorEmail,
    inviteType: input.inviteType,
    expiresAt,
    role,
    departmentHeadUserId,
    departmentHeadEmail,
    departmentHeadName,
    department,
    note: input.note,
  });

  const invite: QrInvite = {
    id: `qr-${generateId()}`,
    token,
    tokenHash: hashValue(token),
    signatureHash,
    inviteType: input.inviteType,
    createdBy: creatorEmail,
    createdAt: now.toISOString(),
    expiresAt,
    oneTime: input.inviteType === 'department_assignment' ? false : input.oneTime ?? true,
    redeemCount: 0,
    role,
    departmentHeadUserId,
    departmentHeadEmail,
    departmentHeadName,
    department,
    note: input.note?.trim() || undefined,
  };

  const createdInvite = await request<QrInvite>('/qrInvites', {
    method: 'POST',
    body: JSON.stringify(invite),
  });

  await createInAppNotification({
    recipientEmail: creatorEmail,
    actorEmail: creatorEmail,
    type: 'qr_invite_created',
    title: 'QR invite created',
    message:
      input.inviteType === 'org_role'
        ? `Role invite for ${role?.replace('_', ' ')} is ready.`
        : 'Department head assignment invite is ready to share.',
    metadata: {
      inviteType: input.inviteType,
      oneTime: createdInvite.oneTime,
      expiresAt: createdInvite.expiresAt,
    },
  }).catch(() => undefined);

  return {
    invite: createdInvite,
    qrValue: getQrInviteUrlInternal(createdInvite.token, createdInvite.signatureHash),
  };
}

export async function revokeQrInvite(inviteId: string): Promise<QrInvite> {
  const currentUser = normalizeEmailValue(getCurrentUser());
  const invites = await listAllQrInvites();
  const invite = invites.find((entry) => entry.id === inviteId);

  if (!invite) {
    throw { code: 'QR_INVITE_NOT_FOUND', message: 'QR invite was not found.' } as ApiError;
  }

  if (normalizeEmailValue(invite.createdBy) !== currentUser) {
    throw {
      code: 'FORBIDDEN',
      message: 'You can only revoke invites created by your account.',
    } as ApiError;
  }

  if (invite.revokedAt) {
    return invite;
  }

  return request<QrInvite>(`/qrInvites/${encodeURIComponent(inviteId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ revokedAt: new Date().toISOString() }),
  });
}

export async function deleteQrInvite(inviteId: string): Promise<void> {
  const currentUser = normalizeEmailValue(getCurrentUser());
  const invites = await listAllQrInvites();
  const invite = invites.find((entry) => entry.id === inviteId);

  if (!invite) {
    throw { code: 'QR_INVITE_NOT_FOUND', message: 'QR invite was not found.' } as ApiError;
  }

  if (normalizeEmailValue(invite.createdBy) !== currentUser) {
    throw {
      code: 'FORBIDDEN',
      message: 'You can only delete invites created by your account.',
    } as ApiError;
  }

  await request<void>(`/qrInvites/${encodeURIComponent(inviteId)}`, {
    method: 'DELETE',
  });
}

export async function redeemQrInvite(rawValue: string): Promise<RedeemQrInviteResult> {
  const payload = parseQrInvitePayload(rawValue);
  const invites = await listAllQrInvites();
  const tokenHash = hashValue(payload.token);
  const invite = invites.find(
    (entry) => entry.token === payload.token || entry.tokenHash === tokenHash
  );

  if (!invite) {
    throw { code: 'QR_INVITE_NOT_FOUND', message: 'QR invite is invalid.' } as ApiError;
  }

  if (payload.signatureHash && payload.signatureHash !== invite.signatureHash) {
    throw {
      code: 'QR_INVITE_SIGNATURE_INVALID',
      message: 'QR invite signature is invalid.',
    } as ApiError;
  }

  if (invite.revokedAt) {
    throw { code: 'QR_INVITE_REVOKED', message: 'This QR invite has been revoked.' } as ApiError;
  }

  if (new Date(invite.expiresAt).getTime() < Date.now()) {
    throw { code: 'QR_INVITE_EXPIRED', message: 'This QR invite has expired.' } as ApiError;
  }

  if (invite.oneTime && invite.redeemedAt) {
    throw { code: 'QR_INVITE_USED', message: 'This QR invite was already used.' } as ApiError;
  }

  const userRecord = await getCurrentUserRecordOrThrow();
  const currentUser = normalizeEmailValue(userRecord.email);
  const now = new Date().toISOString();

  let message = 'QR invite redeemed successfully.';
  let appliedOrgRole: OrgRole | undefined;
  let appliedDepartmentHeadEmail: string | undefined;

  if (invite.inviteType === 'org_role') {
    const orgRole = normalizeOrgRoleValue(invite.role);
    if (!orgRole) {
      throw {
        code: 'QR_INVITE_INVALID',
        message: 'This role invite has no valid role assignment.',
      } as ApiError;
    }

    await request<DbUserRecord>(`/users/${encodeURIComponent(String(userRecord.id))}`, {
      method: 'PATCH',
      body: JSON.stringify({
        orgRole,
        role: mapOrgRoleToUserRole(orgRole),
      }),
    });

    appliedOrgRole = orgRole;
    message = `Organization role updated to ${orgRole.replace('_', ' ')}.`;
  } else if (invite.inviteType === 'department_assignment') {
    const departmentHeadEmail = invite.departmentHeadEmail
      ? normalizeEmailValue(invite.departmentHeadEmail)
      : normalizeEmailValue(invite.createdBy);
    const departmentHeadUserId = String(invite.departmentHeadUserId || '').trim();

    if (!departmentHeadUserId) {
      throw {
        code: 'QR_INVITE_INVALID',
        message: 'This department assignment invite is missing head information.',
      } as ApiError;
    }

    if (departmentHeadEmail === currentUser || String(userRecord.id) === departmentHeadUserId) {
      throw {
        code: 'QR_INVITE_INVALID',
        message: 'You cannot redeem your own department assignment QR invite.',
      } as ApiError;
    }

    const currentOrgRole = normalizeOrgRoleValue(userRecord.orgRole) || 'employee';
    if (currentOrgRole !== 'employee') {
      throw {
        code: 'FORBIDDEN',
        message: 'Only employees can be assigned under a department head.',
      } as ApiError;
    }

    const departmentHeadName =
      invite.departmentHeadName?.trim() || departmentHeadEmail.split('@')[0] || 'Department Head';
    const existingHeadUserId = String(userRecord.departmentHeadUserId || '').trim();
    const existingHeadEmail = userRecord.departmentHeadEmail
      ? normalizeEmailValue(userRecord.departmentHeadEmail)
      : '';

    const alreadyAssignedToHead =
      (existingHeadUserId && existingHeadUserId === departmentHeadUserId) ||
      (existingHeadEmail && existingHeadEmail === departmentHeadEmail);

    const allRequests = await listAllDepartmentAssignmentRequests();
    const existingPendingRequest = allRequests.find((assignmentRequest) => {
      if (normalizeDepartmentAssignmentRequestStatus(assignmentRequest.status) !== 'pending') {
        return false;
      }

      const requesterUserId = String(assignmentRequest.requesterUserId || '').trim();
      const requesterEmail = normalizeEmailValue(assignmentRequest.requesterEmail || '');
      const requestHeadUserId = String(assignmentRequest.departmentHeadUserId || '').trim();
      const requestHeadEmail = normalizeEmailValue(assignmentRequest.departmentHeadEmail || '');

      const matchesRequester =
        requesterUserId === String(userRecord.id) || requesterEmail === normalizeEmailValue(userRecord.email);
      if (!matchesRequester) {
        return false;
      }

      return (
        (requestHeadUserId && requestHeadUserId === departmentHeadUserId) ||
        requestHeadEmail === departmentHeadEmail
      );
    });

    appliedDepartmentHeadEmail = departmentHeadEmail;

    if (alreadyAssignedToHead) {
      message = `You are already assigned under department head ${departmentHeadName}.`;
    } else if (existingPendingRequest) {
      message = `Your department assignment request for ${departmentHeadName} is already pending approval.`;
    } else {
      const createdRequestAt = new Date().toISOString();
      const requesterName = userRecord.name?.trim() || currentUser.split('@')[0] || 'Employee';
      const requesterDepartment = userRecord.department?.trim() || undefined;
      const requestPayload: DepartmentAssignmentRequest = {
        id: `dept-req-${generateId()}`,
        requesterUserId: String(userRecord.id),
        requesterEmail: currentUser,
        requesterName,
        requesterDepartment,
        departmentHeadUserId,
        departmentHeadEmail,
        departmentHeadName,
        department: invite.department?.trim() || undefined,
        sourceInviteId: invite.id,
        sourceInviteTokenHash: invite.tokenHash,
        status: 'pending',
        createdAt: createdRequestAt,
        updatedAt: createdRequestAt,
      };

      await request<DepartmentAssignmentRequest>('/departmentAssignmentRequests', {
        method: 'POST',
        body: JSON.stringify(requestPayload),
      });

      message = `Request sent to department head ${departmentHeadName}. Waiting for approval.`;
    }
  }

  const redeemPatch: Partial<QrInvite> = {
    redeemCount: (invite.redeemCount || 0) + 1,
    lastRedeemedAt: now,
  };

  if (!invite.redeemedAt || invite.oneTime) {
    redeemPatch.redeemedAt = now;
    redeemPatch.redeemedBy = currentUser;
  }

  const updatedInvite = await request<QrInvite>(`/qrInvites/${encodeURIComponent(invite.id)}`, {
    method: 'PATCH',
    body: JSON.stringify(redeemPatch),
  });

  await createInAppNotification({
    recipientEmail: currentUser,
    actorEmail: updatedInvite.createdBy,
    type: 'qr_invite_applied',
    title: 'QR invite applied',
    message,
    metadata: {
      inviteType: updatedInvite.inviteType,
      orgRole: appliedOrgRole || null,
      departmentHeadEmail: appliedDepartmentHeadEmail || null,
    },
  }).catch(() => undefined);

  if (normalizeEmailValue(updatedInvite.createdBy) !== currentUser) {
    await createInAppNotification({
      recipientEmail: updatedInvite.createdBy,
      actorEmail: currentUser,
      type: 'qr_invite_redeemed',
      title: 'QR invite redeemed',
      message: `${currentUser} redeemed one of your QR invites.`,
      metadata: {
        inviteType: updatedInvite.inviteType,
      },
    }).catch(() => undefined);
  }

  return {
    invite: updatedInvite,
    message,
    appliedOrgRole,
    appliedDepartmentHeadEmail,
  };
}

export async function listSecureShareLinks(itemId: string): Promise<SecureShareLink[]> {
  let links: SecureShareLink[] = [];

  try {
    links = await request<SecureShareLink[]>('/shareLinks');
  } catch (error: unknown) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as ApiError).code === 'HTTP_404'
    ) {
      return [];
    }

    throw error;
  }

  return links
    .filter((link) => link.itemId === itemId)
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
}

export async function createSecureShareLink(
  input: CreateSecureShareLinkInput
): Promise<CreateSecureShareLinkResult> {
  const token = generateShareToken();
  const now = new Date();

  const targetInfo = input.targetType
    ? { targetType: input.targetType }
    : await getAnyItemOrThrow(input.item.id)
        .then((result) => ({ targetType: result.targetType }))
        .catch(() => ({ targetType: 'item' as ShareLinkTargetType }));

  const expiresAt =
    typeof input.expiresInDays === 'number' && input.expiresInDays > 0
      ? new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
      : undefined;

  const normalizedPassword = input.password?.trim() || '';

  const link: SecureShareLink = {
    id: `share-${generateId()}`,
    itemId: input.item.id,
    itemName: input.item.name,
    itemType: input.item.type,
    targetType: targetInfo.targetType,
    createdBy: getCurrentUser(),
    token,
    tokenHash: hashValue(token),
    passwordHash: normalizedPassword ? hashValue(normalizedPassword) : undefined,
    allowDownload: input.allowDownload ?? true,
    requireSignIn: input.requireSignIn ?? true,
    maxViews: input.maxViews && input.maxViews > 0 ? input.maxViews : undefined,
    viewCount: 0,
    createdAt: now.toISOString(),
    expiresAt,
    revokedAt: undefined,
  };

  const createdLink = await request<SecureShareLink>('/shareLinks', {
    method: 'POST',
    body: JSON.stringify(link),
  });

  await createInAppNotification({
    recipientEmail: getCurrentUser(),
    actorEmail: getCurrentUser(),
    type: 'share_link_created',
    title: 'Secure link created',
    message: `A secure link for "${input.item.name}" is ready to share.`,
    itemId: input.item.id,
    itemName: input.item.name,
    metadata: {
      allowDownload: createdLink.allowDownload,
      requireSignIn: createdLink.requireSignIn,
      expiresAt: createdLink.expiresAt || null,
    },
  }).catch(() => undefined);

  return {
    link: createdLink,
    url: getShareLinkUrl(createdLink.token),
  };
}

export async function revokeSecureShareLink(linkId: string): Promise<SecureShareLink> {
  const revokedAt = new Date().toISOString();

  const updated = await request<SecureShareLink>(`/shareLinks/${linkId}`, {
    method: 'PATCH',
    body: JSON.stringify({ revokedAt }),
  });

  await createInAppNotification({
    recipientEmail: getCurrentUser(),
    actorEmail: getCurrentUser(),
    type: 'share_link_revoked',
    title: 'Secure link revoked',
    message: `Access to "${updated.itemName}" link has been revoked.`,
    itemId: updated.itemId,
    itemName: updated.itemName,
  }).catch(() => undefined);

  return updated;
}

export async function resolveSecureShareLink(
  token: string,
  password?: string
): Promise<{ link: SecureShareLink; item: Item }> {
  const links = await request<SecureShareLink[]>('/shareLinks');
  const link = links.find((entry) => entry.token === token || entry.tokenHash === hashValue(token));

  if (!link) {
    throw { code: 'LINK_NOT_FOUND', message: 'Share link is invalid.' } as ApiError;
  }

  if (link.revokedAt) {
    throw { code: 'LINK_REVOKED', message: 'This share link was revoked.' } as ApiError;
  }

  if (link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) {
    throw { code: 'LINK_EXPIRED', message: 'This share link has expired.' } as ApiError;
  }

  if (typeof link.maxViews === 'number' && link.viewCount >= link.maxViews) {
    throw { code: 'LINK_VIEW_LIMIT', message: 'This share link reached its view limit.' } as ApiError;
  }

  if (link.passwordHash) {
    const providedPassword = password?.trim() || '';

    if (!providedPassword) {
      throw { code: 'LINK_PASSWORD_REQUIRED', message: 'Password is required for this link.' } as ApiError;
    }

    if (hashValue(providedPassword) !== link.passwordHash) {
      throw { code: 'LINK_PASSWORD_INVALID', message: 'Incorrect link password.' } as ApiError;
    }
  }

  const item = await getItemOrThrow(link.itemId);

  const updatedLink = await request<SecureShareLink>(`/shareLinks/${link.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      viewCount: (link.viewCount || 0) + 1,
      lastAccessedAt: new Date().toISOString(),
    }),
  });

  await createInAppNotification({
    recipientEmail: updatedLink.createdBy,
    actorEmail: getCurrentUser(),
    type: 'share_link_accessed',
    title: 'Secure link opened',
    message: `A secure link for "${updatedLink.itemName}" was accessed.`,
    itemId: updatedLink.itemId,
    itemName: updatedLink.itemName,
    metadata: {
      viewCount: updatedLink.viewCount,
    },
  }).catch(() => undefined);

  return {
    link: updatedLink,
    item,
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export { formatFileSize, MAX_FILE_SIZE };
