import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Image as RNImage,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, shadow, spacing, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../../theme';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../context/AuthContext';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import ShareModal from '../../components/ShareModal';
import FileIcon from '../../components/FileIcon';
import WebWorkspaceShell from '../../components/web/WebWorkspaceShell';
import type { FolderItem, Item, ProcurementType } from '@/types/file';
import { isFileItem } from '@/types/file';
import type { DriveScreenProps } from '@/types/ui/DriveScreenProps';
import type { DriveStackParamList, RootStackParamList } from '@/types/navigation';
import {
  createFolder,
  deleteItem,
  formatFileSize,
  getAnyItemDetails,
  getBacUploadSuggestions,
  getFolderPathOptimized,
  getRecentActivity,
  listItemsByParent,
  moveItem,
  renameItem,
  restoreItem,
  toggleStar,
  uploadBacDocument,
  uploadFile,
} from '../../api/filesApi';
import { API_BASE_URL, getCurrentUser } from '../../config/mockServer';
import { getQueryClient } from '../../hooks/useQueryClient';
import { FOLDER_CONTENTS_QUERY_KEY, FOLDER_PATH_QUERY_KEY, DRIVE_FOLDER_CACHE_STALE_TIME_MS } from '../../hooks/useFolderContents';
import {
  consumeDesktopNewAction,
  subscribeDesktopNewAction,
  type DesktopNewAction,
} from '../../services/DesktopWebEvents';
import {
  buildFolderBiddingDescription,
  formatPhpBidPrice,
  parseFolderBiddingMetadata,
  parsePhpBidPrice,
  sanitizeBidPriceInput,
} from '../../services/folderBidding';
import { getPdfSigningApiBaseUrl, getPdfSigningHeaders } from '../../services/PdfSigningClient';
import {
  canDeleteArchive,
  canCreateArchiveFolder,
  canRenameArchive,
  canShareArchive,
  canUploadArchive,
} from '../../services/rbac';
import { useKeyboardShortcuts, type ShortcutMap } from '../../hooks/useKeyboardShortcuts';

type SortKey = 'name' | 'modified' | 'size';
type SortDirection = 'asc' | 'desc';
type TypeFilter = 'all' | 'folder' | 'file';
type PeopleFilter = 'all' | 'ownedByMe' | 'others';
type ModifiedFilter = 'anytime' | 'today' | 'last7Days' | 'last30Days' | 'thisYear';
type SourceFilter = 'all' | 'myDrive';
type OpenDropdown = 'type' | 'people' | 'modified' | 'source' | null;
type NewDialogStep = 'menu' | 'folder' | 'uploadChoice' | 'upload' | 'uploadBac';

type Option<T extends string> = {
  value: T;
  label: string;
};

type ContextMenuState = {
  visible: boolean;
  x: number;
  y: number;
  item: Item | null;
};

type HomeSuggestedFileRow = {
  item: Item;
  reason: string;
  locationLabel: string;
};

type ClipboardState = {
  mode: 'copy' | 'cut';
  itemIds: string[];
};

type DeleteDialogState = {
  visible: boolean;
  itemIds: string[];
  title: string;
  message: string;
};

type FolderUploadProgress = {
  total: number;
  completed: number;
  uploaded: number;
  failed: number;
  currentFileName: string;
};

type SingleUploadProgress = {
  percent: number;
  currentLabel: string;
  fileName: string;
};

const BAC_PROCUREMENT_TYPE_OPTIONS: ProcurementType[] = [
  'Goods',
  'Infrastructure',
  'Services',
  'Others',
];

type DeleteOperationProgress = {
  total: number;
  completed: number;
  successful: number;
  failed: number;
  currentItemLabel: string;
};

type PdfStampPlacement = {
  x: number;
  y: number;
};

type SignatureStatusResponse = {
  hasSignature: boolean;
  signatureKey: string | null;
  signatureUrl: string | null;
  message?: string;
};

type WebStorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

const TYPE_OPTIONS: Option<TypeFilter>[] = [
  { value: 'all', label: 'Type' },
  { value: 'folder', label: 'Folder' },
  { value: 'file', label: 'File' },
];

const PEOPLE_OPTIONS: Option<PeopleFilter>[] = [
  { value: 'all', label: 'People' },
  { value: 'ownedByMe', label: 'Owned by me' },
  { value: 'others', label: 'Owned by others' },
];

const MODIFIED_OPTIONS: Option<ModifiedFilter>[] = [
  { value: 'anytime', label: 'Modified' },
  { value: 'today', label: 'Today' },
  { value: 'last7Days', label: 'Last 7 days' },
  { value: 'last30Days', label: 'Last 30 days' },
  { value: 'thisYear', label: 'This year' },
];

const SOURCE_OPTIONS: Option<SourceFilter>[] = [
  { value: 'all', label: 'Source' },
  { value: 'myDrive', label: 'My Drive' },
];

const DRIVE_CONTENT_MAX_WIDTH = 1320;
const DRIVE_GRID_CARD_WIDTH = 220;
const DESKTOP_GRID_COLUMNS = 5;
const STAMP_MARKER_ASPECT_RATIO = 2.8;
const STAMP_PLACEMENT_MARKER_WIDTH = 112;
const STAMP_PLACEMENT_MARKER_HEIGHT = 40;
const STAMP_PLACEMENT_STORAGE_KEY = '@fileflow_web_stamp_position';
const STAMP_SCALE_STORAGE_KEY = '@fileflow_web_stamp_scale';
const DEFAULT_STAMP_SCALE = 1;
const MIN_STAMP_SCALE = 0.5;
const MAX_STAMP_SCALE = 2;
const STAMP_SCALE_STEP = 0.05;
const DEFAULT_FULLSCREEN_PREVIEW_ZOOM = 1;
const MIN_FULLSCREEN_PREVIEW_ZOOM = 1;
const MAX_FULLSCREEN_PREVIEW_ZOOM = 3;
const FULLSCREEN_PREVIEW_ZOOM_STEP = 0.25;
const FULLSCREEN_PREVIEW_WHEEL_STEP = 0.1;
const DEFAULT_UPLOAD_PREVIEW_ZOOM = 1;
const MIN_UPLOAD_PREVIEW_ZOOM = 1;
const MAX_UPLOAD_PREVIEW_ZOOM = 2;
const UPLOAD_PREVIEW_ZOOM_STEP = 0.25;
const FULLSCREEN_PREVIEW_MODAL_BG = 'var(--color-surface)';
const FULLSCREEN_PREVIEW_MODAL_SURFACE = 'var(--color-surface-raised)';
const FULLSCREEN_PREVIEW_MODAL_BORDER = 'var(--color-border)';
const FULLSCREEN_PREVIEW_MODAL_TEXT = 'var(--color-text-primary)';
const FULLSCREEN_PREVIEW_MODAL_MUTED = 'var(--color-text-muted)';
const FULLSCREEN_PREVIEW_MODAL_EMERALD = 'var(--color-primary)';
const FULLSCREEN_PREVIEW_MODAL_FONT =
  Platform.OS === 'web' ? ('Inter, "Segoe UI", sans-serif' as const) : undefined;
const UPLOAD_MODAL_COLOR_PRIMARY = 'var(--color-primary)';
const UPLOAD_MODAL_COLOR_SURFACE = 'var(--color-surface)';
const UPLOAD_MODAL_COLOR_SURFACE_RAISED = 'var(--color-surface-raised)';
const UPLOAD_MODAL_COLOR_BORDER = 'var(--color-border)';
const UPLOAD_MODAL_COLOR_TEXT_PRIMARY = 'var(--color-text-primary)';
const UPLOAD_MODAL_COLOR_TEXT_MUTED = 'var(--color-text-muted)';
const UPLOAD_MODAL_COLOR_ACCENT = 'var(--color-accent)';
const UPLOAD_MODAL_COLOR_BACKDROP = MODAL_BACKDROP_COLOR;
const UPLOAD_MODAL_COLOR_PANEL_BG = 'var(--color-surface)';
const UPLOAD_MODAL_COLOR_PANEL_BORDER =
  'color-mix(in srgb, var(--color-primary) 26%, var(--color-border) 74%)';
const UPLOAD_MODAL_COLOR_PANEL_FOOTER = 'var(--color-surface)';
const UPLOAD_MODAL_FAST_TRANSITION = '150ms ease';
const PDFJS_SCRIPT_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const PDFJS_SCRIPT_ATTRIBUTE = 'data-fileflow-pdfjs-loader';
const DEFAULT_STAMP_PLACEMENT: PdfStampPlacement = {
  x: 1,
  y: 1,
};

type PdfLastPagePreview = {
  previewUri: string;
  pageWidth: number;
  pageHeight: number;
};

type PdfJsViewport = {
  width: number;
  height: number;
};

type PdfJsPage = {
  getViewport: (options: { scale: number }) => PdfJsViewport;
  render: (options: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfJsViewport;
  }) => { promise: Promise<void> };
};

type PdfJsDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPage>;
  destroy?: () => Promise<void> | void;
};

type PdfJsLoadingTask<T> = {
  promise: Promise<T>;
  destroy?: () => void;
};

type PdfJsLibrary = {
  GlobalWorkerOptions: {
    workerSrc: string;
  };
  getDocument: (source: { data: ArrayBuffer }) => PdfJsLoadingTask<PdfJsDocument>;
};

type WebGlobalWithPdfJs = typeof globalThis & {
  document?: Document;
  URL?: {
    createObjectURL?: (value: Blob) => string;
    revokeObjectURL?: (value: string) => void;
  };
  pdfjsLib?: PdfJsLibrary;
};

let pdfJsLoaderPromise: Promise<PdfJsLibrary> | null = null;

const clampNumber = (value: number, min: number, max: number): number => {
  return Math.max(min, Math.min(max, value));
};

const clampUnit = (value: number): number => {
  return clampNumber(value, 0, 1);
};

const withAlpha = (color: string, alpha: number): string => {
  const normalizedAlpha = clampUnit(alpha);
  const trimmed = color.trim();

  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((value) => `${value}${value}`)
        .join('');
    }

    if (hex.length === 6) {
      const red = Number.parseInt(hex.slice(0, 2), 16);
      const green = Number.parseInt(hex.slice(2, 4), 16);
      const blue = Number.parseInt(hex.slice(4, 6), 16);
      return `rgba(${red}, ${green}, ${blue}, ${normalizedAlpha})`;
    }
  }

  const rgbMatch = trimmed.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${normalizedAlpha})`;
  }

  return trimmed;
};

const normalizeEmailKey = (value?: string | null): string => {
  return (value || '').trim().toLowerCase();
};

const buildStampPlacementStorageKey = (email?: string | null): string => {
  const normalizedEmail = normalizeEmailKey(email);
  if (!normalizedEmail) {
    return STAMP_PLACEMENT_STORAGE_KEY;
  }

  return `${STAMP_PLACEMENT_STORAGE_KEY}:${normalizedEmail}`;
};

const buildStampScaleStorageKey = (email?: string | null): string => {
  const normalizedEmail = normalizeEmailKey(email);
  if (!normalizedEmail) {
    return STAMP_SCALE_STORAGE_KEY;
  }

  return `${STAMP_SCALE_STORAGE_KEY}:${normalizedEmail}`;
};

const getWebStorage = (): WebStorageLike | null => {
  if (Platform.OS !== 'web') {
    return null;
  }

  const localStorageRef = (globalThis as { localStorage?: WebStorageLike }).localStorage;
  if (!localStorageRef?.getItem || !localStorageRef?.setItem) {
    return null;
  }

  return localStorageRef;
};

const parseStoredStampPlacement = (rawValue: string | null): PdfStampPlacement | null => {
  if (!rawValue) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawValue) as {
      x?: unknown;
      y?: unknown;
    };
    const x = Number(parsed.x);
    const y = Number(parsed.y);

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }

    return {
      x: clampUnit(x),
      y: clampUnit(y),
    };
  } catch {
    return null;
  }
};

const parseStoredStampScale = (rawValue: string | null): number | null => {
  if (!rawValue) {
    return null;
  }

  const parsedValue = Number(rawValue);
  if (!Number.isFinite(parsedValue)) {
    return null;
  }

  return clampNumber(parsedValue, MIN_STAMP_SCALE, MAX_STAMP_SCALE);
};

const PDF_SIGNING_API_BASE_URL = getPdfSigningApiBaseUrl();

const normalizePdfStampErrorMessage = (error: unknown): string => {
  const raw =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === 'string'
        ? ((error as { message: string }).message || 'Failed to upload file')
        : 'Failed to upload file';
  if (/failed to fetch|network request failed/i.test(raw)) {
    return `Cannot reach PDF signing API at ${PDF_SIGNING_API_BASE_URL}. Check the ASP.NET API URL and CORS settings.`;
  }

  return raw;
};

const isPdfAsset = (asset: DocumentPicker.DocumentPickerAsset | null): boolean => {
  if (!asset) {
    return false;
  }

  const mimeType = (asset.mimeType || '').toLowerCase();
  if (mimeType.includes('pdf')) {
    return true;
  }

  return asset.name.toLowerCase().endsWith('.pdf');
};

const loadPdfJsLibrary = async (): Promise<PdfJsLibrary> => {
  const webGlobal = globalThis as WebGlobalWithPdfJs;
  if (webGlobal.pdfjsLib) {
    webGlobal.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    return webGlobal.pdfjsLib;
  }

  const documentRef = webGlobal.document;
  if (!documentRef?.createElement || !documentRef.head?.appendChild) {
    throw new Error('Last-page preview is unavailable in this browser.');
  }

  if (!pdfJsLoaderPromise) {
    pdfJsLoaderPromise = new Promise<PdfJsLibrary>((resolve, reject) => {
      const resolveFromGlobal = () => {
        const loaded = (globalThis as WebGlobalWithPdfJs).pdfjsLib;
        if (!loaded) {
          reject(new Error('Failed to initialize last-page PDF preview renderer.'));
          return;
        }

        loaded.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        resolve(loaded);
      };

      const handleScriptError = () => {
        reject(new Error('Failed to load last-page PDF preview renderer.'));
      };

      const existingScript = documentRef.querySelector<HTMLScriptElement>(
        `script[${PDFJS_SCRIPT_ATTRIBUTE}="true"]`
      );

      if (existingScript) {
        if ((globalThis as WebGlobalWithPdfJs).pdfjsLib) {
          resolveFromGlobal();
          return;
        }

        existingScript.addEventListener('load', resolveFromGlobal, { once: true });
        existingScript.addEventListener('error', handleScriptError, { once: true });
        return;
      }

      const script = documentRef.createElement('script');
      script.setAttribute(PDFJS_SCRIPT_ATTRIBUTE, 'true');
      script.src = PDFJS_SCRIPT_URL;
      script.async = true;
      script.addEventListener('load', resolveFromGlobal, { once: true });
      script.addEventListener('error', handleScriptError, { once: true });
      documentRef.head.appendChild(script);
    });
  }

  try {
    return await pdfJsLoaderPromise;
  } catch (error) {
    pdfJsLoaderPromise = null;
    throw error;
  }
};

const readPdfAssetBytes = async (asset: DocumentPicker.DocumentPickerAsset): Promise<ArrayBuffer> => {
  const webAsset = asset as DocumentPicker.DocumentPickerAsset & { file?: File };

  if (webAsset.file) {
    return webAsset.file.arrayBuffer();
  }

  const sourceResponse = await fetch(asset.uri);
  if (!sourceResponse.ok) {
    throw new Error('Unable to read selected PDF for preview.');
  }

  return sourceResponse.arrayBuffer();
};

const canvasToObjectUrl = async (canvas: HTMLCanvasElement): Promise<string> => {
  const webGlobal = globalThis as WebGlobalWithPdfJs;
  if (!webGlobal.URL?.createObjectURL) {
    throw new Error('Last-page preview is unavailable in this browser.');
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) {
        resolve(value);
        return;
      }

      reject(new Error('Failed to render last-page PDF preview.'));
    }, 'image/png');
  });

  return webGlobal.URL.createObjectURL(blob);
};

const getImageAspectRatioFromUri = async (uri: string): Promise<number> => {
  return new Promise<number>((resolve, reject) => {
    RNImage.getSize(
      uri,
      (width, height) => {
        if (width > 0 && height > 0) {
          resolve(width / height);
          return;
        }

        reject(new Error('Invalid signature image size.'));
      },
      () => {
        reject(new Error('Unable to read signature image dimensions.'));
      }
    );
  });
};

const generateLastPdfPagePreview = async (
  asset: DocumentPicker.DocumentPickerAsset
): Promise<PdfLastPagePreview> => {
  const webGlobal = globalThis as WebGlobalWithPdfJs;
  if (!webGlobal.document?.createElement) {
    throw new Error('Last-page preview is unavailable in this browser.');
  }

  const pdfJs = await loadPdfJsLibrary();
  const pdfBytes = await readPdfAssetBytes(asset);
  const loadingTask = pdfJs.getDocument({ data: pdfBytes });
  const pdfDocument = await loadingTask.promise;

  try {
    const page = await pdfDocument.getPage(pdfDocument.numPages);
    const pageViewport = page.getViewport({ scale: 1 });
    const previewViewport = page.getViewport({ scale: 1.2 });
    const canvas = webGlobal.document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(previewViewport.width));
    canvas.height = Math.max(1, Math.round(previewViewport.height));

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Last-page preview is unavailable in this browser.');
    }

    await page.render({
      canvasContext: context,
      viewport: previewViewport,
    }).promise;

    const previewUri = await canvasToObjectUrl(canvas);

    return {
      previewUri,
      pageWidth: pageViewport.width,
      pageHeight: pageViewport.height,
    };
  } finally {
    loadingTask.destroy?.();
    await pdfDocument.destroy?.();
  }
};

const padGridData = <T,>(data: T[], columns: number): Array<T | null> => {
  if (columns <= 1 || data.length === 0) {
    return data;
  }

  const remainder = data.length % columns;
  if (remainder === 0) {
    return data;
  }

  const placeholders = Array.from({ length: columns - remainder }, () => null);
  return [...data, ...placeholders];
};

type DriveNavigation = NativeStackNavigationProp<DriveStackParamList>;
type RootNavigation = NativeStackNavigationProp<RootStackParamList>;

const isMultilineEditableTarget = (target: EventTarget | null): boolean => {
  if (!target || typeof target !== 'object') {
    return false;
  }

  const element = target as {
    tagName?: string;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };

  const tag = element.tagName?.toLowerCase();
  if (tag === 'textarea') {
    return true;
  }

  return Boolean(element.getAttribute?.('aria-multiline') === 'true' || element.closest?.('textarea'));
};

const focusWebElement = (target: unknown): void => {
  if (!target || typeof target !== 'object') {
    return;
  }

  const focusable = target as {
    focus?: () => void;
  };

  focusable.focus?.();
};

const isTargetInsideSelector = (target: EventTarget | null, selector: string): boolean => {
  if (!target || typeof target !== 'object') {
    return false;
  }

  return Boolean((target as { closest?: (value: string) => unknown }).closest?.(selector));
};

const getPointerPositionInCurrentTarget = (event: any): { x: number; y: number } | null => {
  const nativeEvent = event?.nativeEvent;
  if (!nativeEvent) {
    return null;
  }

  const currentTarget = event?.currentTarget || nativeEvent.currentTarget;
  if (
    currentTarget &&
    typeof currentTarget.getBoundingClientRect === 'function' &&
    typeof nativeEvent.clientX === 'number' &&
    typeof nativeEvent.clientY === 'number'
  ) {
    const rect = currentTarget.getBoundingClientRect();
    return {
      x: nativeEvent.clientX - rect.left,
      y: nativeEvent.clientY - rect.top,
    };
  }

  if (typeof nativeEvent.locationX === 'number' && typeof nativeEvent.locationY === 'number') {
    return {
      x: nativeEvent.locationX,
      y: nativeEvent.locationY,
    };
  }

  if (typeof nativeEvent.offsetX === 'number' && typeof nativeEvent.offsetY === 'number') {
    return {
      x: nativeEvent.offsetX,
      y: nativeEvent.offsetY,
    };
  }

  return null;
};

const UPLOAD_MODAL_IDS = {
  card: '#drive-upload-modal-card',
  nameInput: '#drive-upload-name-input',
  descriptionInput: '#drive-upload-description-input',
  stampToggle: '#drive-upload-stamp-toggle',
  cancelButton: '#drive-upload-cancel-button',
  submitButton: '#drive-upload-submit-button',
  suggestionPrefix: 'drive-upload-suggestion-',
} as const;
const STAMP_PLACEMENT_TRACK_SELECTOR = '#drive-upload-stamp-placement-track';

const WEB_NO_SELECT =
  Platform.select({
    web: {
      userSelect: 'none' as any,
      WebkitUserSelect: 'none' as any,
    } as any,
    default: {},
  }) || {};

const optionLabelByValue = <T extends string>(options: Option<T>[], value: T): string => {
  return options.find((entry) => entry.value === value)?.label || options[0].label;
};

const formatModifiedDate = (value: string): string => {
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const formatDocumentDate = (value?: string): string => {
  if (!value) {
    return '-';
  }

  const parsedDate = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  return parsedDate.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export const WebDriveScreen: React.FC<DriveScreenProps> = ({
  folderId = null,
  folderName,
  driveView = 'drive',
}) => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const canCreateFolders = canCreateArchiveFolder(user);
  const canUploadFiles = canUploadArchive(user);
  const canRenameItems = canRenameArchive(user);
  const canDeleteItems = canDeleteArchive(user);
  const canShareItems = canShareArchive(user);
  const navigation = useNavigation<DriveNavigation>();
  const rootNavigation = useNavigation<RootNavigation>();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const screenRootRef = useRef<View>(null);
  const contextMenuRequestIdRef = useRef(0);
  const lastItemPressRef = useRef<{ id: string | null; at: number }>({ id: null, at: 0 });
  const uploadObjectUrlRef = useRef<string | null>(null);
  const stampPreviewObjectUrlRef = useRef<string | null>(null);
  const stampPreviewRequestIdRef = useRef(0);
  const stampPlacementTrackRef = useRef<any>(null);
  const stampPlacementDragOffsetRef = useRef({
    x: STAMP_PLACEMENT_MARKER_WIDTH / 2,
    y: STAMP_PLACEMENT_MARKER_HEIGHT / 2,
  });
  const focusedFileIndexRef = useRef(-1);
  const selectionAnchorIndexRef = useRef<number | null>(null);
  const clipboardRef = useRef<ClipboardState | null>(null);
  const folderUploadCancelRequestedRef = useRef(false);
  const singleUploadCancelRequestedRef = useRef(false);
  const deletePulseAnim = useRef(new Animated.Value(1)).current;
  const deleteRotateAnim = useRef(new Animated.Value(0)).current;
  const uploadPulseAnim = useRef(new Animated.Value(1)).current;
  const uploadRotateAnim = useRef(new Animated.Value(0)).current;

  const uploadNameInputRef = useRef<TextInput | null>(null);
  const uploadDescriptionInputRef = useRef<TextInput | null>(null);
  const uploadStampToggleRef = useRef<View | null>(null);
  const uploadCancelButtonRef = useRef<View | null>(null);
  const uploadSubmitButtonRef = useRef<View | null>(null);
  const uploadSuggestionItemRefs = useRef<Array<View | null>>([]);
  const bacDatePickerInputRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<Item[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const loadingPulse = useRef(new Animated.Value(0)).current;

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>('all');
  const [modifiedFilter, setModifiedFilter] = useState<ModifiedFilter>('anytime');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);

  const [sortKey, setSortKey] = useState<SortKey>('modified');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [isGrid, setIsGrid] = useState(false);

  const [homeSuggestedFiles, setHomeSuggestedFiles] = useState<HomeSuggestedFileRow[]>([]);
  const [isHomeSuggestionsLoading, setIsHomeSuggestionsLoading] = useState(false);
  const [homeSuggestedFolderRowWidth, setHomeSuggestedFolderRowWidth] = useState(0);
  const [gridListWidth, setGridListWidth] = useState(0);

  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialogState>({
    visible: false,
    itemIds: [],
    title: '',
    message: '',
  });
  const [isDeletePending, setIsDeletePending] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState<DeleteOperationProgress | null>(null);
  const [renameDialogItem, setRenameDialogItem] = useState<Item | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isRenamePending, setIsRenamePending] = useState(false);

  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    visible: false,
    x: 0,
    y: 0,
    item: null,
  });

  const [showNewDialog, setShowNewDialog] = useState(false);
  const [newDialogStep, setNewDialogStep] = useState<NewDialogStep>('menu');
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderIsBidding, setNewFolderIsBidding] = useState(false);
  const [newFolderBidPrice, setNewFolderBidPrice] = useState('');
  const [pendingUploadAsset, setPendingUploadAsset] =
    useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploadName, setUploadName] = useState('New File');
  const [uploadDescription, setUploadDescription] = useState('');
  const [bacDocumentYear, setBacDocumentYear] = useState(String(new Date().getFullYear()));
  const [bacProcurementType, setBacProcurementType] = useState<ProcurementType>('Goods');
  const [bacProjectName, setBacProjectName] = useState('');
  const [availableBacProjectSuggestions, setAvailableBacProjectSuggestions] = useState<string[]>([]);
  const [showBacProjectSuggestions, setShowBacProjectSuggestions] = useState(false);
  const [bacResolutionNumber, setBacResolutionNumber] = useState('');
  const [bacSupplierContractor, setBacSupplierContractor] = useState('');
  const [availableBacSupplierSuggestions, setAvailableBacSupplierSuggestions] = useState<string[]>([]);
  const [showBacSupplierSuggestions, setShowBacSupplierSuggestions] = useState(false);
  const [bacDocumentDate, setBacDocumentDate] = useState('');
  const [uploadSuggestionActiveIndex, setUploadSuggestionActiveIndex] = useState(-1);
  const [uploadShouldStamp, setUploadShouldStamp] = useState(false);
  const [uploadStampScale, setUploadStampScale] = useState(DEFAULT_STAMP_SCALE);
  const [uploadStampPlacement, setUploadStampPlacement] = useState<PdfStampPlacement>(
    DEFAULT_STAMP_PLACEMENT
  );
  const [uploadStampPlacementTrackSize, setUploadStampPlacementTrackSize] = useState({
    width: 0,
    height: 0,
  });
  const [uploadStampPreviewUri, setUploadStampPreviewUri] = useState<string | null>(null);
  const [uploadStampPreviewPageSize, setUploadStampPreviewPageSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isUploadStampPreviewLoading, setIsUploadStampPreviewLoading] = useState(false);
  const [uploadStampPreviewError, setUploadStampPreviewError] = useState<string | null>(null);
  const [registeredSignaturePreviewUri, setRegisteredSignaturePreviewUri] = useState<string | null>(null);
  const [registeredSignatureAspectRatio, setRegisteredSignatureAspectRatio] =
    useState<number>(STAMP_MARKER_ASPECT_RATIO);
  const [isRegisteredSignatureLoading, setIsRegisteredSignatureLoading] = useState(false);
  const [registeredSignatureStatusMessage, setRegisteredSignatureStatusMessage] = useState<string | null>(
    null
  );
  const [isStampPlacementDragging, setIsStampPlacementDragging] = useState(false);
  const [isStampPlacementFullscreen, setIsStampPlacementFullscreen] = useState(false);
  const [fullscreenStampPreviewZoom, setFullscreenStampPreviewZoom] = useState(
    DEFAULT_FULLSCREEN_PREVIEW_ZOOM
  );
  const [uploadPreviewZoom, setUploadPreviewZoom] = useState(DEFAULT_UPLOAD_PREVIEW_ZOOM);
  const [isUploadDescriptionFocused, setIsUploadDescriptionFocused] = useState(false);
  const [isUploadDragActive, setIsUploadDragActive] = useState(false);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);
  const [singleUploadProgress, setSingleUploadProgress] = useState<SingleUploadProgress | null>(null);
  const [displaySingleUploadProgressPercent, setDisplaySingleUploadProgressPercent] = useState(0);
  const [isSingleUploadCancelRequested, setIsSingleUploadCancelRequested] = useState(false);
  const [folderUploadProgress, setFolderUploadProgress] = useState<FolderUploadProgress | null>(
    null
  );
  const [isFolderUploadCancelRequested, setIsFolderUploadCancelRequested] = useState(false);
  const [folderPath, setFolderPath] = useState<FolderItem[]>([]);

  const currentUserEmail = getCurrentUser().trim().toLowerCase();
  const activeDriveView = folderId ? 'drive' : driveView;
  const isHomeActive = activeDriveView === 'home';
  const showStarredOnly = activeDriveView === 'starred';
  const isDesktopGridLayout = Platform.OS === 'web' && viewportWidth >= 1024;
  const isPendingUploadPdf = isPdfAsset(pendingUploadAsset);
  const isStampToggleDisabled = Boolean(pendingUploadAsset && !isPendingUploadPdf);
  const folderUploadPercent = folderUploadProgress
    ? Math.min(
        100,
        Math.round((folderUploadProgress.completed / Math.max(folderUploadProgress.total, 1)) * 100)
      )
    : 0;
  const isFolderUploadRunning = Boolean(
    folderUploadProgress && folderUploadProgress.completed < folderUploadProgress.total
  );
  const showUploadOverlay = Boolean(folderUploadProgress || singleUploadProgress);
  const filteredBacProjectSuggestions = useMemo(() => {
    const query = bacProjectName.trim().toLowerCase();

    if (!query) {
      return availableBacProjectSuggestions;
    }

    return availableBacProjectSuggestions.filter((suggestion) => suggestion.toLowerCase().includes(query));
  }, [availableBacProjectSuggestions, bacProjectName]);
  const filteredBacSupplierSuggestions = useMemo(() => {
    const query = bacSupplierContractor.trim().toLowerCase();

    if (!query) {
      return availableBacSupplierSuggestions;
    }

    return availableBacSupplierSuggestions.filter((suggestion) => suggestion.toLowerCase().includes(query));
  }, [availableBacSupplierSuggestions, bacSupplierContractor]);
  const bacDocumentDateLabel = useMemo(() => {
    if (!bacDocumentDate) {
      return 'No date selected';
    }

    const parsedDate = new Date(`${bacDocumentDate}T00:00:00`);
    if (Number.isNaN(parsedDate.getTime())) {
      return bacDocumentDate;
    }

    return parsedDate.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }, [bacDocumentDate]);
  const uploadOverlayPercent = folderUploadProgress
    ? folderUploadPercent
    : Math.min(100, Math.max(0, Math.round(displaySingleUploadProgressPercent || 0)));
  const uploadOverlayTitle = folderUploadProgress ? 'Uploading folder...' : 'Uploading file...';
  const uploadOverlayCurrentLabel = folderUploadProgress
    ? folderUploadProgress.currentFileName
    : singleUploadProgress?.currentLabel || 'Preparing upload...';
  const uploadOverlayCanCancel = folderUploadProgress ? isFolderUploadRunning : isSubmittingNew;
  const uploadOverlayCancelRequested = folderUploadProgress
    ? isFolderUploadCancelRequested
    : isSingleUploadCancelRequested;
  const uploadOverlayMetaText = folderUploadProgress
    ? `${folderUploadProgress.completed}/${folderUploadProgress.total} files processed • ${folderUploadProgress.uploaded} uploaded${
        folderUploadProgress.failed > 0 ? ` • ${folderUploadProgress.failed} failed` : ''
      }${isFolderUploadCancelRequested ? ' • cancellation requested' : ''}`
    : `${uploadOverlayPercent}% processed${isSingleUploadCancelRequested ? ' • cancellation requested' : ''}`;

  useEffect(() => {
    if (!isLoading) {
      loadingPulse.stopAnimation();
      loadingPulse.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(loadingPulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(loadingPulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();

    return () => {
      animation.stop();
    };
  }, [isLoading, loadingPulse]);

  useEffect(() => {
    if (!singleUploadProgress) {
      setDisplaySingleUploadProgressPercent(0);
      return;
    }

    const target = Math.max(0, Math.min(100, singleUploadProgress.percent));
    const timer = setInterval(() => {
      setDisplaySingleUploadProgressPercent((current) => {
        if (Math.abs(current - target) < 1) {
          return target;
        }

        const step =
          current < target
            ? Math.max(1, (target - current) / 6)
            : -Math.max(1, (current - target) / 6);

        return Math.max(0, Math.min(100, current + step));
      });
    }, 24);

    return () => clearInterval(timer);
  }, [singleUploadProgress]);

  const beginSingleUploadProgress = useCallback((fileName: string, currentLabel: string, percent: number) => {
    setSingleUploadProgress({ percent, currentLabel, fileName });
  }, []);

  const updateSingleUploadProgressStage = useCallback((currentLabel: string, minimumPercent?: number) => {
    setSingleUploadProgress((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        currentLabel,
        percent:
          typeof minimumPercent === 'number' ? Math.max(current.percent, minimumPercent) : current.percent,
      };
    });
  }, []);

  const completeSingleUploadProgress = useCallback(
    async (currentLabel: string) => {
      setSingleUploadProgress((current) =>
        current
          ? {
              ...current,
              percent: 100,
              currentLabel,
            }
          : current
      );
      await new Promise((resolve) => setTimeout(resolve, 260));
    },
    []
  );

  const openBacDatePicker = useCallback(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const input = bacDatePickerInputRef.current;
    if (!input) {
      return;
    }

    try {
      if (typeof input.showPicker === 'function') {
        input.showPicker();
        return;
      }
    } catch {
      // Fall back to click when showPicker is unavailable.
    }

    input.click();
  }, []);

  const handleUseTodayForBacDate = useCallback(() => {
    const today = new Date();
    const formatted = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
      today.getDate()
    ).padStart(2, '0')}`;
    setBacDocumentDate(formatted);
  }, []);

  useEffect(() => {
    if (!showNewDialog || newDialogStep !== 'uploadBac') {
      setAvailableBacProjectSuggestions([]);
      setAvailableBacSupplierSuggestions([]);
      return;
    }

    const parsedYear = Number.parseInt(bacDocumentYear, 10);
    if (!Number.isFinite(parsedYear) || parsedYear < 2000 || parsedYear > 9999) {
      setAvailableBacProjectSuggestions([]);
      setAvailableBacSupplierSuggestions([]);
      return;
    }

    let cancelled = false;

    void getBacUploadSuggestions({
      documentYear: parsedYear,
      procurementType: bacProcurementType,
      projectName: bacProjectName,
    })
      .then((suggestions) => {
        if (cancelled) {
          return;
        }

        setAvailableBacProjectSuggestions(suggestions.projectNames);
        setAvailableBacSupplierSuggestions(suggestions.supplierContractors);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        setAvailableBacProjectSuggestions([]);
        setAvailableBacSupplierSuggestions([]);
      });

    return () => {
      cancelled = true;
    };
  }, [bacDocumentYear, bacProcurementType, bacProjectName, newDialogStep, showNewDialog]);

  const uploadIconRotate = uploadRotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const deleteProgressPercent = deleteProgress
    ? Math.min(100, Math.round((deleteProgress.completed / Math.max(deleteProgress.total, 1)) * 100))
    : 0;
  const deleteIconRotate = deleteRotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const pdfSigningApiBaseUrl = useMemo(() => {
    return PDF_SIGNING_API_BASE_URL.replace(/\/$/, '');
  }, []);
  const resolvePdfSigningUrl = useCallback(
    (pathOrUrl: string): string => {
      if (/^https?:\/\//i.test(pathOrUrl)) {
        return pathOrUrl;
      }

      if (pathOrUrl.startsWith('/')) {
        return `${pdfSigningApiBaseUrl}${pathOrUrl}`;
      }

      return `${pdfSigningApiBaseUrl}/${pathOrUrl}`;
    },
    [pdfSigningApiBaseUrl]
  );
  const stampPlacementStorageKey = useMemo(() => {
    return buildStampPlacementStorageKey(user?.email || currentUserEmail);
  }, [currentUserEmail, user?.email]);
  const stampScaleStorageKey = useMemo(() => {
    return buildStampScaleStorageKey(user?.email || currentUserEmail);
  }, [currentUserEmail, user?.email]);
  const signatureMarkerAspectRatio = clampNumber(registeredSignatureAspectRatio, 0.5, 8);
  const activeStampPreviewZoom = isStampPlacementFullscreen
    ? clampNumber(
        fullscreenStampPreviewZoom,
        MIN_FULLSCREEN_PREVIEW_ZOOM,
        MAX_FULLSCREEN_PREVIEW_ZOOM
      )
    : clampNumber(uploadPreviewZoom, MIN_UPLOAD_PREVIEW_ZOOM, MAX_UPLOAD_PREVIEW_ZOOM);
  const uploadStampPreviewRect = useMemo(() => {
    const trackWidth = uploadStampPlacementTrackSize.width;
    const trackHeight = uploadStampPlacementTrackSize.height;

    if (trackWidth <= 0 || trackHeight <= 0 || !uploadStampPreviewPageSize) {
      return {
        x: 0,
        y: 0,
        width: Math.max(trackWidth, 1),
        height: Math.max(trackHeight, 1),
      };
    }

    const pageAspectRatio =
      Math.max(uploadStampPreviewPageSize.width, 1) / Math.max(uploadStampPreviewPageSize.height, 1);
    const trackAspectRatio = trackWidth / trackHeight;

    if (trackAspectRatio > pageAspectRatio) {
      const renderedWidth = trackHeight * pageAspectRatio;
      return {
        x: (trackWidth - renderedWidth) / 2,
        y: 0,
        width: renderedWidth,
        height: trackHeight,
      };
    }

    const renderedHeight = trackWidth / pageAspectRatio;
    return {
      x: 0,
      y: (trackHeight - renderedHeight) / 2,
      width: trackWidth,
      height: renderedHeight,
    };
  }, [
    uploadStampPlacementTrackSize.height,
    uploadStampPlacementTrackSize.width,
    uploadStampPreviewPageSize,
  ]);
  const uploadStampPreviewContentSize = useMemo(() => {
    const trackWidth = Math.max(uploadStampPlacementTrackSize.width, 1);
    const trackHeight = Math.max(uploadStampPlacementTrackSize.height, 1);
    const scaledWidth = Math.max(uploadStampPreviewRect.width * activeStampPreviewZoom, 1);
    const scaledHeight = Math.max(uploadStampPreviewRect.height * activeStampPreviewZoom, 1);

    return {
      width: Math.max(trackWidth, scaledWidth),
      height: Math.max(trackHeight, scaledHeight),
      scaledWidth,
      scaledHeight,
    };
  }, [
    activeStampPreviewZoom,
    uploadStampPlacementTrackSize.height,
    uploadStampPlacementTrackSize.width,
    uploadStampPreviewRect.height,
    uploadStampPreviewRect.width,
  ]);
  const activeStampPreviewRect = useMemo(() => {
    return {
      x: (uploadStampPreviewContentSize.width - uploadStampPreviewContentSize.scaledWidth) / 2,
      y: (uploadStampPreviewContentSize.height - uploadStampPreviewContentSize.scaledHeight) / 2,
      width: uploadStampPreviewContentSize.scaledWidth,
      height: uploadStampPreviewContentSize.scaledHeight,
    };
  }, [
    uploadStampPreviewContentSize.height,
    uploadStampPreviewContentSize.scaledHeight,
    uploadStampPreviewContentSize.scaledWidth,
    uploadStampPreviewContentSize.width,
  ]);
  const uploadStampMarkerSize = useMemo(() => {
    const fallback = {
      width: STAMP_PLACEMENT_MARKER_WIDTH,
      height: STAMP_PLACEMENT_MARKER_HEIGHT,
    };

    if (!uploadStampPreviewPageSize) {
      return fallback;
    }

    const previewWidth = activeStampPreviewRect.width;
    const previewHeight = activeStampPreviewRect.height;
    if (previewWidth <= 0 || previewHeight <= 0) {
      return fallback;
    }

    const pageWidth = Math.max(uploadStampPreviewPageSize.width, 1);
    const baseSignatureWidth = clampNumber(pageWidth * 0.28, 96, 180);
    const maxSignatureWidth = Math.max(pageWidth - 4, 24);
    const minSignatureWidth = Math.min(48, maxSignatureWidth);
    const backendSignatureWidth = clampNumber(
      baseSignatureWidth * uploadStampScale,
      minSignatureWidth,
      maxSignatureWidth
    );
    const normalizedSignatureWidth = clampUnit(backendSignatureWidth / pageWidth);
    const maxMarkerWidth = Math.max(previewWidth - 6, 1);
    const minMarkerWidth = Math.min(56, maxMarkerWidth);
    const markerWidth = clampNumber(
      previewWidth * normalizedSignatureWidth,
      minMarkerWidth,
      maxMarkerWidth
    );

    const maxMarkerHeight = Math.max(previewHeight - 6, 1);
    const minMarkerHeight = Math.min(20, maxMarkerHeight);
    const markerHeight = clampNumber(
      markerWidth / signatureMarkerAspectRatio,
      minMarkerHeight,
      maxMarkerHeight
    );

    return {
      width: markerWidth,
      height: markerHeight,
    };
  }, [
    signatureMarkerAspectRatio,
    uploadStampScale,
    uploadStampPreviewPageSize,
    activeStampPreviewRect.height,
    activeStampPreviewRect.width,
  ]);
  const uploadStampPlacementBounds = useMemo(() => {
    const maxX = Math.max(activeStampPreviewRect.width - uploadStampMarkerSize.width, 1);
    const maxY = Math.max(activeStampPreviewRect.height - uploadStampMarkerSize.height, 1);
    return { maxX, maxY };
  }, [
    uploadStampMarkerSize.height,
    uploadStampMarkerSize.width,
    activeStampPreviewRect.height,
    activeStampPreviewRect.width,
  ]);

  const gridColumnCount = useMemo(() => {
    if (isDesktopGridLayout) {
      return DESKTOP_GRID_COLUMNS;
    }

    if (viewportWidth >= 980) {
      return 4;
    }

    if (viewportWidth >= 760) {
      return 3;
    }

    return 2;
  }, [isDesktopGridLayout, viewportWidth]);

  const homeSuggestedFolderCardWidth = useMemo(() => {
    if (!isDesktopGridLayout || homeSuggestedFolderRowWidth <= 0) {
      return DRIVE_GRID_CARD_WIDTH;
    }

    const totalGap = spacing.md * (DESKTOP_GRID_COLUMNS - 1);
    return Math.max(1, Math.floor((homeSuggestedFolderRowWidth - totalGap) / DESKTOP_GRID_COLUMNS));
  }, [homeSuggestedFolderRowWidth, isDesktopGridLayout]);

  const gridCardWidth = useMemo(() => {
    if (!isGrid || gridColumnCount <= 0 || gridListWidth <= 0) {
      return DRIVE_GRID_CARD_WIDTH;
    }

    const totalGap = spacing.md * Math.max(0, gridColumnCount - 1);
    return Math.max(160, Math.floor((gridListWidth - totalGap) / gridColumnCount));
  }, [gridColumnCount, gridListWidth, isGrid]);

  const closeStampPlacementFullscreen = useCallback(() => {
    setIsStampPlacementFullscreen(false);
    setFullscreenStampPreviewZoom(DEFAULT_FULLSCREEN_PREVIEW_ZOOM);
  }, []);

  const openStampPlacementFullscreen = useCallback(() => {
    setIsStampPlacementFullscreen(true);
    setFullscreenStampPreviewZoom(DEFAULT_FULLSCREEN_PREVIEW_ZOOM);
  }, []);

  const closeContextMenu = useCallback(() => {
    setContextMenu({ visible: false, x: 0, y: 0, item: null });
  }, []);

  const revokeUploadPreviewUrl = useCallback(() => {
    if (Platform.OS !== 'web' || !uploadObjectUrlRef.current) {
      return;
    }

    const webUrl = (globalThis as {
      URL?: {
        revokeObjectURL?: (url: string) => void;
      };
    }).URL;

    webUrl?.revokeObjectURL?.(uploadObjectUrlRef.current);
    uploadObjectUrlRef.current = null;
  }, []);

  const revokeStampPreviewUrl = useCallback(() => {
    if (Platform.OS !== 'web' || !stampPreviewObjectUrlRef.current) {
      return;
    }

    const webUrl = (globalThis as WebGlobalWithPdfJs).URL;
    webUrl?.revokeObjectURL?.(stampPreviewObjectUrlRef.current);
    stampPreviewObjectUrlRef.current = null;
  }, []);

  const applyPendingUploadAsset = useCallback((asset: DocumentPicker.DocumentPickerAsset) => {
    setPendingUploadAsset(asset);
    setUploadName((previous) => {
      if (!previous.trim() || previous.trim().toLowerCase() === 'new file') {
        return asset.name?.trim() || 'New File';
      }

      return previous;
    });
  }, []);

  useEffect(() => {
    const storage = getWebStorage();
    if (!storage) {
      return;
    }

    try {
      const storedValue = parseStoredStampPlacement(storage.getItem(stampPlacementStorageKey));
      if (storedValue) {
        setUploadStampPlacement(storedValue);
      }
    } catch {
      // Ignore storage read failures and keep default placement.
    }
  }, [stampPlacementStorageKey]);

  useEffect(() => {
    const storage = getWebStorage();
    if (!storage) {
      return;
    }

    try {
      storage.setItem(stampPlacementStorageKey, JSON.stringify(uploadStampPlacement));
    } catch {
      // Ignore storage write failures and keep in-memory placement.
    }
  }, [stampPlacementStorageKey, uploadStampPlacement]);

  useEffect(() => {
    const storage = getWebStorage();
    if (!storage) {
      return;
    }

    try {
      const storedValue = parseStoredStampScale(storage.getItem(stampScaleStorageKey));
      if (storedValue !== null) {
        setUploadStampScale(storedValue);
      }
    } catch {
      // Ignore storage read failures and keep default scale.
    }
  }, [stampScaleStorageKey]);

  useEffect(() => {
    const storage = getWebStorage();
    if (!storage) {
      return;
    }

    try {
      storage.setItem(stampScaleStorageKey, uploadStampScale.toFixed(2));
    } catch {
      // Ignore storage write failures and keep in-memory scale.
    }
  }, [stampScaleStorageKey, uploadStampScale]);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      !showNewDialog ||
      newDialogStep !== 'upload' ||
      !pendingUploadAsset ||
      !isPdfAsset(pendingUploadAsset)
    ) {
      setRegisteredSignaturePreviewUri(null);
      setRegisteredSignatureAspectRatio(STAMP_MARKER_ASPECT_RATIO);
      setIsRegisteredSignatureLoading(false);
      setRegisteredSignatureStatusMessage(null);
      return;
    }

    let isCancelled = false;
    setIsRegisteredSignatureLoading(true);
    setRegisteredSignatureStatusMessage(null);

    void (async () => {
      try {
        const pdfSigningHeaders = await getPdfSigningHeaders();
        const response = await fetch(`${pdfSigningApiBaseUrl}/api/signatures/me`, {
          method: 'GET',
          headers: pdfSigningHeaders,
        });

        let payload: SignatureStatusResponse = {
          hasSignature: false,
          signatureKey: null,
          signatureUrl: null,
        };

        try {
          payload = (await response.json()) as SignatureStatusResponse;
        } catch {
          payload = {
            hasSignature: false,
            signatureKey: null,
            signatureUrl: null,
          };
        }

        if (!response.ok) {
          throw new Error(payload.message || 'Failed to load registered signature');
        }

        if (!payload.hasSignature || !payload.signatureUrl) {
          if (isCancelled) {
            return;
          }

          setRegisteredSignaturePreviewUri(null);
          setRegisteredSignatureAspectRatio(STAMP_MARKER_ASPECT_RATIO);
          setRegisteredSignatureStatusMessage(
            'No registered signature found yet. Upload one in Settings > Signature.'
          );
          return;
        }

        const signatureUri = resolvePdfSigningUrl(payload.signatureUrl);
        let aspectRatio = STAMP_MARKER_ASPECT_RATIO;
        try {
          aspectRatio = await getImageAspectRatioFromUri(signatureUri);
        } catch {
          aspectRatio = STAMP_MARKER_ASPECT_RATIO;
        }

        if (isCancelled) {
          return;
        }

        setRegisteredSignaturePreviewUri(signatureUri);
        setRegisteredSignatureAspectRatio(clampNumber(aspectRatio, 0.5, 8));
      } catch {
        if (isCancelled) {
          return;
        }

        setRegisteredSignaturePreviewUri(null);
        setRegisteredSignatureAspectRatio(STAMP_MARKER_ASPECT_RATIO);
        setRegisteredSignatureStatusMessage(
          'Could not load your registered signature preview. Placement will still be saved.'
        );
      } finally {
        if (!isCancelled) {
          setIsRegisteredSignatureLoading(false);
        }
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [
    currentUserEmail,
    newDialogStep,
    pdfSigningApiBaseUrl,
    pendingUploadAsset,
    resolvePdfSigningUrl,
    showNewDialog,
    user?.email,
  ]);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      !showNewDialog ||
      newDialogStep !== 'upload' ||
      !pendingUploadAsset ||
      !isPdfAsset(pendingUploadAsset)
    ) {
      stampPreviewRequestIdRef.current += 1;
      setIsUploadStampPreviewLoading(false);
      setUploadStampPreviewUri(null);
      setUploadStampPreviewPageSize(null);
      setUploadStampPreviewError(null);
      revokeStampPreviewUrl();
      return;
    }

    const requestId = stampPreviewRequestIdRef.current + 1;
    stampPreviewRequestIdRef.current = requestId;
    let isCancelled = false;

    setIsUploadStampPreviewLoading(true);
    setUploadStampPreviewError(null);

    void (async () => {
      try {
        const preview = await generateLastPdfPagePreview(pendingUploadAsset);

        if (isCancelled || requestId !== stampPreviewRequestIdRef.current) {
          (globalThis as WebGlobalWithPdfJs).URL?.revokeObjectURL?.(preview.previewUri);
          return;
        }

        revokeStampPreviewUrl();
        stampPreviewObjectUrlRef.current = preview.previewUri;
        setUploadStampPreviewUri(preview.previewUri);
        setUploadStampPreviewPageSize({
          width: preview.pageWidth,
          height: preview.pageHeight,
        });
      } catch (error) {
        if (isCancelled || requestId !== stampPreviewRequestIdRef.current) {
          return;
        }

        setUploadStampPreviewUri(null);
        setUploadStampPreviewPageSize(null);
        setUploadStampPreviewError(
          error instanceof Error ? error.message : 'Failed to render the last PDF page preview.'
        );
      } finally {
        if (!isCancelled && requestId === stampPreviewRequestIdRef.current) {
          setIsUploadStampPreviewLoading(false);
        }
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [newDialogStep, pendingUploadAsset, revokeStampPreviewUrl, showNewDialog]);

  const updateUploadStampPlacementFromPoint = useCallback(
    (pointX: number, pointY: number) => {
      const relativeX = pointX - activeStampPreviewRect.x;
      const relativeY = pointY - activeStampPreviewRect.y;
      const nextX = clampUnit(
        (relativeX - stampPlacementDragOffsetRef.current.x) / uploadStampPlacementBounds.maxX
      );
      const nextY = clampUnit(
        (relativeY - stampPlacementDragOffsetRef.current.y) / uploadStampPlacementBounds.maxY
      );

      setUploadStampPlacement((previous) => {
        if (Math.abs(previous.x - nextX) < 0.0005 && Math.abs(previous.y - nextY) < 0.0005) {
          return previous;
        }

        return {
          x: nextX,
          y: nextY,
        };
      });
    },
    [
      activeStampPreviewRect.x,
      activeStampPreviewRect.y,
      uploadStampPlacementBounds.maxX,
      uploadStampPlacementBounds.maxY,
    ]
  );

  const resetUploadStampPlacement = useCallback(() => {
    setUploadStampPlacement(DEFAULT_STAMP_PLACEMENT);
  }, []);

  const adjustUploadStampScale = useCallback((delta: number) => {
    setUploadStampScale((previous) => {
      const nextValue = clampNumber(
        Math.round((previous + delta) * 100) / 100,
        MIN_STAMP_SCALE,
        MAX_STAMP_SCALE
      );

      if (Math.abs(previous - nextValue) < 0.0005) {
        return previous;
      }

      return nextValue;
    });
  }, []);

  const resetUploadStampScale = useCallback(() => {
    setUploadStampScale(DEFAULT_STAMP_SCALE);
  }, []);

  const setUploadStampScalePreset = useCallback((nextValue: number) => {
    setUploadStampScale((previous) => {
      const clampedValue = clampNumber(
        Math.round(nextValue * 100) / 100,
        MIN_STAMP_SCALE,
        MAX_STAMP_SCALE
      );

      if (Math.abs(previous - clampedValue) < 0.0005) {
        return previous;
      }

      return clampedValue;
    });
  }, []);

  const adjustUploadPreviewZoom = useCallback((delta: number) => {
    setUploadPreviewZoom((previous) => {
      const nextValue = clampNumber(
        Math.round((previous + delta) * 100) / 100,
        MIN_UPLOAD_PREVIEW_ZOOM,
        MAX_UPLOAD_PREVIEW_ZOOM
      );

      if (Math.abs(previous - nextValue) < 0.0005) {
        return previous;
      }

      return nextValue;
    });
  }, []);

  const setUploadPreviewZoomPreset = useCallback((nextValue: number) => {
    setUploadPreviewZoom((previous) => {
      const clampedValue = clampNumber(
        Math.round(nextValue * 100) / 100,
        MIN_UPLOAD_PREVIEW_ZOOM,
        MAX_UPLOAD_PREVIEW_ZOOM
      );

      if (Math.abs(previous - clampedValue) < 0.0005) {
        return previous;
      }

      return clampedValue;
    });
  }, []);

  const resetUploadPreviewZoom = useCallback(() => {
    setUploadPreviewZoom(DEFAULT_UPLOAD_PREVIEW_ZOOM);
  }, []);

  const adjustFullscreenStampPreviewZoom = useCallback((delta: number) => {
    setFullscreenStampPreviewZoom((previous) => {
      const nextValue = clampNumber(
        Math.round((previous + delta) * 100) / 100,
        MIN_FULLSCREEN_PREVIEW_ZOOM,
        MAX_FULLSCREEN_PREVIEW_ZOOM
      );

      if (Math.abs(previous - nextValue) < 0.0005) {
        return previous;
      }

      return nextValue;
    });
  }, []);

  const setFullscreenStampPreviewZoomPreset = useCallback((nextValue: number) => {
    setFullscreenStampPreviewZoom((previous) => {
      const clampedValue = clampNumber(
        Math.round(nextValue * 100) / 100,
        MIN_FULLSCREEN_PREVIEW_ZOOM,
        MAX_FULLSCREEN_PREVIEW_ZOOM
      );

      if (Math.abs(previous - clampedValue) < 0.0005) {
        return previous;
      }

      return clampedValue;
    });
  }, []);

  const resetFullscreenStampPreviewZoom = useCallback(() => {
    setFullscreenStampPreviewZoom(DEFAULT_FULLSCREEN_PREVIEW_ZOOM);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || !isStampPlacementFullscreen) {
      return;
    }

    const target = stampPlacementTrackRef.current as {
      addEventListener?: (
        type: string,
        listener: (event: WheelEvent) => void,
        options?: AddEventListenerOptions | boolean
      ) => void;
      removeEventListener?: (
        type: string,
        listener: (event: WheelEvent) => void,
        options?: EventListenerOptions | boolean
      ) => void;
    } | null;

    const webDocument = (globalThis as {
      document?: {
        addEventListener?: (
          type: string,
          listener: (event: WheelEvent) => void,
          options?: AddEventListenerOptions | boolean
        ) => void;
        removeEventListener?: (
          type: string,
          listener: (event: WheelEvent) => void,
          options?: EventListenerOptions | boolean
        ) => void;
      };
    }).document;

    const canListenOnTarget = Boolean(target?.addEventListener && target.removeEventListener);
    const canListenOnDocument = Boolean(webDocument?.addEventListener && webDocument.removeEventListener);
    const shouldListenOnTarget = canListenOnTarget;
    const shouldListenOnDocument = !canListenOnTarget && canListenOnDocument;

    if (!shouldListenOnTarget && !shouldListenOnDocument) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      if (!isTargetInsideSelector(event.target, STAMP_PLACEMENT_TRACK_SELECTOR)) {
        return;
      }

      if (!event.ctrlKey && !event.metaKey) {
        return;
      }

      event.preventDefault();

      const deltaY = Number(event.deltaY || 0);
      if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 0.0001) {
        return;
      }

      adjustFullscreenStampPreviewZoom(
        deltaY < 0 ? FULLSCREEN_PREVIEW_WHEEL_STEP : -FULLSCREEN_PREVIEW_WHEEL_STEP
      );
    };

    if (shouldListenOnTarget) {
      target!.addEventListener!('wheel', handleWheel, { passive: false });
    }

    if (shouldListenOnDocument) {
      webDocument!.addEventListener!('wheel', handleWheel, { passive: false, capture: true });
    }

    return () => {
      if (shouldListenOnTarget) {
        target!.removeEventListener?.('wheel', handleWheel);
      }

      if (shouldListenOnDocument) {
        webDocument!.removeEventListener?.('wheel', handleWheel, true);
      }
    };
  }, [adjustFullscreenStampPreviewZoom, isStampPlacementFullscreen]);

  const getStampPlacementTrackPoint = useCallback(
    (event: any): { x: number; y: number } | null => {
      const point = getPointerPositionInCurrentTarget(event);
      if (!point) {
        return null;
      }

      if (!isStampPlacementFullscreen) {
        return point;
      }

      const currentTarget = event?.currentTarget as {
        scrollLeft?: number;
        scrollTop?: number;
      };
      const scrollLeft =
        typeof currentTarget?.scrollLeft === 'number' && Number.isFinite(currentTarget.scrollLeft)
          ? currentTarget.scrollLeft
          : 0;
      const scrollTop =
        typeof currentTarget?.scrollTop === 'number' && Number.isFinite(currentTarget.scrollTop)
          ? currentTarget.scrollTop
          : 0;

      return {
        x: point.x + scrollLeft,
        y: point.y + scrollTop,
      };
    },
    [isStampPlacementFullscreen]
  );

  const handleStampPlacementTrackMouseDown = useCallback(
    (event: any) => {
      if (Platform.OS !== 'web' || isSubmittingNew) {
        return;
      }

      const point = getStampPlacementTrackPoint(event);
      if (!point) {
        return;
      }

      stampPlacementDragOffsetRef.current = {
        x: uploadStampMarkerSize.width / 2,
        y: uploadStampMarkerSize.height / 2,
      };
      updateUploadStampPlacementFromPoint(point.x, point.y);
      setIsStampPlacementDragging(true);
    },
    [
      getStampPlacementTrackPoint,
      isSubmittingNew,
      updateUploadStampPlacementFromPoint,
      uploadStampMarkerSize.height,
      uploadStampMarkerSize.width,
    ]
  );

  const handleStampPlacementMarkerMouseDown = useCallback(
    (event: any) => {
      if (Platform.OS !== 'web' || isSubmittingNew) {
        return;
      }

      event?.stopPropagation?.();

      const nativeEvent = event?.nativeEvent || {};
      const rawOffsetX =
        typeof nativeEvent.offsetX === 'number' ? nativeEvent.offsetX : uploadStampMarkerSize.width / 2;
      const rawOffsetY =
        typeof nativeEvent.offsetY === 'number' ? nativeEvent.offsetY : uploadStampMarkerSize.height / 2;

      stampPlacementDragOffsetRef.current = {
        x: clampNumber(rawOffsetX, 0, uploadStampMarkerSize.width),
        y: clampNumber(rawOffsetY, 0, uploadStampMarkerSize.height),
      };
      setIsStampPlacementDragging(true);
    },
    [isSubmittingNew, uploadStampMarkerSize.height, uploadStampMarkerSize.width]
  );

  const handleStampPlacementTrackMouseMove = useCallback(
    (event: any) => {
      if (Platform.OS !== 'web' || !isStampPlacementDragging) {
        return;
      }

      const point = getStampPlacementTrackPoint(event);
      if (!point) {
        return;
      }

      updateUploadStampPlacementFromPoint(point.x, point.y);
    },
    [getStampPlacementTrackPoint, isStampPlacementDragging, updateUploadStampPlacementFromPoint]
  );

  const stopStampPlacementDrag = useCallback(() => {
    setIsStampPlacementDragging(false);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || !isStampPlacementDragging) {
      return;
    }

    const webWindow = globalThis as {
      addEventListener?: (event: string, listener: () => void) => void;
      removeEventListener?: (event: string, listener: () => void) => void;
    };

    if (!webWindow.addEventListener || !webWindow.removeEventListener) {
      return;
    }

    webWindow.addEventListener('mouseup', stopStampPlacementDrag);

    return () => {
      webWindow.removeEventListener?.('mouseup', stopStampPlacementDrag);
    };
  }, [isStampPlacementDragging, stopStampPlacementDrag]);

  useEffect(() => {
    setOpenDropdown(null);
    setIsSelectionMode(false);
    setSelectedRowId(null);
    setSelectedRowIds(new Set());
    focusedFileIndexRef.current = -1;
    selectionAnchorIndexRef.current = null;
    closeContextMenu();
    setDeleteDialog({ visible: false, itemIds: [], title: '', message: '' });
    setRenameDialogItem(null);
    setRenameValue('');
  }, [activeDriveView, closeContextMenu]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !contextMenu.visible) {
      return;
    }

    const webDocument = (globalThis as {
      document?: {
        addEventListener?: (event: string, listener: (event: any) => void, options?: boolean) => void;
        removeEventListener?: (event: string, listener: (event: any) => void, options?: boolean) => void;
      };
    }).document;

    if (!webDocument?.addEventListener || !webDocument.removeEventListener) {
      return;
    }

    const targetIsContextMenu = (target: EventTarget | null): boolean => {
      if (!target || typeof target !== 'object') {
        return false;
      }

      return Boolean((target as { closest?: (selector: string) => unknown }).closest?.('#web-drive-context-menu'));
    };

    const handlePointerDownCapture = (event: any) => {
      if (targetIsContextMenu(event.target)) {
        return;
      }

      closeContextMenu();
    };

    const handleContextMenuCapture = (event: any) => {
      if (targetIsContextMenu(event.target)) {
        return;
      }

      closeContextMenu();
    };

    webDocument.addEventListener('mousedown', handlePointerDownCapture, true);
    webDocument.addEventListener('contextmenu', handleContextMenuCapture, true);

    return () => {
      webDocument.removeEventListener?.('mousedown', handlePointerDownCapture, true);
      webDocument.removeEventListener?.('contextmenu', handleContextMenuCapture, true);
    };
  }, [closeContextMenu, contextMenu.visible]);

  const closeNewDialog = useCallback(() => {
    if (isSubmittingNew) {
      return;
    }

    stampPreviewRequestIdRef.current += 1;
    setShowNewDialog(false);
    setNewFolderName('');
    setNewFolderIsBidding(false);
    setNewFolderBidPrice('');
    setIsUploadDragActive(false);
    revokeUploadPreviewUrl();
    revokeStampPreviewUrl();
    setPendingUploadAsset(null);
    setUploadName('New File');
    setUploadDescription('');
    setBacDocumentYear(String(new Date().getFullYear()));
    setBacProcurementType('Goods');
    setBacProjectName('');
    setAvailableBacProjectSuggestions([]);
    setShowBacProjectSuggestions(false);
    setBacResolutionNumber('');
    setBacSupplierContractor('');
    setAvailableBacSupplierSuggestions([]);
    setShowBacSupplierSuggestions(false);
    setBacDocumentDate('');
    setIsUploadDescriptionFocused(false);
    setUploadSuggestionActiveIndex(-1);
    setUploadShouldStamp(false);
    setUploadPreviewZoom(DEFAULT_UPLOAD_PREVIEW_ZOOM);
    setUploadStampPreviewUri(null);
    setUploadStampPreviewPageSize(null);
    setUploadStampPreviewError(null);
    setIsUploadStampPreviewLoading(false);
    setRegisteredSignaturePreviewUri(null);
    setRegisteredSignatureAspectRatio(STAMP_MARKER_ASPECT_RATIO);
    setIsRegisteredSignatureLoading(false);
    setRegisteredSignatureStatusMessage(null);
    setIsStampPlacementDragging(false);
    closeStampPlacementFullscreen();
  }, [
    closeStampPlacementFullscreen,
    isSubmittingNew,
    revokeStampPreviewUrl,
    revokeUploadPreviewUrl,
  ]);

  const openNewDialogAtStep = useCallback((step: NewDialogStep) => {
    stampPreviewRequestIdRef.current += 1;
    setNewDialogStep(step);
    setNewFolderName(step === 'folder' ? 'New Folder' : '');
    setNewFolderIsBidding(false);
    setNewFolderBidPrice('');
    setIsUploadDragActive(false);
    revokeUploadPreviewUrl();
    revokeStampPreviewUrl();
    setPendingUploadAsset(null);
    setUploadName(step === 'upload' ? 'New File' : '');
    setUploadDescription('');
    setBacDocumentYear(String(new Date().getFullYear()));
    setBacProcurementType('Goods');
    setBacProjectName('');
    setAvailableBacProjectSuggestions([]);
    setShowBacProjectSuggestions(false);
    setBacResolutionNumber('');
    setBacSupplierContractor('');
    setAvailableBacSupplierSuggestions([]);
    setShowBacSupplierSuggestions(false);
    setBacDocumentDate('');
    setIsUploadDescriptionFocused(false);
    setUploadSuggestionActiveIndex(-1);
    setUploadShouldStamp(false);
    setUploadPreviewZoom(DEFAULT_UPLOAD_PREVIEW_ZOOM);
    setUploadStampPreviewUri(null);
    setUploadStampPreviewPageSize(null);
    setUploadStampPreviewError(null);
    setIsUploadStampPreviewLoading(false);
    setRegisteredSignaturePreviewUri(null);
    setRegisteredSignatureAspectRatio(STAMP_MARKER_ASPECT_RATIO);
    setIsRegisteredSignatureLoading(false);
    setRegisteredSignatureStatusMessage(null);
    setIsStampPlacementDragging(false);
    closeStampPlacementFullscreen();
    setShowNewDialog(true);
  }, [closeStampPlacementFullscreen, revokeStampPreviewUrl, revokeUploadPreviewUrl]);

  useEffect(() => {
    if (!uploadShouldStamp || !pendingUploadAsset || isPdfAsset(pendingUploadAsset)) {
      return;
    }

    setUploadShouldStamp(false);
    setUploadPreviewZoom(DEFAULT_UPLOAD_PREVIEW_ZOOM);
    setIsStampPlacementDragging(false);
    closeStampPlacementFullscreen();
  }, [closeStampPlacementFullscreen, pendingUploadAsset, uploadShouldStamp]);

  useEffect(() => {
    if (
      !showNewDialog ||
      newDialogStep !== 'upload' ||
      !uploadShouldStamp ||
      !pendingUploadAsset ||
      !isPdfAsset(pendingUploadAsset)
    ) {
      closeStampPlacementFullscreen();
    }
  }, [
    closeStampPlacementFullscreen,
    newDialogStep,
    pendingUploadAsset,
    showNewDialog,
    uploadShouldStamp,
  ]);

  const openNewDialog = useCallback(() => {
    if (!canCreateFolders && !canUploadFiles) {
      showToast('This account has view-only access.', 'warning');
      return;
    }

    openNewDialogAtStep('menu');
  }, [canCreateFolders, canUploadFiles, openNewDialogAtStep, showToast]);

  const openNewFolderDialog = useCallback(() => {
    if (!canCreateFolders) {
      showToast(
        'Your account is view-only. Only admins, BAC Secretariat, and department heads can create folders.',
        'warning'
      );
      return;
    }

    openNewDialogAtStep('folder');
  }, [canCreateFolders, openNewDialogAtStep, showToast]);

  const openNewUploadDialog = useCallback(() => {
    if (!canUploadFiles) {
      showToast(
        'Your account is view-only. Only admins, BAC Secretariat, and department heads can upload files.',
        'warning'
      );
      return;
    }

    openNewDialogAtStep('uploadChoice');
  }, [canUploadFiles, openNewDialogAtStep, showToast]);

  useEffect(() => {
    return () => {
      revokeUploadPreviewUrl();
      revokeStampPreviewUrl();
    };
  }, [revokeStampPreviewUrl, revokeUploadPreviewUrl]);

  const loadHomeSuggestions = useCallback(async () => {
    if (folderId !== null) {
      setHomeSuggestedFiles([]);
      return;
    }

    setIsHomeSuggestionsLoading(true);

    try {
      const activity = await getRecentActivity();
      const seenItemIds = new Set<string>();
      const rows: HomeSuggestedFileRow[] = [];

      for (const log of activity) {
        if (!log.itemId || seenItemIds.has(log.itemId)) {
          continue;
        }

        seenItemIds.add(log.itemId);

        try {
          const item = await getAnyItemDetails(log.itemId);
          if (!isFileItem(item) || item.deletedAt) {
            continue;
          }

          const ownerEmail = (item.owner || '').trim().toLowerCase();
          if (ownerEmail !== currentUserEmail) {
            continue;
          }

          let locationLabel = 'My Drive';
          if (item.parentId) {
            try {
              const parent = await getAnyItemDetails(item.parentId);
              locationLabel = parent.name;
            } catch {
              locationLabel = 'My Drive';
            }
          }

          const actionLabel = log.action.replaceAll('_', ' ');
          const dateLabel = new Date(log.timestamp).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          });

          rows.push({
            item,
            reason: `You ${actionLabel} • ${dateLabel}`,
            locationLabel,
          });

          if (rows.length >= 10) {
            break;
          }
        } catch {
          // Ignore activity entries that no longer point to valid files.
        }
      }

      setHomeSuggestedFiles(rows);
    } catch {
      setHomeSuggestedFiles([]);
    } finally {
      setIsHomeSuggestionsLoading(false);
    }
  }, [currentUserEmail, folderId]);

  // Load items using optimized DB-side filtered query
  // When force=true, always fetch from network (used after mutations)
  // When force=false (default), use cached data if fresh (<3 minutes old)
  const loadItems = useCallback(async (options?: { force?: boolean }) => {
    const queryClient = getQueryClient();
    const forceRefresh = options?.force ?? false;

    // Check if we have fresh cached data (< 3 minutes old)
    if (!forceRefresh) {
      const cachedItems = queryClient.getQueryData<Item[]>([FOLDER_CONTENTS_QUERY_KEY, folderId]);
      const cachedPath = queryClient.getQueryData<FolderItem[]>([FOLDER_PATH_QUERY_KEY, folderId]);
      const cacheState = queryClient.getQueryState([FOLDER_CONTENTS_QUERY_KEY, folderId]);

      if (cachedItems && cacheState?.dataUpdatedAt) {
        const cacheAge = Date.now() - cacheState.dataUpdatedAt;
        if (cacheAge < DRIVE_FOLDER_CACHE_STALE_TIME_MS) {
          // Use cached data - it's still fresh
          setItems(cachedItems);
          setFolderPath(cachedPath ?? []);
          setSelectedRowId((previous) =>
            previous && cachedItems.some((item) => item.id === previous) ? previous : null
          );
          setIsLoading(false);
          setRefreshing(false);
          if (folderId === null) {
            void loadHomeSuggestions();
          }
          return;
        }
      }
    }

    try {
      // Use optimized DB-side filtered query instead of fetching all items
      const [payload, path] = await Promise.all([
        listItemsByParent(folderId),
        getFolderPathOptimized(folderId),
      ]);
      setItems(payload);
      setFolderPath(path);
      setSelectedRowId((previous) =>
        previous && payload.some((item) => item.id === previous) ? previous : null
      );

      // Update React Query cache for instant subsequent loads
      queryClient.setQueryData([FOLDER_CONTENTS_QUERY_KEY, folderId], payload);
      queryClient.setQueryData([FOLDER_PATH_QUERY_KEY, folderId], path);

      if (folderId === null) {
        void loadHomeSuggestions();
      }
    } catch {
      setFolderPath([]);
      showToast('Failed to load drive files', 'error');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [folderId, loadHomeSuggestions, showToast]);

  const folderBreadcrumbs = useMemo(() => {
    if (folderPath.length > 0) {
      return folderPath.map((folder) => ({ id: folder.id, name: folder.name }));
    }

    if (folderId) {
      return [{ id: folderId, name: folderName || 'Folder' }];
    }

    return [] as Array<{ id: string; name: string }>;
  }, [folderId, folderName, folderPath]);

  const isBacArchiveView = useMemo(
    () => folderBreadcrumbs.some((folder) => folder.name.trim().toUpperCase() === 'BAC_ARCHIVE'),
    [folderBreadcrumbs]
  );

  const handleBreadcrumbBackPress = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    navigation.replace('DriveHome', { view: 'drive' });
  }, [navigation]);

  const handleBreadcrumbRootPress = useCallback(() => {
    navigation.replace('DriveHome', { view: 'drive' });
  }, [navigation]);

  const handleBreadcrumbFolderPress = useCallback(
    (targetFolderId: string, targetFolderName: string, isCurrent: boolean) => {
      if (isCurrent) {
        return;
      }

      navigation.replace('Folder', {
        folderId: targetFolderId,
        folderName: targetFolderName,
      });
    },
    [navigation]
  );

  useFocusEffect(
    useCallback(() => {
      loadItems();
    }, [loadItems])
  );

  useEffect(() => {
    if (!isDeletePending) {
      deletePulseAnim.stopAnimation();
      deleteRotateAnim.stopAnimation();
      deletePulseAnim.setValue(1);
      deleteRotateAnim.setValue(0);
      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(deletePulseAnim, {
          toValue: 1.08,
          duration: 460,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(deletePulseAnim, {
          toValue: 1,
          duration: 460,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    const rotateLoop = Animated.loop(
      Animated.timing(deleteRotateAnim, {
        toValue: 1,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    pulseLoop.start();
    rotateLoop.start();

    return () => {
      pulseLoop.stop();
      rotateLoop.stop();
      deletePulseAnim.stopAnimation();
      deleteRotateAnim.stopAnimation();
      deletePulseAnim.setValue(1);
      deleteRotateAnim.setValue(0);
    };
  }, [deletePulseAnim, deleteRotateAnim, isDeletePending]);

  useEffect(() => {
    if (!showUploadOverlay || !uploadOverlayCanCancel) {
      uploadPulseAnim.stopAnimation();
      uploadRotateAnim.stopAnimation();
      uploadPulseAnim.setValue(1);
      uploadRotateAnim.setValue(0);
      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(uploadPulseAnim, {
          toValue: 1.08,
          duration: 420,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(uploadPulseAnim, {
          toValue: 1,
          duration: 420,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    const rotateLoop = Animated.loop(
      Animated.timing(uploadRotateAnim, {
        toValue: 1,
        duration: 1250,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    pulseLoop.start();
    rotateLoop.start();

    return () => {
      pulseLoop.stop();
      rotateLoop.stop();
      uploadPulseAnim.stopAnimation();
      uploadRotateAnim.stopAnimation();
      uploadPulseAnim.setValue(1);
      uploadRotateAnim.setValue(0);
    };
  }, [
    showUploadOverlay,
    uploadOverlayCanCancel,
    uploadPulseAnim,
    uploadRotateAnim,
  ]);

  const requestCancelFolderUpload = useCallback(() => {
    if (!isFolderUploadRunning || folderUploadCancelRequestedRef.current) {
      return;
    }

    folderUploadCancelRequestedRef.current = true;
    setIsFolderUploadCancelRequested(true);
    setFolderUploadProgress((previous) =>
      previous
        ? {
            ...previous,
            currentFileName: 'Cancelling upload...',
          }
        : previous
    );
  }, [isFolderUploadRunning]);

  const requestCancelSingleUpload = useCallback(() => {
    if (!isSubmittingNew || !singleUploadProgress || singleUploadCancelRequestedRef.current) {
      return;
    }

    singleUploadCancelRequestedRef.current = true;
    setIsSingleUploadCancelRequested(true);
    setSingleUploadProgress((previous) =>
      previous
        ? {
            ...previous,
            currentLabel: 'Cancelling upload...',
          }
        : previous
    );
  }, [isSubmittingNew, singleUploadProgress]);

  const handleFolderUpload = useCallback(() => {
    if (!canUploadFiles) {
      showToast(
        'Your account is view-only. Only admins, BAC Secretariat, and department heads can upload files.',
        'warning'
      );
      return;
    }

    if (isFolderUploadRunning) {
      showToast('A folder upload is already in progress', 'info');
      return;
    }

    if (Platform.OS !== 'web') {
      showToast('Folder upload is only available on web', 'info');
      return;
    }

    const webDocument = (globalThis as { document?: any }).document;
    if (!webDocument?.createElement) {
      showToast('Folder upload is not supported in this browser', 'warning');
      return;
    }

    const input = webDocument.createElement('input') as HTMLInputElement;
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
    input.style.display = 'none';

    const removeInput = () => {
      input.onchange = null;
      input.remove();
    };

    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (files.length === 0) {
        removeInput();
        return;
      }

      let uploadedCount = 0;
      let failedCount = 0;
      let completedCount = 0;
      let wasCancelled = false;
      const createdFolderIds = new Map<string, string | null>();
      createdFolderIds.set('', folderId);

      const ensureFolderPath = async (relativeDirectory: string): Promise<string | null> => {
        const normalizedDirectory = relativeDirectory
          .split('/')
          .map((segment) => segment.trim())
          .filter(Boolean)
          .join('/');

        if (!normalizedDirectory) {
          return folderId;
        }

        const cachedFolderId = createdFolderIds.get(normalizedDirectory);
        if (cachedFolderId !== undefined) {
          return cachedFolderId;
        }

        const pathSegments = normalizedDirectory.split('/');
        let currentPath = '';
        let currentParentId = folderId;

        for (const segment of pathSegments) {
          currentPath = currentPath ? `${currentPath}/${segment}` : segment;

          const cachedId = createdFolderIds.get(currentPath);
          if (cachedId !== undefined) {
            currentParentId = cachedId;
            continue;
          }

          const createdFolder = await createFolder(currentParentId, segment, {
            ownerEmail: user?.email || getCurrentUser(),
          });

          currentParentId = createdFolder.id;
          createdFolderIds.set(currentPath, createdFolder.id);
        }

        return currentParentId;
      };

      folderUploadCancelRequestedRef.current = false;
      setIsFolderUploadCancelRequested(false);

      setFolderUploadProgress({
        total: files.length,
        completed: 0,
        uploaded: 0,
        failed: 0,
        currentFileName: files[0]?.webkitRelativePath || files[0]?.name || 'Preparing upload...',
      });

      try {
        for (const file of files) {
          if (folderUploadCancelRequestedRef.current) {
            wasCancelled = true;
            break;
          }

          const relativeName = file.webkitRelativePath || file.name;
          const relativeSegments = relativeName.split('/').filter(Boolean);
          const fileName = relativeSegments[relativeSegments.length - 1] || file.name;
          const relativeDirectory = relativeSegments.slice(0, -1).join('/');

          setFolderUploadProgress((previous) =>
            previous
              ? {
                  ...previous,
                  currentFileName: relativeName,
                }
              : previous
          );

          try {
            const targetFolderId = await ensureFolderPath(relativeDirectory);
            await uploadFile(targetFolderId, {
              name: fileName,
              size: file.size,
              mimeType: file.type || 'application/octet-stream',
              owner: user?.email || getCurrentUser(),
            });
            uploadedCount += 1;
          } catch {
            failedCount += 1;
          }

          completedCount += 1;
          setFolderUploadProgress({
            total: files.length,
            completed: completedCount,
            uploaded: uploadedCount,
            failed: failedCount,
            currentFileName: relativeName,
          });

          if (folderUploadCancelRequestedRef.current) {
            wasCancelled = true;
            break;
          }
        }

        if (wasCancelled) {
          const skippedCount = Math.max(files.length - completedCount, 0);
          showToast(
            `Folder upload canceled (${uploadedCount} uploaded, ${failedCount} failed, ${skippedCount} skipped).`,
            'info'
          );
        } else if (uploadedCount > 0 && failedCount === 0) {
          showToast(`${uploadedCount} file${uploadedCount === 1 ? '' : 's'} uploaded`, 'success');
        } else if (uploadedCount > 0) {
          showToast(`${uploadedCount} uploaded, ${failedCount} failed`, 'warning');
        } else {
          showToast('Failed to upload selected folder', 'error');
        }

        if (uploadedCount > 0) {
          loadItems({ force: true });
        }
      } finally {
        folderUploadCancelRequestedRef.current = false;
        setIsFolderUploadCancelRequested(false);
        setFolderUploadProgress(null);
        removeInput();
      }
    };

    webDocument.body?.appendChild(input);
    input.click();
  }, [canUploadFiles, folderId, isFolderUploadRunning, loadItems, showToast, user?.email]);

  const handleDesktopNewAction = useCallback(
    (action: DesktopNewAction) => {
      switch (action) {
        case 'new_folder':
          openNewFolderDialog();
          break;
        case 'file_upload':
          openNewUploadDialog();
          break;
        case 'folder_upload':
          void handleFolderUpload();
          break;
        case 'google_docs':
        case 'google_sheets':
        case 'google_slides':
        case 'google_vids':
        case 'google_forms':
        case 'more':
          showToast('Google editor creation shortcuts are coming soon', 'info');
          break;
        case 'open_menu':
        default:
          openNewDialog();
      }
    },
    [handleFolderUpload, openNewDialog, openNewFolderDialog, openNewUploadDialog, showToast]
  );

  useFocusEffect(
    useCallback(() => {
      const pendingAction = consumeDesktopNewAction();
      if (pendingAction) {
        handleDesktopNewAction(pendingAction);
      }

      const unsubscribe = subscribeDesktopNewAction((action) => {
        handleDesktopNewAction(action);
      });

      return unsubscribe;
    }, [handleDesktopNewAction])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadItems({ force: true });
  };

  const isItemWithinModifiedRange = (item: Item, filter: ModifiedFilter): boolean => {
    if (filter === 'anytime') {
      return true;
    }

    const itemDate = new Date(item.modifiedAt);
    const now = new Date();

    if (filter === 'today') {
      return itemDate.toDateString() === now.toDateString();
    }

    const diffMs = now.getTime() - itemDate.getTime();
    const dayMs = 1000 * 60 * 60 * 24;
    const diffDays = diffMs / dayMs;

    if (filter === 'last7Days') {
      return diffDays <= 7;
    }

    if (filter === 'last30Days') {
      return diffDays <= 30;
    }

    if (filter === 'thisYear') {
      return itemDate.getFullYear() === now.getFullYear();
    }

    return true;
  };

  const filteredItems = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    const byType = items.filter((item) => {
      if (typeFilter === 'folder') {
        return item.type === 'folder';
      }

      if (typeFilter === 'file') {
        return item.type === 'file';
      }

      return true;
    });

    const byPeople = byType.filter((item) => {
      const ownerEmail = item.owner.trim().toLowerCase();

      if (peopleFilter === 'ownedByMe') {
        return ownerEmail === currentUserEmail;
      }

      if (peopleFilter === 'others') {
        return ownerEmail !== currentUserEmail;
      }

      return true;
    });

    const bySource = byPeople.filter((item) => {
      const ownerEmail = item.owner.trim().toLowerCase();

      if (sourceFilter === 'myDrive') {
        return ownerEmail === currentUserEmail;
      }

      return true;
    });

    const byModified = bySource.filter((item) => isItemWithinModifiedRange(item, modifiedFilter));

    const byStar = showStarredOnly ? byModified.filter((item) => Boolean(item.starred)) : byModified;

    const byQuery = normalizedQuery
      ? byStar.filter((item) => {
          if (item.name.toLowerCase().includes(normalizedQuery)) {
            return true;
          }

          return item.description?.toLowerCase().includes(normalizedQuery) ?? false;
        })
      : byStar;

    return [...byQuery].sort((left, right) => {
      let result = 0;

      if (sortKey === 'name') {
        result = left.name.localeCompare(right.name);
      } else if (sortKey === 'modified') {
        result = new Date(left.modifiedAt).getTime() - new Date(right.modifiedAt).getTime();
      } else {
        const leftSize = isFileItem(left) ? left.size : -1;
        const rightSize = isFileItem(right) ? right.size : -1;
        result = leftSize - rightSize;
      }

      return sortDirection === 'asc' ? result : -result;
    });
  }, [
    currentUserEmail,
    items,
    modifiedFilter,
    peopleFilter,
    searchQuery,
    sortDirection,
    sortKey,
    sourceFilter,
    showStarredOnly,
    typeFilter,
  ]);

  const suggestedFolders = useMemo(() => {
    if (folderId !== null) {
      return [] as Item[];
    }

    return items
      .filter((item) => item.type === 'folder')
      .sort(
        (left, right) =>
          new Date(right.modifiedAt).getTime() - new Date(left.modifiedAt).getTime()
      )
      .slice(0, 5);
  }, [folderId, items]);

  const filteredSuggestedFolders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return suggestedFolders;
    }

    return suggestedFolders.filter((item) => item.name.toLowerCase().includes(query));
  }, [searchQuery, suggestedFolders]);

  const filteredHomeSuggestedFiles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return homeSuggestedFiles;
    }

    return homeSuggestedFiles.filter((entry) => {
      return (
        entry.item.name.toLowerCase().includes(query) ||
        entry.reason.toLowerCase().includes(query) ||
        entry.locationLabel.toLowerCase().includes(query)
      );
    });
  }, [homeSuggestedFiles, searchQuery]);

  const paddedFilteredItems = useMemo(() => {
    if (!isGrid) {
      return filteredItems;
    }

    return padGridData(filteredItems, gridColumnCount);
  }, [filteredItems, gridColumnCount, isGrid]);

  const paddedHomeSuggestedFiles = useMemo(() => {
    if (!isGrid) {
      return filteredHomeSuggestedFiles;
    }

    return padGridData(filteredHomeSuggestedFiles, gridColumnCount);
  }, [filteredHomeSuggestedFiles, gridColumnCount, isGrid]);

  const paddedSuggestedFolders = useMemo(() => {
    if (!isDesktopGridLayout) {
      return filteredSuggestedFolders;
    }

    return padGridData(filteredSuggestedFolders, DESKTOP_GRID_COLUMNS);
  }, [filteredSuggestedFolders, isDesktopGridLayout]);

  const keyboardNavigableItems = useMemo(() => {
    if (isHomeActive) {
      return filteredHomeSuggestedFiles.map((entry) => entry.item);
    }

    return filteredItems;
  }, [filteredHomeSuggestedFiles, filteredItems, isHomeActive]);

  const uploadNameSuggestions = useMemo(() => {
    if (!showNewDialog || newDialogStep !== 'upload') {
      return [] as string[];
    }

    const normalizedQuery = uploadName.trim().toLowerCase();
    if (!normalizedQuery) {
      return [] as string[];
    }

    const names = Array.from(
      new Set(
        items
          .map((item) => item.name.trim())
          .filter((name) => {
            if (!name) {
              return false;
            }

            const normalizedName = name.toLowerCase();
            return normalizedName.includes(normalizedQuery) && normalizedName !== normalizedQuery;
          })
      )
    );

    return names.slice(0, 6);
  }, [items, newDialogStep, showNewDialog, uploadName]);

  useEffect(() => {
    setUploadSuggestionActiveIndex((previous) => {
      if (uploadNameSuggestions.length === 0) {
        return -1;
      }

      if (previous < 0 || previous >= uploadNameSuggestions.length) {
        return 0;
      }

      return previous;
    });
  }, [uploadNameSuggestions]);

  useEffect(() => {
    const availableIds = new Set(keyboardNavigableItems.map((item) => item.id));

    setSelectedRowIds((previous) => {
      if (previous.size === 0) {
        return previous;
      }

      const next = new Set(Array.from(previous).filter((id) => availableIds.has(id)));
      if (next.size === previous.size) {
        return previous;
      }

      return next;
    });

    if (selectedRowId && !availableIds.has(selectedRowId)) {
      setSelectedRowId(null);
      focusedFileIndexRef.current = -1;
      selectionAnchorIndexRef.current = null;
    }
  }, [keyboardNavigableItems, selectedRowId]);

  const selectedItemIds = useMemo(() => {
    if (selectedRowIds.size > 0) {
      return Array.from(selectedRowIds);
    }

    return selectedRowId ? [selectedRowId] : [];
  }, [selectedRowId, selectedRowIds]);

  const selectedPrimaryItem = useMemo(() => {
    if (!selectedItemIds.length) {
      return null;
    }

    const selectedSet = new Set(selectedItemIds);
    return items.find((item) => selectedSet.has(item.id)) || null;
  }, [items, selectedItemIds]);

  const selectedItemIdSet = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedItemCount = selectedItemIds.length;
  const areAllFilteredItemsSelected =
    filteredItems.length > 0 && filteredItems.every((item) => selectedItemIdSet.has(item.id));

  const clearItemSelection = useCallback(() => {
    setSelectedRowId(null);
    setSelectedRowIds(new Set());
    focusedFileIndexRef.current = -1;
    selectionAnchorIndexRef.current = null;
  }, []);

  const toggleItemSelection = useCallback(
    (item: Item) => {
      const nextSelection =
        selectedRowIds.size > 0
          ? new Set(selectedRowIds)
          : selectedRowId
            ? new Set([selectedRowId])
            : new Set<string>();

      const wasSelected = nextSelection.has(item.id);
      if (wasSelected) {
        nextSelection.delete(item.id);
      } else {
        nextSelection.add(item.id);
      }

      const nextPrimaryId = wasSelected ? Array.from(nextSelection)[0] || null : item.id;
      setSelectedRowIds(nextSelection);
      setSelectedRowId(nextPrimaryId);

      const clickedIndex = keyboardNavigableItems.findIndex((entry) => entry.id === item.id);
      if (clickedIndex >= 0) {
        focusedFileIndexRef.current = clickedIndex;
        if (selectionAnchorIndexRef.current === null) {
          selectionAnchorIndexRef.current = clickedIndex;
        }
      }

      if (nextSelection.size === 0) {
        focusedFileIndexRef.current = -1;
        selectionAnchorIndexRef.current = null;
      }
    },
    [keyboardNavigableItems, selectedRowId, selectedRowIds]
  );

  const toggleSelectionMode = useCallback(() => {
    if (isSelectionMode) {
      setIsSelectionMode(false);
      clearItemSelection();
      return;
    }

    setIsSelectionMode(true);

    if (selectedItemIds.length > 0) {
      setSelectedRowIds(new Set(selectedItemIds));
      setSelectedRowId(selectedItemIds[0] || null);
    }
  }, [clearItemSelection, isSelectionMode, selectedItemIds]);

  const selectAllFilteredItems = useCallback(() => {
    if (!filteredItems.length) {
      return;
    }

    const allIds = filteredItems.map((item) => item.id);
    setSelectedRowIds(new Set(allIds));
    setSelectedRowId(allIds[0] || null);
    focusedFileIndexRef.current = 0;
    selectionAnchorIndexRef.current = 0;
  }, [filteredItems]);

  const toggleSelectAllFilteredItems = useCallback(() => {
    if (areAllFilteredItemsSelected) {
      clearItemSelection();
      return;
    }

    selectAllFilteredItems();
  }, [areAllFilteredItemsSelected, clearItemSelection, selectAllFilteredItems]);

  const handleOpenItem = useCallback((item: Item) => {
    if (item.type === 'folder') {
      navigation.push('Folder', {
        folderId: item.id,
        folderName: item.name,
      });
      return;
    }

    rootNavigation.navigate('FilePreview', { item });
  }, [navigation, rootNavigation]);

  const runQuickDownloadForItem = useCallback((item: Item) => {
    if (!isFileItem(item)) {
      handleOpenItem(item);
      return;
    }

    const previewUri = item.previewUri?.trim();
    if (Platform.OS === 'web' && previewUri && typeof globalThis.open === 'function') {
      globalThis.open(previewUri, '_blank', 'noopener,noreferrer');
      return;
    }

    handleOpenItem(item);
  }, [handleOpenItem]);

  const selectSingleItemByIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= keyboardNavigableItems.length) {
        return;
      }

      const targetItem = keyboardNavigableItems[index];
      setSelectedRowId(targetItem.id);
      setSelectedRowIds(new Set([targetItem.id]));
      focusedFileIndexRef.current = index;
      selectionAnchorIndexRef.current = index;
    },
    [keyboardNavigableItems]
  );

  const applyRangeSelectionToIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= keyboardNavigableItems.length) {
        return;
      }

      const anchorIndex =
        selectionAnchorIndexRef.current !== null
          ? selectionAnchorIndexRef.current
          : focusedFileIndexRef.current >= 0
            ? focusedFileIndexRef.current
            : 0;

      const start = Math.max(0, Math.min(anchorIndex, index));
      const end = Math.min(keyboardNavigableItems.length - 1, Math.max(anchorIndex, index));
      const rangeIds = keyboardNavigableItems.slice(start, end + 1).map((item) => item.id);

      setSelectedRowId(keyboardNavigableItems[index].id);
      setSelectedRowIds(new Set(rangeIds));
      focusedFileIndexRef.current = index;
      selectionAnchorIndexRef.current = anchorIndex;
    },
    [keyboardNavigableItems]
  );

  const handleSelectableItemPress = useCallback(
    (item: Item, eventArg?: any) => {
      const clickedIndex = keyboardNavigableItems.findIndex((entry) => entry.id === item.id);
      const shiftPressed = Boolean(eventArg?.nativeEvent?.shiftKey || eventArg?.shiftKey);
      const togglePressed = Boolean(
        eventArg?.nativeEvent?.metaKey ||
          eventArg?.nativeEvent?.ctrlKey ||
          eventArg?.metaKey ||
          eventArg?.ctrlKey
      );

      if (isSelectionMode) {
        toggleItemSelection(item);
        return;
      }

      if (shiftPressed && clickedIndex >= 0) {
        applyRangeSelectionToIndex(clickedIndex);
      } else if (togglePressed) {
        setSelectedRowId(item.id);
        setSelectedRowIds((previous) => {
          const next = new Set(previous);
          if (next.has(item.id)) {
            next.delete(item.id);
          } else {
            next.add(item.id);
          }

          return next;
        });

        if (clickedIndex >= 0) {
          focusedFileIndexRef.current = clickedIndex;
          if (selectionAnchorIndexRef.current === null) {
            selectionAnchorIndexRef.current = clickedIndex;
          }
        }
      } else if (clickedIndex >= 0) {
        selectSingleItemByIndex(clickedIndex);
      } else {
        setSelectedRowId(item.id);
        setSelectedRowIds(new Set([item.id]));
      }

      if (Platform.OS !== 'web') {
        handleOpenItem(item);
        return;
      }

      const now = Date.now();
      const isDoubleClick =
        lastItemPressRef.current.id === item.id && now - lastItemPressRef.current.at <= 360;

      lastItemPressRef.current = { id: item.id, at: now };

      if (isDoubleClick) {
        lastItemPressRef.current = { id: null, at: 0 };
        handleOpenItem(item);
      }
    },
    [
      applyRangeSelectionToIndex,
      handleOpenItem,
      isSelectionMode,
      keyboardNavigableItems,
      selectSingleItemByIndex,
      toggleItemSelection,
    ]
  );

  const closeDeleteDialog = useCallback(() => {
    if (isDeletePending) {
      return;
    }

    setDeleteDialog({ visible: false, itemIds: [], title: '', message: '' });
  }, [isDeletePending]);

  const runDeleteForItem = useCallback(
    (item: Item) => {
      setDeleteDialog({
        visible: true,
        itemIds: [item.id],
        title: 'Move to bin?',
        message: `Move "${item.name}" to bin?`,
      });
      closeContextMenu();
    },
    [closeContextMenu]
  );

  const runDeleteForSelection = useCallback(() => {
    if (!selectedItemIds.length) {
      return;
    }

    setDeleteDialog({
      visible: true,
      itemIds: selectedItemIds,
      title: selectedItemIds.length === 1 ? 'Move selected item?' : 'Move selected items?',
      message:
        selectedItemIds.length === 1
          ? 'This item will be moved to bin.'
          : `${selectedItemIds.length} items will be moved to bin.`,
    });
    closeContextMenu();
  }, [closeContextMenu, selectedItemIds]);

  const confirmDeleteDialog = useCallback(async () => {
    if (!deleteDialog.itemIds.length || isDeletePending) {
      return;
    }

    const targetIds = [...deleteDialog.itemIds];
    const itemNameById = new Map(items.map((item) => [item.id, item.name]));

    setIsDeletePending(true);
    setDeleteDialog({ visible: false, itemIds: [], title: '', message: '' });
    setDeleteProgress({
      total: targetIds.length,
      completed: 0,
      successful: 0,
      failed: 0,
      currentItemLabel: itemNameById.get(targetIds[0]) || 'Preparing removal...',
    });

    let successCount = 0;
    let failedCount = 0;
    let completedCount = 0;
    const deletedIds: string[] = [];

    for (const id of targetIds) {
      const itemLabel = itemNameById.get(id) || 'Selected item';
      setDeleteProgress((previous) =>
        previous
          ? {
              ...previous,
              currentItemLabel: itemLabel,
            }
          : previous
      );

      try {
        await deleteItem(id);
        successCount += 1;
        deletedIds.push(id);
      } catch {
        failedCount += 1;
      }

      completedCount += 1;
      setDeleteProgress({
        total: targetIds.length,
        completed: completedCount,
        successful: successCount,
        failed: failedCount,
        currentItemLabel: itemLabel,
      });
    }

    setIsDeletePending(false);
    setDeleteProgress(null);

    if (successCount === 0) {
      showToast('Failed to move selected items to bin', 'error');
      return;
    }

    const totalFailedCount = targetIds.length - successCount;

    showToast(
      `${successCount} item${successCount === 1 ? '' : 's'} removed${
        totalFailedCount > 0 ? ` (${totalFailedCount} failed)` : ''
      }`,
      totalFailedCount > 0 ? 'warning' : 'info',
      {
        variant: 'snackbar',
        actionLabel: 'Undo',
        durationMs: 7000,
        onAction: async () => {
          let restoredCount = 0;

          for (const id of deletedIds) {
            try {
              await restoreItem(id);
              restoredCount += 1;
            } catch {
              // keep restoring what we can
            }
          }

          if (restoredCount === 0) {
            showToast('Unable to undo removal', 'warning');
            return;
          }

          showToast(
            restoredCount === deletedIds.length
              ? `${restoredCount} item${restoredCount === 1 ? '' : 's'} restored`
              : `${restoredCount} restored, ${deletedIds.length - restoredCount} failed`,
            restoredCount === deletedIds.length ? 'success' : 'warning'
          );

          await loadItems({ force: true });
        },
      }
    );

    clearItemSelection();
    closeContextMenu();
    await loadItems({ force: true });
  }, [
    clearItemSelection,
    closeContextMenu,
    deleteDialog.itemIds,
    isDeletePending,
    items,
    loadItems,
    showToast,
  ]);

  const closeRenameDialog = useCallback(() => {
    if (isRenamePending) {
      return;
    }

    setRenameDialogItem(null);
    setRenameValue('');
  }, [isRenamePending]);

  const runRenameForItem = useCallback(
    (item: Item) => {
      setRenameDialogItem(item);
      setRenameValue(item.name);
      closeContextMenu();
    },
    [closeContextMenu]
  );

  const confirmRenameDialog = useCallback(async () => {
    if (!renameDialogItem || isRenamePending) {
      return;
    }

    const nextName = renameValue.trim();
    if (!nextName) {
      showToast('Please enter a name', 'warning');
      return;
    }

    setIsRenamePending(true);

    try {
      await renameItem(renameDialogItem.id, nextName);
      showToast('Item renamed', 'success');
      setRenameDialogItem(null);
      setRenameValue('');
      closeContextMenu();
      await loadItems({ force: true });
    } catch {
      showToast('Failed to rename item', 'error');
    } finally {
      setIsRenamePending(false);
    }
  }, [closeContextMenu, isRenamePending, loadItems, renameDialogItem, renameValue, showToast]);

  const runToggleStarForItem = useCallback(
    async (item: Item) => {
      try {
        await toggleStar(item.id);
        showToast(item.starred ? 'Removed from starred' : 'Added to starred', 'success');
        closeContextMenu();
        loadItems({ force: true });
      } catch {
        showToast('Failed to update star', 'error');
      }
    },
    [closeContextMenu, loadItems, showToast]
  );

  const openShareForItem = useCallback((item: Item) => {
    setSelectedItem(item);
    setShowShareModal(true);
    closeContextMenu();
  }, [closeContextMenu]);

  const runRenameForSelection = useCallback(() => {
    if (!selectedPrimaryItem) {
      return;
    }

    runRenameForItem(selectedPrimaryItem);
  }, [runRenameForItem, selectedPrimaryItem]);

  const runOpenDetailsForSelection = useCallback(() => {
    if (!selectedPrimaryItem) {
      return;
    }

    navigation.push('ItemDetails', { item: selectedPrimaryItem });
  }, [navigation, selectedPrimaryItem]);

  const runCopySelection = useCallback(
    (mode: 'copy' | 'cut') => {
      if (!selectedItemIds.length) {
        return;
      }

      clipboardRef.current = {
        mode,
        itemIds: selectedItemIds,
      };

      showToast(
        `${selectedItemIds.length} item${selectedItemIds.length === 1 ? '' : 's'} ${
          mode === 'copy' ? 'copied' : 'cut'
        }`,
        'info'
      );
    },
    [selectedItemIds, showToast]
  );

  const runPasteClipboard = useCallback(async () => {
    const clipboard = clipboardRef.current;
    if (!clipboard || clipboard.itemIds.length === 0) {
      return;
    }

    let successCount = 0;
    let failedCount = 0;

    for (const itemId of clipboard.itemIds) {
      try {
        const sourceItem = await getAnyItemDetails(itemId);

        if (clipboard.mode === 'cut') {
          await moveItem(sourceItem.id, folderId);
          successCount += 1;
          continue;
        }

        if (isFileItem(sourceItem)) {
          await uploadFile(folderId, {
            name: sourceItem.name,
            size: sourceItem.size,
            mimeType: sourceItem.mimeType,
            owner: sourceItem.owner,
            description: sourceItem.description,
            previewUri: sourceItem.previewUri,
          });
          successCount += 1;
          continue;
        }

        await createFolder(folderId, `${sourceItem.name} copy`, {
          description: sourceItem.description,
        });
        successCount += 1;
      } catch {
        failedCount += 1;
      }
    }

    if (clipboard.mode === 'cut' && successCount > 0) {
      clipboardRef.current = null;
    }

    if (successCount === 0) {
      showToast(`Failed to ${clipboard.mode === 'cut' ? 'move' : 'paste'} items`, 'error');
      return;
    }

    showToast(
      failedCount === 0
        ? `${successCount} item${successCount === 1 ? '' : 's'} pasted`
        : `${successCount} pasted, ${failedCount} failed`,
      failedCount === 0 ? 'success' : 'warning'
    );

    await loadItems({ force: true });
  }, [folderId, loadItems, showToast]);

  const moveKeyboardSelection = useCallback(
    (direction: 'up' | 'down' | 'left' | 'right', isRange: boolean) => {
      if (!keyboardNavigableItems.length) {
        return;
      }

      const indexById = new Map(keyboardNavigableItems.map((item, index) => [item.id, index]));
      const currentIndex =
        selectedRowId && indexById.has(selectedRowId)
          ? indexById.get(selectedRowId) ?? 0
          : focusedFileIndexRef.current >= 0
            ? focusedFileIndexRef.current
            : 0;

      const delta = isGrid
        ? direction === 'left'
          ? -1
          : direction === 'right'
            ? 1
            : direction === 'up'
              ? -gridColumnCount
              : gridColumnCount
        : direction === 'up' || direction === 'left'
          ? -1
          : 1;

      const targetIndex = Math.max(
        0,
        Math.min(keyboardNavigableItems.length - 1, currentIndex + delta)
      );

      if (isRange) {
        applyRangeSelectionToIndex(targetIndex);
        return;
      }

      selectSingleItemByIndex(targetIndex);
    },
    [applyRangeSelectionToIndex, gridColumnCount, isGrid, keyboardNavigableItems, selectSingleItemByIndex, selectedRowId]
  );

  const driveShortcutMap = useMemo<ShortcutMap>(
    () => ({
      'ctrl+shift+g': () => {
        setIsGrid((previous) => !previous);
      },
      escape: () => {
        if (contextMenu.visible) {
          closeContextMenu();
        }

        setOpenDropdown(null);
      },
      arrowup: () => {
        moveKeyboardSelection('up', false);
      },
      arrowdown: () => {
        moveKeyboardSelection('down', false);
      },
      arrowleft: () => {
        moveKeyboardSelection('left', false);
      },
      arrowright: () => {
        moveKeyboardSelection('right', false);
      },
      'shift+arrowup': () => {
        moveKeyboardSelection('up', true);
      },
      'shift+arrowdown': () => {
        moveKeyboardSelection('down', true);
      },
      'shift+arrowleft': () => {
        moveKeyboardSelection('left', true);
      },
      'shift+arrowright': () => {
        moveKeyboardSelection('right', true);
      },
      enter: () => {
        if (!selectedPrimaryItem) {
          return false;
        }

        handleOpenItem(selectedPrimaryItem);
      },
      space: () => {
        if (!selectedPrimaryItem) {
          return false;
        }

        handleOpenItem(selectedPrimaryItem);
      },
      'ctrl+a': () => {
        if (!keyboardNavigableItems.length) {
          return;
        }

        const allIds = keyboardNavigableItems.map((item) => item.id);
        setSelectedRowId(allIds[0] || null);
        setSelectedRowIds(new Set(allIds));
        focusedFileIndexRef.current = 0;
        selectionAnchorIndexRef.current = 0;
      },
      'ctrl+c': () => {
        runCopySelection('copy');
      },
      'ctrl+x': () => {
        runCopySelection('cut');
      },
      'ctrl+v': () => {
        void runPasteClipboard();
      },
      delete: () => {
        void runDeleteForSelection();
      },
      backspace: () => {
        void runDeleteForSelection();
      },
      f2: () => {
        void runRenameForSelection();
      },
      'ctrl+enter': () => {
        runOpenDetailsForSelection();
      },
    }),
    [
      closeContextMenu,
      contextMenu.visible,
      handleOpenItem,
      keyboardNavigableItems,
      moveKeyboardSelection,
      runCopySelection,
      runDeleteForSelection,
      runOpenDetailsForSelection,
      runPasteClipboard,
      runRenameForSelection,
      selectedPrimaryItem,
    ]
  );

  useKeyboardShortcuts(driveShortcutMap, {
    enabled:
      Platform.OS === 'web' &&
      !showNewDialog &&
      !showShareModal &&
      !deleteDialog.visible &&
      !renameDialogItem,
    disableInEditable: true,
  });

  const openContextMenu = useCallback(
    (item: Item, eventArg?: any) => {
      const nativeEvent = eventArg?.nativeEvent ?? eventArg ?? {};
      const fallbackX = viewportWidth / 2;
      const fallbackY = viewportHeight / 2;

      const rawX = Number(
        nativeEvent?.clientX ?? nativeEvent?.pageX ?? nativeEvent?.x ?? eventArg?.clientX ?? eventArg?.pageX ?? fallbackX
      );
      const rawY = Number(
        nativeEvent?.clientY ?? nativeEvent?.pageY ?? nativeEvent?.y ?? eventArg?.clientY ?? eventArg?.pageY ?? fallbackY
      );

      const menuWidth = 216;
      const menuHeight = 248;
      const edgePadding = 8;
      const pointerOffsetX = 6;
      const pointerOffsetY = 4;

      const safeX = Number.isFinite(rawX) ? rawX : fallbackX;
      const safeY = Number.isFinite(rawY) ? rawY : fallbackY;

      const requestId = contextMenuRequestIdRef.current + 1;
      contextMenuRequestIdRef.current = requestId;

      const applyPosition = (
        containerLeft: number,
        containerTop: number,
        containerWidth: number,
        containerHeight: number
      ) => {
        if (requestId !== contextMenuRequestIdRef.current) {
          return;
        }

        const localPointerX = safeX - containerLeft;
        const localPointerY = safeY - containerTop;

        const preferredX = localPointerX + pointerOffsetX;
        const preferredY = localPointerY + pointerOffsetY;

        const shouldFlipLeft = preferredX + menuWidth + edgePadding > containerWidth;
        const shouldFlipUp = preferredY + menuHeight + edgePadding > containerHeight;

        const targetX = shouldFlipLeft
          ? localPointerX - menuWidth - pointerOffsetX
          : preferredX;
        const targetY = shouldFlipUp
          ? localPointerY - menuHeight - pointerOffsetY
          : preferredY;

        const clampedX = Math.max(
          edgePadding,
          Math.min(targetX, Math.max(edgePadding, containerWidth - menuWidth - edgePadding))
        );
        const clampedY = Math.max(
          edgePadding,
          Math.min(targetY, Math.max(edgePadding, containerHeight - menuHeight - edgePadding))
        );

        if (isSelectionMode) {
          const nextSelection = new Set(selectedItemIds);
          nextSelection.add(item.id);
          setSelectedRowIds(nextSelection);
          setSelectedRowId(item.id);
        } else {
          setSelectedRowId(item.id);
          setSelectedRowIds(new Set([item.id]));
        }

        setContextMenu({
          visible: true,
          x: clampedX,
          y: clampedY,
          item,
        });
      };

      const rootElement = screenRootRef.current as
        | (View & {
            measureInWindow?: (
              callback: (x: number, y: number, width: number, height: number) => void
            ) => void;
          })
        | null;

      if (Platform.OS === 'web' && rootElement?.measureInWindow) {
        rootElement.measureInWindow((x, y, width, height) => {
          applyPosition(
            Number.isFinite(x) ? x : 0,
            Number.isFinite(y) ? y : 0,
            Number.isFinite(width) && width > 0 ? width : viewportWidth,
            Number.isFinite(height) && height > 0 ? height : viewportHeight
          );
        });
        return;
      }

      applyPosition(0, 0, viewportWidth, viewportHeight);
    },
    [isSelectionMode, selectedItemIds, viewportHeight, viewportWidth]
  );

  const applySort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((previous) => (previous === 'asc' ? 'desc' : 'asc'));
      return;
    }

    setSortKey(key);
    setSortDirection('asc');
  };

  const handlePickUploadFile = async () => {
    setIsUploadDragActive(false);

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (result.canceled || result.assets.length === 0) {
        return;
      }

      const selectedAsset = result.assets[0];
      revokeUploadPreviewUrl();
      applyPendingUploadAsset(selectedAsset);
    } catch {
      showToast('Failed to pick file', 'error');
    }
  };

  const handleUploadDrop = useCallback(
    (event: any) => {
      event.preventDefault();
      event.stopPropagation?.();
      setIsUploadDragActive(false);

      if (isSubmittingNew) {
        return;
      }

      const transfer = event?.dataTransfer || event?.nativeEvent?.dataTransfer;
      const files = Array.from((transfer?.files || []) as ArrayLike<any>);
      if (files.length === 0) {
        return;
      }

      const droppedFile = files[0] as {
        name?: string;
        size?: number;
        type?: string;
        lastModified?: number;
      };

      if (!droppedFile.name) {
        showToast('Unsupported dropped file', 'warning');
        return;
      }

      const webUrl = (globalThis as {
        URL?: {
          createObjectURL?: (blob: any) => string;
        };
      }).URL;

      if (!webUrl?.createObjectURL) {
        showToast('Drag and drop is not supported in this browser', 'warning');
        return;
      }

      revokeUploadPreviewUrl();
      const previewUrl = webUrl.createObjectURL(files[0]);
      uploadObjectUrlRef.current = previewUrl;

      applyPendingUploadAsset({
        name: droppedFile.name,
        size: typeof droppedFile.size === 'number' ? droppedFile.size : 0,
        mimeType: droppedFile.type || 'application/octet-stream',
        uri: previewUrl,
        file: files[0],
        lastModified:
          typeof droppedFile.lastModified === 'number' ? droppedFile.lastModified : Date.now(),
      } as DocumentPicker.DocumentPickerAsset);
    },
    [applyPendingUploadAsset, isSubmittingNew, revokeUploadPreviewUrl, showToast]
  );

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) {
      showToast('Please enter a folder name', 'warning');
      return;
    }

    let folderDescription: string | undefined;
    if (newFolderIsBidding) {
      const parsedBidPrice = parsePhpBidPrice(newFolderBidPrice);
      if (parsedBidPrice === null) {
        showToast('Enter a valid bidding price greater than 0', 'warning');
        return;
      }

      folderDescription = buildFolderBiddingDescription(parsedBidPrice);
    }

    setIsSubmittingNew(true);
    try {
      await createFolder(folderId, newFolderName.trim(), {
        description: folderDescription,
      });
      showToast('Folder created', 'success');
      closeNewDialog();
      loadItems({ force: true });
    } catch {
      showToast('Failed to create folder', 'error');
    } finally {
      setIsSubmittingNew(false);
    }
  };

  const processPendingPdfWithStamp = useCallback(
    async (asset: DocumentPicker.DocumentPickerAsset): Promise<{ previewUri: string; size: number }> => {
      const fileName = asset.name || `document-${Date.now()}.pdf`;

      const formData = new FormData();
      const webAsset = asset as DocumentPicker.DocumentPickerAsset & { file?: File };

      if (Platform.OS === 'web' && webAsset.file) {
        formData.append('pdf', webAsset.file, fileName);
      } else if (Platform.OS === 'web') {
        const sourceResponse = await fetch(asset.uri);
        if (!sourceResponse.ok) {
          throw new Error('Unable to read selected PDF before stamping');
        }

        const sourceBlob = await sourceResponse.blob();
        formData.append('pdf', sourceBlob, fileName);
      } else {
        formData.append('pdf', {
          uri: asset.uri,
          name: fileName,
          type: asset.mimeType || 'application/pdf',
        } as any);
      }

      formData.append('shouldStamp', 'true');
      formData.append('stampPositionX', uploadStampPlacement.x.toFixed(4));
      formData.append('stampPositionY', uploadStampPlacement.y.toFixed(4));
      formData.append('stampScale', uploadStampScale.toFixed(2));

      const pdfSigningHeaders = await getPdfSigningHeaders();
      const response = await fetch(`${pdfSigningApiBaseUrl}/api/pdfs/process`, {
        method: 'POST',
        headers: pdfSigningHeaders,
        body: formData,
      });

      if (!response.ok) {
        let message = 'Failed to stamp PDF before upload';
        let code = '';

        try {
          const payload = (await response.json()) as { message?: string; code?: string };
          message = payload.message || message;
          code = payload.code || '';
        } catch {
          // Ignore JSON parse fallback.
        }

        if (code === 'SIGNATURE_REQUIRED') {
          throw new Error('No signature registered. Go to Settings > Signature first.');
        }

        throw new Error(message);
      }

      const processedBlob = await response.blob();
      const storedFileName = response.headers.get('x-stored-file-name')?.trim() || '';

      if (storedFileName) {
        return {
          previewUri: `${pdfSigningApiBaseUrl}/storage/signed-pdfs/${encodeURIComponent(storedFileName)}`,
          size: processedBlob.size || (typeof asset.size === 'number' ? asset.size : 0),
        };
      }

      if (Platform.OS === 'web') {
        const webUrl = (globalThis as {
          URL?: {
            createObjectURL?: (blob: any) => string;
          };
        }).URL;

        const fallbackObjectUrl = webUrl?.createObjectURL?.(processedBlob);
        if (fallbackObjectUrl) {
          revokeUploadPreviewUrl();
          uploadObjectUrlRef.current = fallbackObjectUrl;
          return {
            previewUri: fallbackObjectUrl,
            size: processedBlob.size || (typeof asset.size === 'number' ? asset.size : 0),
          };
        }
      }

      return {
        previewUri: asset.uri,
        size: processedBlob.size || (typeof asset.size === 'number' ? asset.size : 0),
      };
    },
    [
      currentUserEmail,
      pdfSigningApiBaseUrl,
      revokeUploadPreviewUrl,
      uploadStampScale,
      uploadStampPlacement.x,
      uploadStampPlacement.y,
      user?.email,
    ]
  );

  const handleUploadSelectedFile = async () => {
    if (!pendingUploadAsset) {
      showToast('Choose a file first', 'warning');
      return;
    }

    if (uploadShouldStamp && !isPdfAsset(pendingUploadAsset)) {
      showToast('Signature stamp is only available for PDF files', 'warning');
      return;
    }

    const shouldStampPdf = uploadShouldStamp && isPdfAsset(pendingUploadAsset);
    const selectedFileName = uploadName.trim() || pendingUploadAsset.name || `File-${Date.now()}`;
    const normalizedFileName =
      shouldStampPdf && !selectedFileName.toLowerCase().endsWith('.pdf')
        ? `${selectedFileName}.pdf`
        : selectedFileName;

    const resolvedDescription = uploadDescription.trim() || undefined;

    singleUploadCancelRequestedRef.current = false;
    setIsSingleUploadCancelRequested(false);
    beginSingleUploadProgress(normalizedFileName, 'Preparing upload...', 12);

    setIsSubmittingNew(true);

    let createdFileId: string | null = null;

    try {
      let resolvedPreviewUri = pendingUploadAsset.uri;
      let resolvedSize = typeof pendingUploadAsset.size === 'number' ? pendingUploadAsset.size : 0;

      if (singleUploadCancelRequestedRef.current) {
        showToast('Upload canceled.', 'info');
        return;
      }

      if (shouldStampPdf) {
        updateSingleUploadProgressStage('Stamping PDF signature...', 32);

        const stampedResult = await processPendingPdfWithStamp(pendingUploadAsset);

        if (singleUploadCancelRequestedRef.current) {
          showToast('Upload canceled.', 'info');
          return;
        }

        resolvedPreviewUri = stampedResult.previewUri;
        resolvedSize = stampedResult.size;
        updateSingleUploadProgressStage('Preparing stamped file...', 56);
      } else {
        updateSingleUploadProgressStage('Preparing file metadata...', 28);
      }

      if (singleUploadCancelRequestedRef.current) {
        showToast('Upload canceled.', 'info');
        return;
      }

      updateSingleUploadProgressStage('Uploading to drive...', 80);

      const createdFile = await uploadFile(folderId, {
        name: normalizedFileName,
        size: resolvedSize,
        mimeType: shouldStampPdf ? 'application/pdf' : pendingUploadAsset.mimeType || 'application/octet-stream',
        owner: user?.email || getCurrentUser(),
        description: resolvedDescription,
        previewUri: resolvedPreviewUri,
      });
      createdFileId = createdFile.id;

      if (singleUploadCancelRequestedRef.current) {
        updateSingleUploadProgressStage('Reverting canceled upload...', 92);

        let rollbackSucceeded = false;
        try {
          await deleteItem(createdFileId);
          rollbackSucceeded = true;
        } catch {
          rollbackSucceeded = false;
        }

        showToast(
          rollbackSucceeded
            ? 'Upload canceled.'
            : 'Upload finished before cancellation and could not be reverted.',
          rollbackSucceeded ? 'info' : 'warning'
        );
        await loadItems({ force: true });
        return;
      }

      await completeSingleUploadProgress('Finalizing upload...');

      showToast(shouldStampPdf ? 'Stamped PDF uploaded' : 'File uploaded', 'success');
      closeNewDialog();
      loadItems({ force: true });
    } catch (error: unknown) {
      showToast(normalizePdfStampErrorMessage(error), 'error');
    } finally {
      setIsSubmittingNew(false);
      singleUploadCancelRequestedRef.current = false;
      setIsSingleUploadCancelRequested(false);
      setSingleUploadProgress(null);
      setDisplaySingleUploadProgressPercent(0);
    }
  };

  const handleUploadBacDocument = async () => {
    if (!pendingUploadAsset) {
      showToast('Choose a file first', 'warning');
      return;
    }

    if (
      !bacDocumentYear.trim() ||
      !bacProjectName.trim() ||
      !bacResolutionNumber.trim() ||
      !bacSupplierContractor.trim() ||
      !bacDocumentDate.trim()
    ) {
      showToast('Complete all mandatory BAC document fields', 'warning');
      return;
    }

    const parsedYear = Number.parseInt(bacDocumentYear.trim(), 10);
    if (!Number.isFinite(parsedYear)) {
      showToast('Enter a valid year', 'warning');
      return;
    }

    setIsSubmittingNew(true);
    beginSingleUploadProgress(
      uploadName.trim() || pendingUploadAsset.name || `File-${Date.now()}`,
      'Validating BAC document...',
      12
    );

    try {
      const requestedName = uploadName.trim() || pendingUploadAsset.name || `File-${Date.now()}`;
      updateSingleUploadProgressStage('Preparing BAC archive path...', 38);
      updateSingleUploadProgressStage('Uploading BAC document...', 78);
      await uploadBacDocument({
        name: requestedName,
        size: typeof pendingUploadAsset.size === 'number' ? pendingUploadAsset.size : 0,
        mimeType: pendingUploadAsset.mimeType || 'application/octet-stream',
        owner: user?.email || getCurrentUser(),
        previewUri: pendingUploadAsset.uri,
        uploadCategory: 'bac',
        documentYear: parsedYear,
        procurementType: bacProcurementType,
        projectName: bacProjectName.trim(),
        bacResolutionNumber: bacResolutionNumber.trim(),
        supplierContractor: bacSupplierContractor.trim(),
        documentDate: bacDocumentDate.trim(),
        uploadedBy: user?.email || getCurrentUser(),
      });

      await completeSingleUploadProgress('Finalizing BAC archive...');

      showToast('BAC document uploaded to archive', 'success');
      closeNewDialog();
      loadItems({ force: true });
    } catch (error: unknown) {
      const errorMessage =
        typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message?: string }).message || 'Failed to upload BAC document')
          : 'Failed to upload BAC document';

      showToast(errorMessage, 'error');
    } finally {
      setIsSubmittingNew(false);
      setSingleUploadProgress(null);
      setDisplaySingleUploadProgressPercent(0);
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'web' || !showNewDialog) {
      return;
    }

    const webWindow = globalThis as {
      addEventListener?: (event: string, listener: (event: any) => void) => void;
      removeEventListener?: (event: string, listener: (event: any) => void) => void;
    };

    if (!webWindow.addEventListener || !webWindow.removeEventListener) {
      return;
    }

    const handleDialogKeyDown = (event: any) => {
      const key = String(event.key || '').toLowerCase();
      const inUploadModal = isTargetInsideSelector(event.target, UPLOAD_MODAL_IDS.card);

      if (key === 'escape') {
        event.preventDefault();

        if (isStampPlacementFullscreen) {
          closeStampPlacementFullscreen();
          return;
        }

        closeNewDialog();
        return;
      }

      if (!inUploadModal) {
        return;
      }

      if (newDialogStep === 'upload') {
        const inNameInput = isTargetInsideSelector(event.target, UPLOAD_MODAL_IDS.nameInput);
        const inDescriptionInput = isTargetInsideSelector(event.target, UPLOAD_MODAL_IDS.descriptionInput);
        const inStampToggle = isTargetInsideSelector(event.target, UPLOAD_MODAL_IDS.stampToggle);
        const inCancelButton = isTargetInsideSelector(event.target, UPLOAD_MODAL_IDS.cancelButton);
        const inSubmitButton = isTargetInsideSelector(event.target, UPLOAD_MODAL_IDS.submitButton);

        if (!event.altKey && !event.metaKey && !event.ctrlKey) {
          if (key === 'arrowdown' && inNameInput && uploadNameSuggestions.length > 0) {
            event.preventDefault();
            setUploadSuggestionActiveIndex((previous) => {
              if (uploadNameSuggestions.length === 0) {
                return -1;
              }

              if (previous < 0) {
                return 0;
              }

              return (previous + 1) % uploadNameSuggestions.length;
            });
            return;
          }

          if (key === 'arrowup' && inNameInput && uploadNameSuggestions.length > 0) {
            event.preventDefault();
            setUploadSuggestionActiveIndex((previous) => {
              if (uploadNameSuggestions.length === 0) {
                return -1;
              }

              if (previous < 0) {
                return uploadNameSuggestions.length - 1;
              }

              return (previous - 1 + uploadNameSuggestions.length) % uploadNameSuggestions.length;
            });
            return;
          }
        }

        if (!event.altKey && !event.metaKey && !event.ctrlKey && key === ' ' && inStampToggle) {
          event.preventDefault();
          if (!isStampToggleDisabled && !isSubmittingNew) {
            setUploadShouldStamp((previous) => !previous);
          }
          return;
        }

        if (key === 'enter' && !event.altKey && !event.metaKey && !event.ctrlKey) {
          if (inNameInput && uploadSuggestionActiveIndex >= 0) {
            event.preventDefault();
            setUploadName(uploadNameSuggestions[uploadSuggestionActiveIndex] || uploadName);
            setUploadSuggestionActiveIndex(-1);
            return;
          }

          if (inDescriptionInput || isMultilineEditableTarget(event.target)) {
            return;
          }

          event.preventDefault();

          if (inCancelButton) {
            closeNewDialog();
            return;
          }

          if (inSubmitButton || inNameInput || inStampToggle) {
            if (!isSubmittingNew) {
              void handleUploadSelectedFile();
            }
            return;
          }

          if (!isSubmittingNew) {
            void handleUploadSelectedFile();
          }
          return;
        }
      }

      if (
        key !== 'enter' ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        isSubmittingNew
      ) {
        return;
      }

      if (newDialogStep === 'folder') {
        event.preventDefault();
        void handleCreateFolder();
        return;
      }

      if (newDialogStep === 'upload') {
        if (isMultilineEditableTarget(event.target)) {
          return;
        }

        event.preventDefault();
        void handleUploadSelectedFile();
      }
    };

    webWindow.addEventListener('keydown', handleDialogKeyDown);

    return () => {
      webWindow.removeEventListener?.('keydown', handleDialogKeyDown);
    };
  }, [
    closeNewDialog,
    handleCreateFolder,
    closeStampPlacementFullscreen,
    handleUploadSelectedFile,
    isStampToggleDisabled,
    isSubmittingNew,
    isStampPlacementFullscreen,
    newDialogStep,
    showNewDialog,
    uploadName,
    uploadNameSuggestions,
    uploadSuggestionActiveIndex,
  ]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    if (!deleteDialog.visible && !renameDialogItem) {
      return;
    }

    const webWindow = globalThis as {
      addEventListener?: (event: string, listener: (event: any) => void) => void;
      removeEventListener?: (event: string, listener: (event: any) => void) => void;
    };

    if (!webWindow.addEventListener || !webWindow.removeEventListener) {
      return;
    }

    const handleModalKeyDown = (event: any) => {
      const key = String(event.key || '').toLowerCase();

      if (key === 'escape') {
        event.preventDefault();

        if (renameDialogItem) {
          closeRenameDialog();
          return;
        }

        if (deleteDialog.visible) {
          closeDeleteDialog();
        }
        return;
      }

      if (
        key === 'enter' &&
        !event.shiftKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.ctrlKey
      ) {
        event.preventDefault();

        if (renameDialogItem) {
          if (!isRenamePending) {
            void confirmRenameDialog();
          }
          return;
        }

        if (deleteDialog.visible && !isDeletePending) {
          void confirmDeleteDialog();
        }
      }
    };

    webWindow.addEventListener('keydown', handleModalKeyDown);

    return () => {
      webWindow.removeEventListener?.('keydown', handleModalKeyDown);
    };
  }, [
    closeDeleteDialog,
    closeRenameDialog,
    confirmDeleteDialog,
    confirmRenameDialog,
    deleteDialog.visible,
    isDeletePending,
    isRenamePending,
    renameDialogItem,
  ]);

  const renderDropdownChip = <T extends string>(
    id: Exclude<OpenDropdown, null>,
    options: Option<T>[],
    value: T,
    onChange: (value: T) => void
  ) => {
    const isOpen = openDropdown === id;

    return (
      <View style={[styles.filterChipWrap, isOpen && styles.filterChipWrapOpen]}>
        <Pressable
          onPress={(event: any) => {
            event?.stopPropagation?.();
            setOpenDropdown(isOpen ? null : id);
          }}
          style={[
            styles.filterChip,
            {
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface,
            },
          ]}
        >
          <Text style={[styles.filterChipText, { color: theme.colors.text }]}>
            {optionLabelByValue(options, value)}
          </Text>
          <Ionicons
            name={isOpen ? 'chevron-up' : 'chevron-down'}
            size={14}
            color={theme.colors.textSecondary}
          />
        </Pressable>

        {isOpen ? (
          <View
            style={[
              styles.filterDropdown,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            {options.map((option) => {
              const active = option.value === value;

              return (
                <Pressable
                  key={option.value}
                  onPress={(event: any) => {
                    event?.stopPropagation?.();
                    onChange(option.value);
                    setOpenDropdown(null);
                  }}
                  style={({ hovered, pressed }: any) => [
                    styles.filterDropdownItem,
                    active && { backgroundColor: theme.colors.primary + '18' },
                    hovered && { backgroundColor: theme.colors.cardHover },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterDropdownItemText,
                      {
                        color: active ? theme.colors.primary : theme.colors.text,
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };

  const renderListHeader = () => (
    <View style={[styles.tableHeader, { borderBottomColor: theme.colors.divider }]}> 
      {isSelectionMode ? (
        <Pressable onPress={toggleSelectAllFilteredItems} style={styles.headerSelectButton}>
          <Ionicons
            name={areAllFilteredItemsSelected ? 'checkbox' : 'square-outline'}
            size={18}
            color={areAllFilteredItemsSelected ? theme.colors.primary : theme.colors.textSecondary}
          />
        </Pressable>
      ) : null}

      <Pressable onPress={() => applySort('name')} style={styles.headerPressableName}>
        <Text style={[styles.headerName, { color: theme.colors.textSecondary }]}>Name</Text>
        {sortKey === 'name' ? (
          <Ionicons
            name={sortDirection === 'asc' ? 'arrow-up' : 'arrow-down'}
            size={13}
            color={theme.colors.primary}
          />
        ) : null}
      </Pressable>

      <Text style={[styles.headerOwner, { color: theme.colors.textSecondary }]}>Owner</Text>

      {isBacArchiveView ? (
        <Text style={[styles.headerDocumentDate, { color: theme.colors.textSecondary }]}>Document date</Text>
      ) : null}

      <Pressable onPress={() => applySort('modified')} style={styles.headerModifiedPressable}>
        <Text style={[styles.headerModified, { color: theme.colors.textSecondary }]}>
          {isBacArchiveView ? 'Uploaded' : 'Date modified'}
        </Text>
        {sortKey === 'modified' ? (
          <Ionicons
            name={sortDirection === 'asc' ? 'arrow-up' : 'arrow-down'}
            size={13}
            color={theme.colors.primary}
          />
        ) : null}
      </Pressable>

      <Pressable onPress={() => applySort('size')} style={styles.headerSizePressable}>
        <Text style={[styles.headerSize, { color: theme.colors.textSecondary }]}>File size</Text>
        {sortKey === 'size' ? (
          <Ionicons
            name={sortDirection === 'asc' ? 'arrow-up' : 'arrow-down'}
            size={13}
            color={theme.colors.primary}
          />
        ) : null}
      </Pressable>

      <View style={styles.headerInlineActionSpace} />
      <View style={styles.headerMenuSpace} />
    </View>
  );

  const renderTableRow = ({ item }: { item: Item | null }) => {
    if (!item) {
      return null;
    }

    const ownerEmail = item.owner.trim().toLowerCase();
    const ownerLabel = ownerEmail === currentUserEmail ? 'me' : item.owner;
    const isSelected = selectedRowId === item.id || selectedRowIds.has(item.id);
    const folderBidding = parseFolderBiddingMetadata(item.description);
    const uploadedAtLabel = formatModifiedDate(item.uploadedAt || item.modifiedAt);
    const documentDateLabel = formatDocumentDate(item.documentDate);

    const contextMenuProps =
      Platform.OS === 'web'
        ? ({
            onContextMenu: (event: any) => {
              event.preventDefault();
              openContextMenu(item, event);
            },
          } as any)
        : {};

    return (
      <Pressable
        {...contextMenuProps}
        onPress={(event) => handleSelectableItemPress(item, event)}
        style={({ pressed, hovered }: any) => [
          styles.tableRow,
          { borderBottomColor: theme.colors.divider },
          isSelected && { backgroundColor: theme.colors.primary + '14' },
          hovered && !isSelected && { backgroundColor: theme.colors.cardHover },
          pressed && { opacity: 0.86 },
        ]}
      >
        {isSelectionMode ? (
          <Pressable
            onPress={(event: any) => {
              event.stopPropagation();
              toggleItemSelection(item);
            }}
            style={styles.rowSelectButton}
          >
            <Ionicons
              name={isSelected ? 'checkbox' : 'square-outline'}
              size={18}
              color={isSelected ? theme.colors.primary : theme.colors.textSecondary}
            />
          </Pressable>
        ) : null}

        <View style={styles.colName}> 
          <FileIcon
            extension={isFileItem(item) ? item.extension : ''}
            isFolder={item.type === 'folder'}
            size={22}
          />
          <View style={styles.rowNameWrap}>
            <Text selectable={false} style={[styles.rowName, { color: theme.colors.text }]} numberOfLines={1}>
              {item.name}
            </Text>
            {folderBidding ? (
              <Text style={[styles.rowBiddingTag, { color: theme.colors.primary }]} numberOfLines={1}>
                BIDDING {formatPhpBidPrice(folderBidding.amount)}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.colOwner}> 
          <View style={[styles.ownerAvatar, { backgroundColor: theme.colors.surfaceElevated }]}> 
            <Text style={[styles.ownerAvatarText, { color: theme.colors.textSecondary }]}>
              {ownerLabel.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.rowMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
            {ownerLabel}
          </Text>
        </View>

        {isBacArchiveView ? (
          <Text style={[styles.colDocumentDate, { color: theme.colors.textSecondary }]} numberOfLines={1}>
            {item.uploadCategory === 'bac' ? documentDateLabel : '-'}
          </Text>
        ) : null}

        <Text style={[styles.colModified, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {isBacArchiveView ? uploadedAtLabel : `${formatModifiedDate(item.modifiedAt)} ${ownerLabel}`}
        </Text>

        <Text style={[styles.colSize, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {isFileItem(item) ? formatFileSize(item.size) : '-'}
        </Text>

        <View style={styles.rowInlineActions}>
          {isSelected ? (
            <>
              <Pressable
                onPress={(event: any) => {
                  event.stopPropagation();
                  runQuickDownloadForItem(item);
                }}
                style={styles.rowInlineActionButton}
              >
                <Ionicons name="download-outline" size={17} color={theme.colors.textSecondary} />
              </Pressable>

              {canRenameItems ? (
                <Pressable
                  onPress={(event: any) => {
                    event.stopPropagation();
                    void runRenameForItem(item);
                  }}
                  style={styles.rowInlineActionButton}
                >
                  <Ionicons name="create-outline" size={17} color={theme.colors.textSecondary} />
                </Pressable>
              ) : null}

              <Pressable
                onPress={(event: any) => {
                  event.stopPropagation();
                  void runToggleStarForItem(item);
                }}
                style={styles.rowInlineActionButton}
              >
                <Ionicons
                  name={item.starred ? 'star' : 'star-outline'}
                  size={17}
                  color={item.starred ? theme.colors.warning : theme.colors.textSecondary}
                />
              </Pressable>
            </>
          ) : null}
        </View>

        <Pressable
          onPress={(event: any) => {
            event.stopPropagation();
            openContextMenu(item, event);
          }}
          style={styles.rowMenuButton}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textSecondary} />
        </Pressable>
      </Pressable>
    );
  };

  const renderGridCard = ({ item }: { item: Item | null }) => {
    if (!item) {
      return <View style={[styles.gridSpacer, { width: gridCardWidth }]} />;
    }

    const ownerEmail = item.owner.trim().toLowerCase();
    const ownerLabel = ownerEmail === currentUserEmail ? 'me' : item.owner;
    const isSelected = selectedRowId === item.id || selectedRowIds.has(item.id);
    const folderBidding = parseFolderBiddingMetadata(item.description);

    const contextMenuProps =
      Platform.OS === 'web'
        ? ({
            onContextMenu: (event: any) => {
              event.preventDefault();
              openContextMenu(item, event);
            },
          } as any)
        : {};

    return (
      <Pressable
        {...contextMenuProps}
        onPress={(event) => handleSelectableItemPress(item, event)}
        style={({ pressed, hovered }: any) => [
          styles.gridCard,
          {
            width: gridCardWidth,
            flexGrow: 0,
            flexShrink: 0,
          },
          {
            borderColor: isSelected ? theme.colors.primary : theme.colors.divider,
            backgroundColor: isSelected ? theme.colors.primary + '14' : theme.colors.surface,
          },
          hovered && !isSelected && { backgroundColor: theme.colors.cardHover },
          pressed && { opacity: 0.84 },
        ]}
      >
        {isSelectionMode ? (
          <Pressable
            onPress={(event: any) => {
              event.stopPropagation();
              toggleItemSelection(item);
            }}
            style={styles.gridSelectButton}
          >
            <Ionicons
              name={isSelected ? 'checkbox' : 'square-outline'}
              size={18}
              color={isSelected ? theme.colors.primary : theme.colors.textSecondary}
            />
          </Pressable>
        ) : null}

        <FileIcon
          extension={isFileItem(item) ? item.extension : ''}
          isFolder={item.type === 'folder'}
          size={36}
        />
        <Text selectable={false} style={[styles.gridName, { color: theme.colors.text }]} numberOfLines={1}>
          {item.name}
        </Text>
        {folderBidding ? (
          <Text style={[styles.gridBiddingTag, { color: theme.colors.primary }]} numberOfLines={1}>
            BIDDING {formatPhpBidPrice(folderBidding.amount)}
          </Text>
        ) : null}
        <Text style={[styles.gridMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {ownerLabel}
        </Text>
      </Pressable>
    );
  };

  const controls = (
    <View style={styles.controlsWrap}> 
      {folderId ? (
        <View style={styles.breadcrumbRow}> 
          <Pressable onPress={handleBreadcrumbBackPress} style={styles.breadcrumbBackButton}>
            <Ionicons name="arrow-back" size={16} color={theme.colors.textSecondary} />
          </Pressable>

          <Pressable onPress={handleBreadcrumbRootPress} style={styles.breadcrumbItemPressable}>
            <Text style={[styles.breadcrumbItemText, { color: theme.colors.textSecondary }]}>My Drive</Text>
          </Pressable>

          {folderBreadcrumbs.map((folder, index) => {
            const isCurrent = index === folderBreadcrumbs.length - 1;

            return (
              <React.Fragment key={folder.id}>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textTertiary} />
                {isCurrent ? (
                  <Text
                    style={[styles.breadcrumbItemText, styles.breadcrumbItemCurrent, { color: theme.colors.text }]}
                    numberOfLines={1}
                  >
                    {folder.name}
                  </Text>
                ) : (
                  <Pressable
                    onPress={() => handleBreadcrumbFolderPress(folder.id, folder.name, isCurrent)}
                    style={styles.breadcrumbItemPressable}
                  >
                    <Text style={[styles.breadcrumbItemText, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                      {folder.name}
                    </Text>
                  </Pressable>
                )}
              </React.Fragment>
            );
          })}
        </View>
      ) : null}

      <View style={styles.controlsRow}> 
        <View style={styles.controlsLeft}> 
          {renderDropdownChip('type', TYPE_OPTIONS, typeFilter, setTypeFilter)}
          {renderDropdownChip('people', PEOPLE_OPTIONS, peopleFilter, setPeopleFilter)}
          {renderDropdownChip('modified', MODIFIED_OPTIONS, modifiedFilter, setModifiedFilter)}
          {renderDropdownChip('source', SOURCE_OPTIONS, sourceFilter, setSourceFilter)}
        </View>

        <View style={styles.controlsRight}> 
          {canDeleteItems ? (
            <Pressable
              onPress={toggleSelectionMode}
              style={[
                styles.selectionModeButton,
                {
                  borderColor: isSelectionMode ? theme.colors.primary : theme.colors.border,
                  backgroundColor: isSelectionMode ? theme.colors.primary + '1A' : theme.colors.surface,
                },
              ]}
            >
              <Ionicons
                name={isSelectionMode ? 'checkmark-done-outline' : 'checkbox-outline'}
                size={16}
                color={isSelectionMode ? theme.colors.primary : theme.colors.textSecondary}
              />
              <Text
                style={[
                  styles.selectionModeButtonText,
                  {
                    color: isSelectionMode ? theme.colors.primary : theme.colors.text,
                  },
                ]}
              >
                {isSelectionMode ? 'Done' : 'Select files'}
              </Text>
            </Pressable>
          ) : null}

          <View style={[styles.viewSwitcher, { borderColor: theme.colors.border }]}> 
            <Pressable
              onPress={() => setIsGrid(false)}
              style={[
                styles.viewSwitcherButton,
                {
                  backgroundColor: !isGrid ? theme.colors.successLight : 'transparent',
                },
              ]}
            >
              <Ionicons name="list" size={16} color={!isGrid ? theme.colors.primary : theme.colors.textSecondary} />
            </Pressable>
            <Pressable
              onPress={() => setIsGrid(true)}
              style={[
                styles.viewSwitcherButton,
                {
                  backgroundColor: isGrid ? theme.colors.successLight : 'transparent',
                },
              ]}
            >
              <Ionicons name="grid" size={16} color={isGrid ? theme.colors.primary : theme.colors.textSecondary} />
            </Pressable>
          </View>

          <Pressable style={styles.infoButton}>
            <Ionicons name="information-circle-outline" size={18} color={theme.colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      {isSelectionMode && canDeleteItems ? (
        <View
          style={[
            styles.selectionActionBar,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Text style={[styles.selectionActionMeta, { color: theme.colors.textSecondary }]}>
            {selectedItemCount} file{selectedItemCount === 1 ? '' : 's'} selected
          </Text>

          <View style={styles.selectionActionButtons}>
            <Pressable
              onPress={toggleSelectAllFilteredItems}
              style={[
                styles.selectionActionButton,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                },
              ]}
            >
              <Text style={[styles.selectionActionButtonText, { color: theme.colors.text }]}> 
                {areAllFilteredItemsSelected ? 'Unselect all' : 'Select all'}
              </Text>
            </Pressable>

            <Pressable
              onPress={clearItemSelection}
              disabled={selectedItemCount === 0}
              style={[
                styles.selectionActionButton,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  opacity: selectedItemCount === 0 ? 0.45 : 1,
                },
              ]}
            >
              <Text style={[styles.selectionActionButtonText, { color: theme.colors.textSecondary }]}>Clear</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void runDeleteForSelection();
              }}
              disabled={selectedItemCount === 0 || isDeletePending}
              style={[
                styles.selectionActionDangerButton,
                {
                  backgroundColor: theme.colors.danger,
                  opacity: selectedItemCount === 0 || isDeletePending ? 0.5 : 1,
                },
              ]}
            >
              <Ionicons name="trash-outline" size={14} color={theme.colors.textInverse} />
              <Text style={[styles.selectionActionButtonText, { color: theme.colors.textInverse }]}>Delete selected</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );

  const headerActions = folderUploadProgress ? (
    <View
      style={[
        styles.folderUploadStatusCard,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <View style={styles.folderUploadStatusHeader}>
        <View style={styles.folderUploadStatusTitleWrap}>
          <Ionicons name="cloud-upload-outline" size={14} color={theme.colors.primary} />
          <Text style={[styles.folderUploadStatusTitle, { color: theme.colors.text }]}>Folder upload</Text>
        </View>
        <View style={styles.folderUploadStatusHeaderRight}>
          <Text style={[styles.folderUploadStatusPercent, { color: theme.colors.primary }]}>
            {folderUploadPercent}%
          </Text>

          {isFolderUploadRunning ? (
            <Pressable
              onPress={requestCancelFolderUpload}
              disabled={isFolderUploadCancelRequested}
              style={[
                styles.folderUploadCancelButton,
                {
                  borderColor: theme.colors.danger,
                  backgroundColor: theme.colors.dangerLight,
                  opacity: isFolderUploadCancelRequested ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.folderUploadCancelButtonText, { color: theme.colors.danger }]}> 
                {isFolderUploadCancelRequested ? 'Cancelling...' : 'Cancel'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <Text style={[styles.folderUploadStatusCurrentFile, { color: theme.colors.textSecondary }]} numberOfLines={1}>
        {folderUploadProgress.currentFileName || 'Uploading files...'}
      </Text>

      <View style={[styles.folderUploadStatusTrack, { backgroundColor: theme.colors.surface }]}> 
        <View
          style={[
            styles.folderUploadStatusFill,
            {
              width: `${folderUploadPercent}%`,
              backgroundColor: theme.colors.primary,
            },
          ]}
        />
      </View>

      <Text style={[styles.folderUploadStatusMeta, { color: theme.colors.textSecondary }]}> 
        {folderUploadProgress.completed}/{folderUploadProgress.total} files
        {isFolderUploadCancelRequested
          ? ' • cancellation requested'
          : folderUploadProgress.failed > 0
          ? ` • ${folderUploadProgress.failed} failed`
          : isFolderUploadRunning
          ? ` • ${folderUploadProgress.uploaded} uploaded`
          : ''}
      </Text>
    </View>
  ) : undefined;

  const renderHomeSuggestedFileRow = ({ item: entry }: { item: HomeSuggestedFileRow | null }) => {
    if (!entry) {
      return null;
    }

    const file = entry.item;
    const ownerEmail = file.owner.trim().toLowerCase();
    const ownerLabel = ownerEmail === currentUserEmail ? 'me' : file.owner;
    const isSelected = selectedRowId === file.id || selectedRowIds.has(file.id);

    const contextMenuProps =
      Platform.OS === 'web'
        ? ({
            onContextMenu: (event: any) => {
              event.preventDefault();
              openContextMenu(file, event);
            },
          } as any)
        : {};

    return (
      <Pressable
        {...contextMenuProps}
        onPress={(event) => handleSelectableItemPress(file, event)}
        style={({ hovered, pressed }: any) => [
          styles.homeFileRow,
          { borderBottomColor: theme.colors.divider },
          isSelected && { backgroundColor: theme.colors.primary + '14' },
          hovered && !isSelected && { backgroundColor: theme.colors.cardHover },
          pressed && { opacity: 0.86 },
        ]}
      >
        <View style={styles.homeNameCol}> 
          <FileIcon extension={isFileItem(file) ? file.extension : ''} isFolder={false} size={20} />
          <Text selectable={false} style={[styles.homeNameText, { color: theme.colors.text }]} numberOfLines={1}>
            {file.name}
          </Text>
        </View>

        <Text style={[styles.homeReasonCol, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {entry.reason}
        </Text>

        <View style={styles.homeOwnerCol}> 
          <View style={[styles.ownerAvatar, { backgroundColor: theme.colors.surfaceElevated }]}> 
            <Text style={[styles.ownerAvatarText, { color: theme.colors.textSecondary }]}>
              {ownerLabel.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.rowMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
            {ownerLabel}
          </Text>
        </View>

        <View style={styles.homeLocationCol}> 
          <Ionicons name="folder-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={[styles.homeLocationText, { color: theme.colors.textSecondary }]} numberOfLines={1}>
            {entry.locationLabel}
          </Text>
        </View>

        <Pressable
          onPress={(event: any) => {
            event.stopPropagation();
            openContextMenu(file, event);
          }}
          style={styles.rowMenuButton}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textSecondary} />
        </Pressable>
      </Pressable>
    );
  };

  const renderHomeSuggestedGridCard = ({ item: entry }: { item: HomeSuggestedFileRow | null }) => {
    if (!entry) {
      return <View style={[styles.gridSpacer, { width: gridCardWidth }]} />;
    }

    const file = entry.item;
    const ownerEmail = file.owner.trim().toLowerCase();
    const ownerLabel = ownerEmail === currentUserEmail ? 'me' : file.owner;
    const isSelected = selectedRowId === file.id || selectedRowIds.has(file.id);

    const contextMenuProps =
      Platform.OS === 'web'
        ? ({
            onContextMenu: (event: any) => {
              event.preventDefault();
              openContextMenu(file, event);
            },
          } as any)
        : {};

    return (
      <Pressable
        {...contextMenuProps}
        onPress={(event) => handleSelectableItemPress(file, event)}
        style={({ hovered, pressed }: any) => [
          styles.gridCard,
          {
            width: gridCardWidth,
            flexGrow: 0,
            flexShrink: 0,
          },
          {
            borderColor: isSelected ? theme.colors.primary : theme.colors.divider,
            backgroundColor: isSelected ? theme.colors.primary + '14' : theme.colors.surface,
          },
          hovered && !isSelected && { backgroundColor: theme.colors.cardHover },
          pressed && { opacity: 0.84 },
        ]}
      >
        <FileIcon extension={isFileItem(file) ? file.extension : ''} isFolder={false} size={32} />
        <Text selectable={false} style={[styles.gridName, { color: theme.colors.text }]} numberOfLines={1}>
          {file.name}
        </Text>
        <Text style={[styles.gridMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {entry.reason}
        </Text>
        <Text style={[styles.gridMeta, { color: theme.colors.textSecondary }]} numberOfLines={1}>
          {ownerLabel} • {entry.locationLabel}
        </Text>
      </Pressable>
    );
  };

  const renderHomeContent = () => {
    return (
      <FlatList
        data={isGrid ? paddedHomeSuggestedFiles : filteredHomeSuggestedFiles}
        keyExtractor={(entry, index) => (entry ? entry.item.id : `home-grid-spacer-${index}`)}
        renderItem={isGrid ? renderHomeSuggestedGridCard : renderHomeSuggestedFileRow}
        numColumns={isGrid ? gridColumnCount : 1}
        key={isGrid ? 'home-grid' : 'home-list'}
        onLayout={(event) => {
          if (!isGrid) {
            return;
          }

          const measuredWidth = event.nativeEvent.layout.width;
          if (measuredWidth > 0 && Math.abs(measuredWidth - gridListWidth) > 1) {
            setGridListWidth(measuredWidth);
          }
        }}
        columnWrapperStyle={isGrid ? styles.gridRow : undefined}
        contentContainerStyle={[
          styles.homeFileTableContent,
          filteredHomeSuggestedFiles.length === 0 && !isHomeSuggestionsLoading && styles.emptyContent,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
          />
        }
        ListHeaderComponent={
          <>
            <View style={styles.homeHero}> 
              <Text style={[styles.homeHeroTitle, { color: theme.colors.text }]}>Welcome to Drive</Text>
            </View>

            <View style={styles.homeSection}> 
              <View style={styles.homeSectionTitleRow}> 
                <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
                <Text style={[styles.homeSectionTitle, { color: theme.colors.text }]}>Suggested folders</Text>
              </View>

              <View
                style={styles.homeFolderRow}
                onLayout={(event) => {
                  const measuredWidth = event.nativeEvent.layout.width;
                  if (
                    measuredWidth > 0 &&
                    Math.abs(measuredWidth - homeSuggestedFolderRowWidth) > 1
                  ) {
                    setHomeSuggestedFolderRowWidth(measuredWidth);
                  }
                }}
              > 
                {paddedSuggestedFolders.map((folder, index) => {
                  if (!folder) {
                    return (
                      <View
                        key={`home-folder-spacer-${index}`}
                        style={[styles.homeFolderSpacer, { width: homeSuggestedFolderCardWidth }]}
                      />
                    );
                  }

                  const isSelected = selectedRowId === folder.id || selectedRowIds.has(folder.id);

                  return (
                    <Pressable
                      key={folder.id}
                      onPress={(event) => handleSelectableItemPress(folder, event)}
                      style={({ hovered, pressed }: any) => [
                        styles.homeFolderCard,
                        {
                          width: homeSuggestedFolderCardWidth,
                        },
                        {
                          backgroundColor: isSelected
                            ? theme.colors.primary + '14'
                            : theme.colors.surfaceElevated,
                        },
                        hovered && { backgroundColor: theme.colors.cardHover },
                        pressed && { opacity: 0.84 },
                      ]}
                    >
                      <FileIcon extension="" isFolder size={20} />
                      <View style={styles.homeFolderMeta}> 
                        <Text selectable={false} style={[styles.homeFolderName, { color: theme.colors.text }]} numberOfLines={1}>
                          {folder.name}
                        </Text>
                        <Text style={[styles.homeFolderLocation, { color: theme.colors.textSecondary }]}> 
                          in My Drive
                        </Text>
                      </View>
                      <Ionicons name="ellipsis-vertical" size={16} color={theme.colors.textSecondary} />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.homeSection}> 
              <View style={styles.homeSectionHeader}> 
                <View style={styles.homeSectionTitleRow}> 
                  <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
                  <Text style={[styles.homeSectionTitle, { color: theme.colors.text }]}>Suggested files</Text>
                </View>

                <View style={[styles.viewSwitcher, { borderColor: theme.colors.border }]}> 
                  <Pressable
                    onPress={() => setIsGrid(false)}
                    style={[
                      styles.viewSwitcherButton,
                      {
                        backgroundColor: !isGrid ? theme.colors.successLight : 'transparent',
                      },
                    ]}
                  >
                    <Ionicons name="list" size={16} color={!isGrid ? theme.colors.primary : theme.colors.textSecondary} />
                  </Pressable>
                  <Pressable
                    onPress={() => setIsGrid(true)}
                    style={[
                      styles.viewSwitcherButton,
                      {
                        backgroundColor: isGrid ? theme.colors.successLight : 'transparent',
                      },
                    ]}
                  >
                    <Ionicons name="grid" size={16} color={isGrid ? theme.colors.primary : theme.colors.textSecondary} />
                  </Pressable>
                </View>
              </View>

              {!isGrid ? (
                <View style={[styles.homeFileHeader, { borderBottomColor: theme.colors.divider }]}> 
                  <Text style={[styles.homeNameHeader, { color: theme.colors.textSecondary }]}>Name</Text>
                  <Text style={[styles.homeReasonHeader, { color: theme.colors.textSecondary }]}>Reason suggested</Text>
                  <Text style={[styles.homeOwnerHeader, { color: theme.colors.textSecondary }]}>Owner</Text>
                  <Text style={[styles.homeLocationHeader, { color: theme.colors.textSecondary }]}>Location</Text>
                  <View style={styles.headerMenuSpace} />
                </View>
              ) : null}
            </View>
          </>
        }
        ListEmptyComponent={
          isHomeSuggestionsLoading ? (
            <View style={styles.loadingWrap}> 
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[styles.loadingText, { color: theme.colors.textSecondary }]}>Loading suggestions...</Text>
            </View>
          ) : (
            <View style={styles.emptyWrap}> 
              <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No suggestions available</Text>
              <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Interact with files to improve suggestions</Text>
            </View>
          )
        }
      />
    );
  };

  const renderStampPlacementTrack = (height: number) => {
    const isLightPreviewModal = isStampPlacementFullscreen;
    const canvasWidth = Math.max(uploadStampPreviewContentSize.width, 1);
    const canvasHeight = Math.max(uploadStampPreviewContentSize.height, 1);
    const markerLeft = activeStampPreviewRect.x + uploadStampPlacement.x * uploadStampPlacementBounds.maxX;
    const markerTop = activeStampPreviewRect.y + uploadStampPlacement.y * uploadStampPlacementBounds.maxY;
    const markerCenterX = markerLeft + uploadStampMarkerSize.width / 2;
    const dragTooltipWidth = 128;
    const dragTooltipLeft = clampNumber(
      markerCenterX - dragTooltipWidth / 2,
      10,
      Math.max(canvasWidth - dragTooltipWidth - 10, 10)
    );
    const dragTooltipTop = Math.max(markerTop - 34, 8);

    const checkerboardPatternStyle =
      Platform.OS === 'web'
        ? ({
            backgroundColor: isLightPreviewModal
              ? 'color-mix(in srgb, var(--color-surface-raised) 80%, var(--color-primary) 20%)'
              : 'color-mix(in srgb, var(--color-surface-raised) 92%, var(--color-primary) 8%)',
            backgroundImage:
              isLightPreviewModal
                ? 'linear-gradient(45deg, color-mix(in srgb, var(--color-surface-raised) 72%, var(--color-primary) 28%) 25%, transparent 25%), linear-gradient(-45deg, color-mix(in srgb, var(--color-surface-raised) 72%, var(--color-primary) 28%) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, color-mix(in srgb, var(--color-surface-raised) 72%, var(--color-primary) 28%) 75%), linear-gradient(-45deg, transparent 75%, color-mix(in srgb, var(--color-surface-raised) 72%, var(--color-primary) 28%) 75%)'
                : 'linear-gradient(45deg, color-mix(in srgb, var(--color-surface-raised) 78%, var(--color-primary) 22%) 25%, transparent 25%), linear-gradient(-45deg, color-mix(in srgb, var(--color-surface-raised) 78%, var(--color-primary) 22%) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, color-mix(in srgb, var(--color-surface-raised) 78%, var(--color-primary) 22%) 75%), linear-gradient(-45deg, transparent 75%, color-mix(in srgb, var(--color-surface-raised) 78%, var(--color-primary) 22%) 75%)',
            backgroundSize: '24px 24px',
            backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0',
          } as any)
        : null;

    const frameBorderColor = isLightPreviewModal
      ? 'color-mix(in srgb, var(--color-border) 62%, var(--color-primary) 38%)'
      : UPLOAD_MODAL_COLOR_BORDER;
    const fallbackTextColor = isLightPreviewModal
      ? FULLSCREEN_PREVIEW_MODAL_MUTED
      : UPLOAD_MODAL_COLOR_TEXT_MUTED;

    return (
      <View
        ref={stampPlacementTrackRef}
        nativeID={STAMP_PLACEMENT_TRACK_SELECTOR.slice(1)}
        onLayout={(event) => {
          const { width, height: layoutHeight } = event.nativeEvent.layout;
          setUploadStampPlacementTrackSize((previous) => {
            if (
              Math.abs(previous.width - width) < 0.5 &&
              Math.abs(previous.height - layoutHeight) < 0.5
            ) {
              return previous;
            }

            return {
              width,
              height: layoutHeight,
            };
          });
        }}
        style={[
          styles.uploadStampPlacementTrack,
          isStampPlacementFullscreen ? styles.uploadStampPlacementTrackScrollable : null,
          {
            borderColor: isLightPreviewModal
              ? FULLSCREEN_PREVIEW_MODAL_BORDER
              : UPLOAD_MODAL_COLOR_BORDER,
            backgroundColor: isLightPreviewModal
              ? FULLSCREEN_PREVIEW_MODAL_SURFACE
              : UPLOAD_MODAL_COLOR_SURFACE_RAISED,
            height,
          },
        ]}
        {...(Platform.OS === 'web'
          ? ({
              onMouseDown: handleStampPlacementTrackMouseDown,
              onMouseMove: handleStampPlacementTrackMouseMove,
              onMouseUp: stopStampPlacementDrag,
            } as any)
          : {})}
      >
        <View
          style={[
            styles.uploadStampPlacementCanvas,
            {
              width: canvasWidth,
              height: canvasHeight,
            },
            checkerboardPatternStyle,
          ]}
        >
          {uploadStampPreviewUri ? (
            <View
              pointerEvents="none"
              style={[
                styles.uploadStampPlacementPreviewLayer,
                !isLightPreviewModal ? styles.uploadStampPlacementPreviewPaper : null,
                {
                  left: activeStampPreviewRect.x,
                  top: activeStampPreviewRect.y,
                  width: activeStampPreviewRect.width,
                  height: activeStampPreviewRect.height,
                },
              ]}
            >
              <RNImage
                source={{ uri: uploadStampPreviewUri }}
                resizeMode="contain"
                style={styles.uploadStampPlacementPreviewImage}
              />
            </View>
          ) : (
            <View
              pointerEvents="none"
              style={[
                styles.uploadStampPlacementPreviewFallback,
                {
                  left: activeStampPreviewRect.x,
                  top: activeStampPreviewRect.y,
                  width: activeStampPreviewRect.width,
                  height: activeStampPreviewRect.height,
                  borderColor: frameBorderColor,
                },
              ]}
            >
              <Ionicons
                name={uploadStampPreviewError ? 'alert-circle-outline' : 'document-outline'}
                size={18}
                color={uploadStampPreviewError ? UPLOAD_MODAL_COLOR_ACCENT : fallbackTextColor}
              />
              <Text
                style={[
                  styles.uploadStampPlacementPreviewFallbackText,
                  {
                    color: uploadStampPreviewError
                      ? UPLOAD_MODAL_COLOR_ACCENT
                      : fallbackTextColor,
                  },
                ]}
              >
                {uploadStampPreviewError ||
                  (isUploadStampPreviewLoading
                    ? 'Rendering last page preview...'
                    : 'Preparing last page preview...')}
              </Text>
            </View>
          )}

          <View
            pointerEvents="none"
            style={[
              styles.uploadStampPlacementPreviewFrame,
                {
                  left: activeStampPreviewRect.x,
                  top: activeStampPreviewRect.y,
                width: activeStampPreviewRect.width,
                height: activeStampPreviewRect.height,
                borderColor: frameBorderColor,
                borderStyle: isLightPreviewModal ? 'solid' : 'dashed',
              },
            ]}
          />

          {isUploadStampPreviewLoading ? (
            <View
              pointerEvents="none"
              style={[
                styles.uploadStampPlacementLoadingOverlay,
                {
                  left: activeStampPreviewRect.x,
                  top: activeStampPreviewRect.y,
                  width: activeStampPreviewRect.width,
                  height: activeStampPreviewRect.height,
                  backgroundColor: isLightPreviewModal
                    ? 'color-mix(in srgb, var(--color-surface) 54%, transparent)'
                    : 'color-mix(in srgb, var(--color-surface) 40%, transparent)',
                },
              ]}
            >
              <ActivityIndicator
                size="small"
                color={isLightPreviewModal ? FULLSCREEN_PREVIEW_MODAL_EMERALD : UPLOAD_MODAL_COLOR_PRIMARY}
              />
              <Text
                style={[
                  styles.uploadStampPlacementLoadingText,
                  {
                    color: isLightPreviewModal
                      ? FULLSCREEN_PREVIEW_MODAL_MUTED
                      : UPLOAD_MODAL_COLOR_TEXT_MUTED,
                  },
                ]}
              > 
                Rendering last page...
              </Text>
            </View>
          ) : null}

          <Pressable
            style={[
              styles.uploadStampPlacementMarker,
              {
                left: markerLeft,
                top: markerTop,
                width: uploadStampMarkerSize.width,
                height: uploadStampMarkerSize.height,
                borderColor: isLightPreviewModal
                  ? 'color-mix(in srgb, var(--color-primary) 55%, transparent)'
                  : UPLOAD_MODAL_COLOR_PRIMARY,
                borderStyle: isLightPreviewModal ? 'solid' : 'dashed',
                borderRadius: isLightPreviewModal ? borderRadius.round : 10,
                backgroundColor: registeredSignaturePreviewUri
                  ? isLightPreviewModal
                    ? isStampPlacementDragging
                      ? 'color-mix(in srgb, var(--color-primary) 22%, transparent)'
                      : 'color-mix(in srgb, var(--color-primary) 14%, transparent)'
                    : isStampPlacementDragging
                    ? 'color-mix(in srgb, var(--color-primary) 24%, transparent)'
                    : 'color-mix(in srgb, var(--color-primary) 16%, transparent)'
                  : isLightPreviewModal
                  ? 'color-mix(in srgb, var(--color-primary) 16%, transparent)'
                  : 'color-mix(in srgb, var(--color-primary) 14%, transparent)',
              },
              isStampPlacementDragging && Platform.OS === 'web' ? ({ cursor: 'grabbing' } as any) : null,
            ]}
            {...(Platform.OS === 'web'
              ? ({
                  onMouseDown: handleStampPlacementMarkerMouseDown,
                } as any)
              : {})}
          >
            {registeredSignaturePreviewUri ? (
              <RNImage
                source={{ uri: registeredSignaturePreviewUri }}
                resizeMode="contain"
                style={[
                  styles.uploadStampPlacementMarkerImage,
                  isLightPreviewModal ? styles.uploadStampPlacementMarkerImageLight : null,
                  !isLightPreviewModal ? styles.uploadStampPlacementMarkerImageWatermark : null,
                ]}
              />
            ) : (
              <View style={styles.uploadStampPlacementMarkerFallback}>
                {isRegisteredSignatureLoading ? (
                  <ActivityIndicator
                    size="small"
                    color={isLightPreviewModal ? FULLSCREEN_PREVIEW_MODAL_EMERALD : UPLOAD_MODAL_COLOR_PRIMARY}
                  />
                ) : (
                  <Ionicons
                    name="create-outline"
                    size={14}
                    color={isLightPreviewModal ? FULLSCREEN_PREVIEW_MODAL_EMERALD : UPLOAD_MODAL_COLOR_PRIMARY}
                  />
                )}
                <Text
                  style={[
                    styles.uploadStampPlacementMarkerLabel,
                    {
                      color: isLightPreviewModal
                        ? FULLSCREEN_PREVIEW_MODAL_EMERALD
                        : UPLOAD_MODAL_COLOR_PRIMARY,
                    },
                  ]}
                > 
                  {isRegisteredSignatureLoading ? 'Loading...' : 'Signature'}
                </Text>
              </View>
            )}

            {!isStampPlacementFullscreen ? (
              <View pointerEvents="none" style={styles.uploadStampPlacementMarkerDragIconWrap}>
                <Ionicons
                  name="move-outline"
                  size={11}
                  color={isLightPreviewModal ? FULLSCREEN_PREVIEW_MODAL_EMERALD : UPLOAD_MODAL_COLOR_PRIMARY}
                />
              </View>
            ) : null}
          </Pressable>

          {!isStampPlacementFullscreen ? (
            <View
              pointerEvents="none"
              style={[
                styles.uploadStampPlacementMarkerTooltip,
                {
                  left: dragTooltipLeft,
                  top: dragTooltipTop,
                },
              ]}
            >
              <Text style={styles.uploadStampPlacementMarkerTooltipText}>Drag to reposition</Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const renderUploadPreviewZoomControls = () => {
    const zoomPercent = Math.round(uploadPreviewZoom * 100);
    const canZoomOut = uploadPreviewZoom > MIN_UPLOAD_PREVIEW_ZOOM + 0.0005;
    const canZoomIn = uploadPreviewZoom < MAX_UPLOAD_PREVIEW_ZOOM - 0.0005;

    return renderFullscreenControlCard(
      'Preview Zoom',
      `${zoomPercent}%`,
      'Adjust preview zoom for easier signature alignment.',
      [
        {
          key: 'upload-zoom-out',
          iconName: 'remove',
          onPress: () => adjustUploadPreviewZoom(-UPLOAD_PREVIEW_ZOOM_STEP),
          disabled: isSubmittingNew || !canZoomOut,
        },
        {
          key: 'upload-zoom-in',
          iconName: 'add',
          onPress: () => adjustUploadPreviewZoom(UPLOAD_PREVIEW_ZOOM_STEP),
          disabled: isSubmittingNew || !canZoomIn,
        },
        {
          key: 'upload-zoom-default',
          label: 'Default',
          onPress: resetUploadPreviewZoom,
          isActive: Math.abs(uploadPreviewZoom - DEFAULT_UPLOAD_PREVIEW_ZOOM) < 0.01,
          disabled: isSubmittingNew,
        },
        ...[1, 1.25, 1.5, 2].map((preset) => ({
          key: `upload-zoom-preset-${preset}`,
          label: `${Math.round(preset * 100)}%`,
          onPress: () => setUploadPreviewZoomPreset(preset),
          isActive: Math.abs(uploadPreviewZoom - preset) < 0.01,
          disabled: isSubmittingNew,
        })),
      ]
    );
  };

  const renderStampScaleControls = () => {
    const sizePercent = Math.round(uploadStampScale * 100);
    const canShrink = uploadStampScale > MIN_STAMP_SCALE + 0.0005;
    const canGrow = uploadStampScale < MAX_STAMP_SCALE - 0.0005;

    return renderFullscreenControlCard(
      'Signature Size',
      `${sizePercent}%`,
      'Pick a size preset or fine-tune using -, +, and Default.',
      [
        {
          key: 'upload-size-down',
          iconName: 'remove',
          onPress: () => adjustUploadStampScale(-STAMP_SCALE_STEP),
          disabled: isSubmittingNew || !canShrink,
        },
        {
          key: 'upload-size-up',
          iconName: 'add',
          onPress: () => adjustUploadStampScale(STAMP_SCALE_STEP),
          disabled: isSubmittingNew || !canGrow,
        },
        {
          key: 'upload-size-default',
          label: 'Default',
          onPress: resetUploadStampScale,
          isActive: Math.abs(uploadStampScale - DEFAULT_STAMP_SCALE) < 0.01,
          disabled: isSubmittingNew,
        },
        ...[0.75, 1, 1.25, 1.5].map((preset) => ({
          key: `upload-size-preset-${preset}`,
          label: `${Math.round(preset * 100)}%`,
          onPress: () => setUploadStampScalePreset(preset),
          isActive: Math.abs(uploadStampScale - preset) < 0.01,
          disabled: isSubmittingNew,
        })),
      ]
    );
  };

  const renderFullscreenControlCard = (
    title: string,
    valueLabel: string,
    helperText: string,
    options: Array<{
      key: string;
      label?: string;
      iconName?: 'add' | 'remove';
      onPress: () => void;
      isActive?: boolean;
      disabled?: boolean;
    }>
  ) => {
    return (
      <View style={styles.signaturePreviewControlCard}>
        <View style={styles.signaturePreviewControlRow}>
          <View style={styles.signaturePreviewControlMeta}>
            <Text style={styles.signaturePreviewControlTitle}>{title}</Text>
            <View style={styles.signaturePreviewControlBadge}>
              <Text style={styles.signaturePreviewControlBadgeText}>{valueLabel}</Text>
            </View>
          </View>

          <View style={styles.signaturePreviewSegmentedGroup}>
            {options.map((option, index) => {
              const isActive = Boolean(option.isActive);

              return (
                <Pressable
                  key={option.key}
                  onPress={option.onPress}
                  disabled={Boolean(option.disabled)}
                  style={({ hovered }: any) => [
                    styles.signaturePreviewSegmentButton,
                    index === 0 ? styles.signaturePreviewSegmentButtonFirst : null,
                    index === options.length - 1 ? styles.signaturePreviewSegmentButtonLast : null,
                    index > 0 ? styles.signaturePreviewSegmentButtonOverlap : null,
                    isActive
                      ? styles.signaturePreviewSegmentButtonActive
                      : styles.signaturePreviewSegmentButtonInactive,
                    hovered && !isActive && !option.disabled
                      ? styles.signaturePreviewSegmentButtonHover
                      : null,
                    option.disabled ? styles.signaturePreviewSegmentButtonDisabled : null,
                  ]}
                >
                  {option.iconName ? (
                    <Ionicons
                      name={option.iconName}
                      size={14}
                      color={isActive ? UPLOAD_MODAL_COLOR_SURFACE : UPLOAD_MODAL_COLOR_TEXT_MUTED}
                    />
                  ) : (
                    <Text
                      style={[
                        styles.signaturePreviewSegmentButtonText,
                        isActive ? styles.signaturePreviewSegmentButtonTextActive : null,
                      ]}
                    >
                      {option.label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={styles.signaturePreviewControlHelper}>{helperText}</Text>
      </View>
    );
  };

  const renderFullscreenPreviewZoomControls = () => {
    const zoomPercent = Math.round(activeStampPreviewZoom * 100);
    const canZoomOut = fullscreenStampPreviewZoom > MIN_FULLSCREEN_PREVIEW_ZOOM + 0.0005;
    const canZoomIn = fullscreenStampPreviewZoom < MAX_FULLSCREEN_PREVIEW_ZOOM - 0.0005;
    const zoomPresets = [1, 1.5, 2, 2.5, 3];

    return renderFullscreenControlCard(
      'Preview Zoom',
      `${zoomPercent}%`,
      'Hold Ctrl while hovering the preview, then use the mouse wheel.',
      [
        {
          key: 'zoom-out',
          iconName: 'remove',
          onPress: () => adjustFullscreenStampPreviewZoom(-FULLSCREEN_PREVIEW_ZOOM_STEP),
          disabled: isSubmittingNew || !canZoomOut,
        },
        {
          key: 'zoom-in',
          iconName: 'add',
          onPress: () => adjustFullscreenStampPreviewZoom(FULLSCREEN_PREVIEW_ZOOM_STEP),
          disabled: isSubmittingNew || !canZoomIn,
        },
        ...zoomPresets.map((preset) => ({
          key: `zoom-preset-${preset}`,
          label: `${Math.round(preset * 100)}%`,
          onPress: () => setFullscreenStampPreviewZoomPreset(preset),
          isActive: Math.abs(activeStampPreviewZoom - preset) < 0.01,
          disabled: isSubmittingNew,
        })),
      ]
    );
  };

  const renderFullscreenSignatureSizeControls = () => {
    const sizePercent = Math.round(uploadStampScale * 100);
    const canShrink = uploadStampScale > MIN_STAMP_SCALE + 0.0005;
    const canGrow = uploadStampScale < MAX_STAMP_SCALE - 0.0005;
    const sizePresets = [0.75, 1, 1.25, 1.5];

    return renderFullscreenControlCard(
      'Signature Size',
      `${sizePercent}%`,
      'This sets the final signature size on the last stamped PDF page.',
      [
        {
          key: 'size-down',
          iconName: 'remove',
          onPress: () => adjustUploadStampScale(-STAMP_SCALE_STEP),
          disabled: isSubmittingNew || !canShrink,
        },
        {
          key: 'size-up',
          iconName: 'add',
          onPress: () => adjustUploadStampScale(STAMP_SCALE_STEP),
          disabled: isSubmittingNew || !canGrow,
        },
        ...sizePresets.map((preset) => ({
          key: `size-preset-${preset}`,
          label: `${Math.round(preset * 100)}%`,
          onPress: () => setUploadStampScalePreset(preset),
          isActive: Math.abs(uploadStampScale - preset) < 0.01,
          disabled: isSubmittingNew,
        })),
      ]
    );
  };

  const fullscreenStampTrackHeight = useMemo(() => {
    const reservedHeight = 360;
    return clampNumber(viewportHeight - reservedHeight, 240, 900);
  }, [viewportHeight]);

  const activeContextItem = contextMenu.item;
  const loadingPlaceholderOpacity = loadingPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.48, 0.92],
  });

  const renderDriveLoadingSkeleton = () => {
    const baseSkeletonColor = withAlpha(theme.colors.text, 0.06);
    const accentSkeletonColor = withAlpha(theme.colors.primary, 0.1);
    const skeletonCards = Array.from({ length: isGrid ? Math.max(gridColumnCount, 4) * 2 : 8 });

    if (isGrid) {
      return (
        <ScrollView contentContainerStyle={styles.driveSkeletonGridContent} showsVerticalScrollIndicator={false}>
          <View style={styles.driveSkeletonToolbar}>
            <Animated.View
              style={[
                styles.driveSkeletonChip,
                { backgroundColor: accentSkeletonColor, opacity: loadingPlaceholderOpacity },
              ]}
            />
            <Animated.View
              style={[
                styles.driveSkeletonChipWide,
                { backgroundColor: baseSkeletonColor, opacity: loadingPlaceholderOpacity },
              ]}
            />
          </View>
          <View style={styles.driveSkeletonGrid}>
            {skeletonCards.map((_, index) => (
              <Animated.View
                key={`drive-grid-skeleton-${index}`}
                style={[
                  styles.driveSkeletonCard,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: withAlpha(theme.colors.primary, 0.14),
                    opacity: loadingPlaceholderOpacity,
                  },
                ]}
              >
                <View
                  style={[
                    styles.driveSkeletonCardIcon,
                    { backgroundColor: accentSkeletonColor },
                  ]}
                />
                <View style={styles.driveSkeletonCardLines}>
                  <View
                    style={[
                      styles.driveSkeletonLinePrimary,
                      { backgroundColor: baseSkeletonColor },
                    ]}
                  />
                  <View
                    style={[
                      styles.driveSkeletonLineSecondary,
                      { backgroundColor: baseSkeletonColor },
                    ]}
                  />
                </View>
              </Animated.View>
            ))}
          </View>
        </ScrollView>
      );
    }

    return (
      <ScrollView contentContainerStyle={styles.driveSkeletonTableContent} showsVerticalScrollIndicator={false}>
        <View style={styles.driveSkeletonHeaderRow}>
          <Animated.View
            style={[
              styles.driveSkeletonHeaderName,
              { backgroundColor: accentSkeletonColor, opacity: loadingPlaceholderOpacity },
            ]}
          />
          <Animated.View
            style={[
              styles.driveSkeletonHeaderMeta,
              { backgroundColor: baseSkeletonColor, opacity: loadingPlaceholderOpacity },
            ]}
          />
          <Animated.View
            style={[
              styles.driveSkeletonHeaderMeta,
              { backgroundColor: baseSkeletonColor, opacity: loadingPlaceholderOpacity },
            ]}
          />
          <Animated.View
            style={[
              styles.driveSkeletonHeaderMeta,
              { backgroundColor: baseSkeletonColor, opacity: loadingPlaceholderOpacity },
            ]}
          />
        </View>
        {skeletonCards.map((_, index) => (
          <Animated.View
            key={`drive-list-skeleton-${index}`}
            style={[
              styles.driveSkeletonRow,
              {
                backgroundColor: theme.colors.card,
                borderColor: withAlpha(theme.colors.primary, 0.12),
                opacity: loadingPlaceholderOpacity,
              },
            ]}
          >
            <View style={styles.driveSkeletonRowMain}>
              <View
                style={[
                  styles.driveSkeletonRowIcon,
                  { backgroundColor: accentSkeletonColor },
                ]}
              />
              <View style={styles.driveSkeletonRowText}>
                <View
                  style={[
                    styles.driveSkeletonLinePrimary,
                    { backgroundColor: baseSkeletonColor },
                  ]}
                />
                <View
                  style={[
                    styles.driveSkeletonLineSecondary,
                    { backgroundColor: baseSkeletonColor },
                  ]}
                />
              </View>
            </View>
            <View style={styles.driveSkeletonMetaBlock}>
              <View
                style={[
                  styles.driveSkeletonMetaLine,
                  { backgroundColor: baseSkeletonColor },
                ]}
              />
              <View
                style={[
                  styles.driveSkeletonMetaLineShort,
                  { backgroundColor: baseSkeletonColor },
                ]}
              />
            </View>
            <View style={styles.driveSkeletonMetaBlock}>
              <View
                style={[
                  styles.driveSkeletonMetaLine,
                  { backgroundColor: baseSkeletonColor },
                ]}
              />
            </View>
            <View style={styles.driveSkeletonMetaBlock}>
              <View
                style={[
                  styles.driveSkeletonMetaLineShort,
                  { backgroundColor: baseSkeletonColor },
                ]}
              />
            </View>
          </Animated.View>
        ))}
      </ScrollView>
    );
  };

  return (
    <View ref={screenRootRef} style={styles.screen}> 
      <WebWorkspaceShell
        title={folderId ? folderName || 'Folder' : isHomeActive ? 'Home' : showStarredOnly ? 'Starred' : 'My Drive'}
        subtitle={
          isHomeActive
            ? 'Overview of suggested folders and files'
            : showStarredOnly
            ? 'Showing files and folders you starred'
            : undefined
        }
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        controls={isHomeActive ? undefined : controls}
        actions={headerActions}
        showRightRail
        contentMaxWidth={DRIVE_CONTENT_MAX_WIDTH}
      >
        {isLoading ? (
          <LoadingSkeleton
            variant={isGrid ? 'drive-grid' : 'drive-list'}
            count={isGrid ? Math.max(gridColumnCount, 4) * 2 : 8}
          />
        ) : isHomeActive ? (
          renderHomeContent()
        ) : (
          <FlatList
            data={isGrid ? paddedFilteredItems : filteredItems}
            keyExtractor={(item, index) => (item ? item.id : `drive-grid-spacer-${index}`)}
            renderItem={isGrid ? renderGridCard : renderTableRow}
            numColumns={isGrid ? gridColumnCount : 1}
            key={isGrid ? 'grid' : 'list'}
            onLayout={(event) => {
              if (!isGrid) {
                return;
              }

              const measuredWidth = event.nativeEvent.layout.width;
              if (measuredWidth > 0 && Math.abs(measuredWidth - gridListWidth) > 1) {
                setGridListWidth(measuredWidth);
              }
            }}
            columnWrapperStyle={isGrid ? styles.gridRow : undefined}
            ListHeaderComponent={isGrid ? null : renderListHeader}
            contentContainerStyle={[
              isGrid ? styles.gridContent : styles.tableContent,
              filteredItems.length === 0 && styles.emptyContent,
            ]}
            ListEmptyComponent={
              <View style={styles.emptyWrap}> 
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No files found</Text>
                <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Try another search or filter</Text>
              </View>
            }
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.colors.primary}
              />
            }
          />
        )}
      </WebWorkspaceShell>

      {contextMenu.visible && activeContextItem ? (
        <View pointerEvents="box-none" style={styles.contextOverlay}>
          <Pressable
            nativeID="web-drive-context-menu"
            onPress={(event) => event.stopPropagation()}
            style={[
              styles.contextMenu,
              {
                top: contextMenu.y,
                left: contextMenu.x,
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Pressable
              onPress={() => {
                closeContextMenu();
                handleOpenItem(activeContextItem);
              }}
              style={({ hovered }: any) => [styles.contextAction, hovered && { backgroundColor: theme.colors.cardHover }]}
            >
              <Ionicons name="open-outline" size={16} color={theme.colors.text} />
              <Text style={[styles.contextActionText, { color: theme.colors.text }]}>Open</Text>
            </Pressable>

            {canRenameItems ? (
              <Pressable
                onPress={() => void runRenameForItem(activeContextItem)}
                style={({ hovered }: any) => [styles.contextAction, hovered && { backgroundColor: theme.colors.cardHover }]}
              >
                <Ionicons name="pencil-outline" size={16} color={theme.colors.text} />
                <Text style={[styles.contextActionText, { color: theme.colors.text }]}>Rename (R)</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => void runToggleStarForItem(activeContextItem)}
              style={({ hovered }: any) => [styles.contextAction, hovered && { backgroundColor: theme.colors.cardHover }]}
            >
              <Ionicons
                name={activeContextItem.starred ? 'star' : 'star-outline'}
                size={16}
                color={theme.colors.text}
              />
              <Text style={[styles.contextActionText, { color: theme.colors.text }]}> 
                {activeContextItem.starred ? 'Remove from starred' : 'Add to starred'}
              </Text>
            </Pressable>

            {canDeleteItems ? (
              <View style={[styles.contextDivider, { borderBottomColor: theme.colors.divider }]} />
            ) : null}

            {canDeleteItems ? (
              <Pressable
                onPress={() => void runDeleteForItem(activeContextItem)}
                style={({ hovered }: any) => [styles.contextAction, hovered && { backgroundColor: theme.colors.dangerLight }]}
              >
                <Ionicons name="trash-outline" size={16} color={theme.colors.danger} />
                <Text style={[styles.contextActionText, { color: theme.colors.danger }]}>Move to bin (Delete)</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </View>
      ) : null}

      {canShareItems ? (
        <ShareModal
          visible={showShareModal}
          item={selectedItem}
          onClose={() => setShowShareModal(false)}
          onShareComplete={() => {
            setShowShareModal(false);
            loadItems({ force: true });
          }}
        />
      ) : null}

      <Modal
        visible={Boolean(renameDialogItem)}
        transparent
        animationType="fade"
        onRequestClose={closeRenameDialog}
      >
        <Pressable style={styles.newModalOverlay} onPress={closeRenameDialog}>
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={[
              styles.newModalCard,
              {
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <Text style={[styles.newModalTitle, { color: theme.colors.text }]}>Rename</Text>

            <Text style={[styles.renameModalHint, { color: theme.colors.textSecondary }]}>
              Update the item name.
            </Text>

            <TextInput
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder="Item name"
              placeholderTextColor={theme.colors.inputPlaceholder}
              autoFocus
              selectTextOnFocus
              editable={!isRenamePending}
              style={[
                styles.folderInput,
                {
                  backgroundColor: theme.colors.inputBackground,
                  borderColor: theme.colors.inputBorder,
                  color: theme.colors.text,
                },
              ]}
            />

            <View style={styles.newModalActions}>
              <Pressable
                onPress={closeRenameDialog}
                disabled={isRenamePending}
                style={[
                  styles.newModalButton,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                  },
                ]}
              >
                <Text style={[styles.newModalButtonText, { color: theme.colors.textSecondary }]}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={() => void confirmRenameDialog()}
                disabled={isRenamePending}
                style={[
                  styles.newModalButton,
                  {
                    borderColor: theme.colors.primary,
                    backgroundColor: theme.colors.primary,
                  },
                  isRenamePending && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.newModalButtonPrimaryText}>
                  {isRenamePending ? 'Renaming...' : 'Rename'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={deleteDialog.visible}
        transparent
        animationType="fade"
        onRequestClose={closeDeleteDialog}
      >
        <Pressable style={styles.newModalOverlay} onPress={closeDeleteDialog}>
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={[
              styles.newModalCard,
              {
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <Text style={[styles.newModalTitle, { color: theme.colors.text }]}>
              {deleteDialog.title || 'Move to bin?'}
            </Text>

            <Text style={[styles.renameModalHint, { color: theme.colors.textSecondary }]}>
              {deleteDialog.message || 'Selected items will be moved to bin.'}
            </Text>

            <View style={styles.newModalActions}>
              <Pressable
                onPress={closeDeleteDialog}
                disabled={isDeletePending}
                style={[
                  styles.newModalButton,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                  },
                ]}
              >
                <Text style={[styles.newModalButtonText, { color: theme.colors.textSecondary }]}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={() => void confirmDeleteDialog()}
                disabled={isDeletePending}
                style={[
                  styles.newModalButton,
                  {
                    borderColor: theme.colors.danger,
                    backgroundColor: theme.colors.danger,
                  },
                  isDeletePending && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.newModalButtonPrimaryText}>
                  {isDeletePending ? 'Moving...' : 'Move to bin'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={showNewDialog}
        transparent
        animationType="fade"
        onRequestClose={closeNewDialog}
      >
        <Pressable style={styles.newModalOverlay} onPress={closeNewDialog}>
          <Pressable
            nativeID={UPLOAD_MODAL_IDS.card.slice(1)}
            onPress={(event) => event.stopPropagation()}
            style={[
              styles.newModalCard,
              newDialogStep === 'upload' || newDialogStep === 'uploadBac' ? styles.newModalUploadCard : null,
              {
                backgroundColor:
                  newDialogStep === 'upload' || newDialogStep === 'uploadBac'
                    ? UPLOAD_MODAL_COLOR_PANEL_BG
                    : theme.colors.surface,
                borderColor:
                  newDialogStep === 'upload' || newDialogStep === 'uploadBac'
                    ? UPLOAD_MODAL_COLOR_PANEL_BORDER
                    : theme.colors.border,
                borderWidth: newDialogStep === 'upload' || newDialogStep === 'uploadBac' ? 2 : 1,
                maxHeight:
                  newDialogStep === 'upload' || newDialogStep === 'uploadBac'
                    ? Math.max(620, viewportHeight - spacing.lg * 2)
                    : undefined,
                height:
                  newDialogStep === 'upload' || newDialogStep === 'uploadBac'
                    ? Math.max(620, viewportHeight - spacing.lg * 2)
                    : undefined,
              },
            ]}
          >
            {newDialogStep === 'menu' ? (
              <>
                <Text style={[styles.newModalTitle, { color: theme.colors.text }]}>Create New</Text>

                {canCreateFolders ? (
                  <Pressable
                    onPress={() => setNewDialogStep('folder')}
                    style={({ hovered }: any) => [
                      styles.newAction,
                      { borderColor: theme.colors.border },
                      hovered && { backgroundColor: theme.colors.cardHover },
                    ]}
                  >
                    <Ionicons name="folder-open-outline" size={18} color={theme.colors.primary} />
                    <Text style={[styles.newActionText, { color: theme.colors.text }]}>New folder</Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => setNewDialogStep('uploadChoice')}
                  style={({ hovered }: any) => [
                    styles.newAction,
                    { borderColor: theme.colors.border },
                    hovered && { backgroundColor: theme.colors.cardHover },
                  ]}
                >
                  <Ionicons name="cloud-upload-outline" size={18} color={theme.colors.primary} />
                  <Text style={[styles.newActionText, { color: theme.colors.text }]}>File upload</Text>
                </Pressable>

                <Pressable onPress={closeNewDialog} style={styles.newModalCancelButton}>
                  <Text style={[styles.newModalCancelText, { color: theme.colors.textSecondary }]}>Cancel</Text>
                </Pressable>
              </>
            ) : null}

            {newDialogStep === 'uploadChoice' ? (
              <>
                <Text style={styles.uploadWorkflowTitle}>Upload</Text>
                <Pressable
                  onPress={() => setNewDialogStep('uploadBac')}
                  style={({ hovered }: any) => [
                    styles.newAction,
                    styles.uploadChoiceAction,
                    hovered ? styles.uploadWorkflowGhostButtonHover : null,
                  ]}
                >
                  <Ionicons name="archive-outline" size={18} color={UPLOAD_MODAL_COLOR_PRIMARY} />
                  <View style={styles.uploadChoiceActionCopy}>
                    <Text style={[styles.newActionText, { color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY }]}>Upload BAC Document</Text>
                    <Text style={[styles.uploadWorkflowSectionHint, { color: UPLOAD_MODAL_COLOR_TEXT_MUTED }]}>Auto-create archive folders from the BAC form</Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => setNewDialogStep('upload')}
                  style={({ hovered }: any) => [
                    styles.newAction,
                    styles.uploadChoiceAction,
                    hovered ? styles.uploadWorkflowGhostButtonHover : null,
                  ]}
                >
                  <Ionicons name="document-outline" size={18} color={UPLOAD_MODAL_COLOR_PRIMARY} />
                  <View style={styles.uploadChoiceActionCopy}>
                    <Text style={[styles.newActionText, { color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY }]}>Upload normal file</Text>
                    <Text style={[styles.uploadWorkflowSectionHint, { color: UPLOAD_MODAL_COLOR_TEXT_MUTED }]}>Upload to the current folder without BAC metadata</Text>
                  </View>
                </Pressable>

                <View style={styles.newModalActions}>
                  <Pressable
                    onPress={closeNewDialog}
                    disabled={isSubmittingNew}
                    style={[
                      styles.newModalButton,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                      },
                    ]}
                  >
                    <Text style={[styles.newModalButtonText, { color: theme.colors.textSecondary }]}>Cancel</Text>
                  </Pressable>
                </View>
              </>
            ) : null}

            {newDialogStep === 'folder' ? (
              <>
                <Text style={[styles.newModalTitle, { color: theme.colors.text }]}>New folder</Text>
                <TextInput
                  value={newFolderName}
                  onChangeText={setNewFolderName}
                  placeholder="Folder name"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  autoFocus
                  selectTextOnFocus
                  style={[
                    styles.folderInput,
                    {
                      backgroundColor: theme.colors.inputBackground,
                      borderColor: theme.colors.inputBorder,
                      color: theme.colors.text,
                    },
                  ]}
                />

                <View style={styles.newFolderBiddingRow}>
                  <View style={styles.newFolderBiddingCopy}>
                    <Text style={[styles.newFolderBiddingTitle, { color: theme.colors.text }]}>Bidding folder</Text>
                    <Text style={[styles.newFolderBiddingHint, { color: theme.colors.textSecondary }]}>Mark this folder for bid processing</Text>
                  </View>
                  <Switch
                    value={newFolderIsBidding}
                    onValueChange={setNewFolderIsBidding}
                    trackColor={{ false: theme.colors.border, true: theme.colors.primary + '66' }}
                    thumbColor={newFolderIsBidding ? theme.colors.primary : '#f4f3f4'}
                  />
                </View>

                {newFolderIsBidding ? (
                  <TextInput
                    value={newFolderBidPrice}
                    onChangeText={(value) => setNewFolderBidPrice(sanitizeBidPriceInput(value))}
                    placeholder="Bid price (PHP)"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                    keyboardType="decimal-pad"
                    style={[
                      styles.folderInput,
                      styles.newFolderBidInput,
                      {
                        backgroundColor: theme.colors.inputBackground,
                        borderColor: theme.colors.inputBorder,
                        color: theme.colors.text,
                      },
                    ]}
                  />
                ) : null}

                <View style={styles.newModalActions}> 
                  <Pressable
                    onPress={closeNewDialog}
                    disabled={isSubmittingNew}
                    style={[
                      styles.newModalButton,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                      },
                    ]}
                  >
                    <Text style={[styles.newModalButtonText, { color: theme.colors.textSecondary }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleCreateFolder()}
                    disabled={isSubmittingNew}
                    style={[
                      styles.newModalButton,
                      {
                        borderColor: theme.colors.primary,
                        backgroundColor: theme.colors.primary,
                      },
                      isSubmittingNew && { opacity: 0.7 },
                    ]}
                  >
                    <Text style={styles.newModalButtonPrimaryText}>
                      {isSubmittingNew ? 'Creating...' : 'Create'}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}

            {newDialogStep === 'upload' ? (
              <>
                <Text style={styles.uploadWorkflowTitle}>Upload file</Text>

                <ScrollView
                  style={[styles.uploadModalScroll, styles.uploadWorkflowBody]}
                  contentContainerStyle={[styles.uploadModalScrollContent, styles.uploadWorkflowBodyContent]}
                  showsVerticalScrollIndicator={false}
                >

                <TextInput
                  ref={uploadNameInputRef}
                  nativeID={UPLOAD_MODAL_IDS.nameInput.slice(1)}
                  value={uploadName}
                  onChangeText={setUploadName}
                  placeholder="File name"
                  placeholderTextColor={UPLOAD_MODAL_COLOR_TEXT_MUTED}
                  autoFocus
                  selectTextOnFocus
                  style={[
                    styles.folderInput,
                    styles.uploadWorkflowInput,
                  ]}
                />

                {uploadNameSuggestions.length > 0 ? (
                  <View
                    style={[
                      styles.uploadSuggestionList,
                      styles.uploadWorkflowSuggestionList,
                    ]}
                  >
                    {uploadNameSuggestions.map((suggestion, index) => {
                      const isActive = uploadSuggestionActiveIndex === index;

                      return (
                        <Pressable
                          key={`${UPLOAD_MODAL_IDS.suggestionPrefix}${index}`}
                          ref={(node) => {
                            uploadSuggestionItemRefs.current[index] = node;
                          }}
                          nativeID={`${UPLOAD_MODAL_IDS.suggestionPrefix}${index}`}
                          onPress={() => {
                            setUploadName(suggestion);
                            setUploadSuggestionActiveIndex(index);
                            focusWebElement(uploadDescriptionInputRef.current);
                          }}
                          style={({ hovered }: any) => [
                            styles.uploadSuggestionItem,
                            isActive
                              ? ({
                                  backgroundColor:
                                    'color-mix(in srgb, var(--color-primary) 20%, transparent)',
                                } as any)
                              : null,
                            hovered
                              ? ({
                                  backgroundColor:
                                    'color-mix(in srgb, var(--color-surface-raised) 85%, var(--color-primary) 15%)',
                                } as any)
                              : null,
                          ]}
                        >
                          <Text
                            style={[
                              styles.uploadSuggestionText,
                              {
                                color: isActive
                                  ? UPLOAD_MODAL_COLOR_PRIMARY
                                  : UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {suggestion}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}

                <Pressable
                  {...(Platform.OS === 'web'
                    ? ({
                        onDragEnter: (event: any) => {
                          event.preventDefault();
                          event.stopPropagation?.();
                          if (!isSubmittingNew) {
                            setIsUploadDragActive(true);
                          }
                        },
                        onDragOver: (event: any) => {
                          event.preventDefault();
                          event.stopPropagation?.();
                          if (!isSubmittingNew) {
                            setIsUploadDragActive(true);
                          }
                        },
                        onDragLeave: (event: any) => {
                          event.preventDefault();
                          event.stopPropagation?.();

                          const nativeEvent = event?.nativeEvent;
                          const currentTarget = event?.currentTarget || nativeEvent?.currentTarget;
                          const relatedTarget = event?.relatedTarget || nativeEvent?.relatedTarget;

                          if (
                            currentTarget &&
                            typeof currentTarget.contains === 'function' &&
                            relatedTarget &&
                            currentTarget.contains(relatedTarget)
                          ) {
                            return;
                          }

                          setIsUploadDragActive(false);
                        },
                        onDrop: handleUploadDrop,
                      } as any)
                    : {})}
                  onPress={handlePickUploadFile}
                  style={({ hovered }: any) => [
                    styles.uploadPicker,
                    styles.uploadWorkflowPicker,
                    {
                      borderColor: isUploadDragActive
                        ? UPLOAD_MODAL_COLOR_PRIMARY
                        : UPLOAD_MODAL_COLOR_BORDER,
                      borderStyle: isUploadDragActive || !pendingUploadAsset ? 'dashed' : 'solid',
                      backgroundColor: isUploadDragActive
                        ? ('color-mix(in srgb, var(--color-primary) 18%, transparent)' as any)
                        : UPLOAD_MODAL_COLOR_SURFACE,
                    },
                    hovered && !isUploadDragActive
                      ? ({
                          backgroundColor:
                            'color-mix(in srgb, var(--color-surface-raised) 82%, var(--color-primary) 18%)',
                        } as any)
                      : null,
                  ]}
                >
                  <Ionicons
                    name={
                      isUploadDragActive
                        ? 'cloud-upload'
                        : pendingUploadAsset
                          ? 'document-outline'
                          : 'cloud-upload-outline'
                    }
                    size={18}
                    color={UPLOAD_MODAL_COLOR_PRIMARY}
                  />
                  <View style={styles.uploadPickerMeta}>
                    <Text style={[styles.uploadPickerText, { color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY }]} numberOfLines={1}>
                      {pendingUploadAsset
                        ? pendingUploadAsset.name
                        : isUploadDragActive
                          ? 'Drop file to upload'
                          : 'Drag and drop a file or click to browse'}
                    </Text>
                    <Text style={[styles.uploadPickerHint, { color: UPLOAD_MODAL_COLOR_TEXT_MUTED }]}> 
                      {isUploadDragActive
                        ? 'Release to attach this file'
                        : 'Press Enter to upload, Esc to close'}
                    </Text>
                  </View>
                </Pressable>

                <TextInput
                  ref={uploadDescriptionInputRef}
                  nativeID={UPLOAD_MODAL_IDS.descriptionInput.slice(1)}
                  value={uploadDescription}
                  onChangeText={setUploadDescription}
                  onFocus={() => setIsUploadDescriptionFocused(true)}
                  onBlur={() => setIsUploadDescriptionFocused(false)}
                  placeholder="Description (optional)"
                  placeholderTextColor={UPLOAD_MODAL_COLOR_TEXT_MUTED}
                  style={[
                    styles.folderInput,
                    styles.uploadDescriptionInput,
                    styles.uploadWorkflowDescriptionInput,
                    isUploadDescriptionFocused ? styles.uploadWorkflowDescriptionInputFocused : null,
                  ]}
                  multiline
                  numberOfLines={3}
                />

                <Pressable
                  ref={uploadStampToggleRef}
                  nativeID={UPLOAD_MODAL_IDS.stampToggle.slice(1)}
                  onPress={() => {
                    if (!isStampToggleDisabled && !isSubmittingNew) {
                      setUploadShouldStamp((previous) => !previous);
                    }
                  }}
                  style={[
                    styles.uploadStampRow,
                    styles.uploadWorkflowFlatCard,
                  ]}
                >
                  <View style={styles.uploadStampMeta}>
                    <Text style={styles.uploadWorkflowSectionTitle}>Stamp PDF signature</Text>
                    <Text style={styles.uploadWorkflowSectionHint}> 
                      {isStampToggleDisabled
                        ? 'Only PDF files can be stamped'
                        : 'Uses your registered signature from Settings > Signature and applies it to the last page'}
                    </Text>
                  </View>
                  <Switch
                    value={uploadShouldStamp}
                    onValueChange={setUploadShouldStamp}
                    disabled={isStampToggleDisabled || isSubmittingNew}
                    trackColor={{
                      false: UPLOAD_MODAL_COLOR_BORDER,
                      true: UPLOAD_MODAL_COLOR_PRIMARY,
                    }}
                    thumbColor={uploadShouldStamp ? UPLOAD_MODAL_COLOR_PRIMARY : UPLOAD_MODAL_COLOR_ACCENT}
                  />
                </Pressable>

                {uploadShouldStamp && isPendingUploadPdf ? (
                  <View
                    style={[
                      styles.uploadStampPlacementCard,
                      styles.uploadWorkflowFlatCard,
                    ]}
                  >
                    <View style={styles.uploadStampPlacementHeader}>
                      <View style={styles.uploadStampPlacementHeaderText}>
                        <Text style={styles.uploadWorkflowSectionTitle}>Signature placement</Text>
                        <Text style={styles.uploadWorkflowSectionHint}> 
                          Drag the marker on the last-page preview and adjust signature size.
                        </Text>
                        {registeredSignatureStatusMessage ? (
                          <Text style={[styles.uploadStampPlacementStatus, styles.uploadWorkflowStatus]}> 
                            {registeredSignatureStatusMessage}
                          </Text>
                        ) : null}
                      </View>
                      <View style={styles.uploadStampPlacementHeaderActions}>
                        <Pressable
                          onPress={openStampPlacementFullscreen}
                          disabled={isSubmittingNew}
                          style={({ hovered }: any) => [
                            styles.uploadStampPlacementFullscreenButton,
                            styles.uploadWorkflowGhostButton,
                            hovered && !isSubmittingNew ? styles.uploadWorkflowGhostButtonHover : null,
                            isSubmittingNew && { opacity: 0.6 },
                          ]}
                        >
                          <Ionicons name="expand-outline" size={13} color={UPLOAD_MODAL_COLOR_TEXT_MUTED} />
                          <Text style={styles.uploadWorkflowGhostButtonText}> 
                            Full screen
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={resetUploadStampPlacement}
                          disabled={isSubmittingNew}
                          style={({ hovered }: any) => [
                            styles.uploadStampPlacementResetButton,
                            styles.uploadWorkflowGhostButton,
                            hovered && !isSubmittingNew ? styles.uploadWorkflowGhostButtonHover : null,
                            isSubmittingNew && { opacity: 0.6 },
                          ]}
                        >
                          <Text style={styles.uploadWorkflowGhostButtonText}>Reset</Text>
                        </Pressable>
                      </View>
                    </View>

                    {renderUploadPreviewZoomControls()}

                    {renderStampScaleControls()}

                    {isStampPlacementFullscreen ? (
                      <View
                        style={[
                          styles.uploadStampPlacementInlineNotice,
                          styles.uploadWorkflowInlineNotice,
                        ]}
                      >
                        <Ionicons name="expand-outline" size={16} color={UPLOAD_MODAL_COLOR_PRIMARY} />
                        <Text style={[styles.uploadStampPlacementInlineNoticeText, styles.uploadWorkflowSectionHint]}> 
                          Full-screen precision placement is open.
                        </Text>
                      </View>
                    ) : (
                      renderStampPlacementTrack(Math.max(320, Math.min(620, viewportHeight * 0.6)))
                    )}

                    <Text style={[styles.uploadStampPlacementMeta, { color: UPLOAD_MODAL_COLOR_TEXT_MUTED }]}> 
                      Left {Math.round(uploadStampPlacement.x * 100)}% • Top {Math.round(uploadStampPlacement.y * 100)}% • Size {Math.round(uploadStampScale * 100)}%
                    </Text>
                  </View>
                ) : null}

                </ScrollView>

                <View style={styles.uploadWorkflowFooter}> 
                  {singleUploadProgress ? (
                    <View style={styles.uploadWorkflowProgressCard}>
                      <View style={styles.uploadWorkflowProgressHeader}>
                        <Text style={styles.uploadWorkflowProgressLabel} numberOfLines={1}>
                          {singleUploadProgress.currentLabel}
                        </Text>
                        <Text style={styles.uploadWorkflowProgressPercent}>
                          {Math.round(displaySingleUploadProgressPercent)}%
                        </Text>
                      </View>
                      <View style={styles.uploadWorkflowProgressTrack}>
                        <View
                          style={[
                            styles.uploadWorkflowProgressFill,
                            { width: `${Math.round(displaySingleUploadProgressPercent)}%` },
                          ]}
                        />
                      </View>
                    </View>
                  ) : null}
                  <Pressable
                    ref={uploadCancelButtonRef}
                    nativeID={UPLOAD_MODAL_IDS.cancelButton.slice(1)}
                    onPress={closeNewDialog}
                    disabled={isSubmittingNew}
                    style={({ hovered }: any) => [
                      styles.uploadWorkflowFooterButton,
                      styles.uploadWorkflowFooterCancelButton,
                      hovered ? styles.uploadWorkflowGhostButtonHover : null,
                      isSubmittingNew ? { opacity: 0.6 } : null,
                    ]}
                  >
                    <Text style={styles.uploadWorkflowFooterCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    ref={uploadSubmitButtonRef}
                    nativeID={UPLOAD_MODAL_IDS.submitButton.slice(1)}
                    onPress={() => void handleUploadSelectedFile()}
                    disabled={!pendingUploadAsset || isSubmittingNew}
                    style={({ hovered }: any) => [
                      styles.uploadWorkflowFooterButton,
                      styles.uploadWorkflowFooterUploadButton,
                      hovered ? styles.uploadWorkflowFooterUploadButtonHover : null,
                      (!pendingUploadAsset || isSubmittingNew) && { opacity: 0.6 },
                    ]}
                  >
                    <Text style={styles.uploadWorkflowFooterUploadText}>
                      {isSubmittingNew ? 'Uploading...' : 'Upload'}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}

            {newDialogStep === 'uploadBac' ? (
              <>
                <Text style={styles.uploadWorkflowTitle}>Upload BAC document</Text>

                <ScrollView
                  style={[styles.uploadModalScroll, styles.uploadWorkflowBody]}
                  contentContainerStyle={[styles.uploadModalScrollContent, styles.uploadWorkflowBodyContent]}
                  showsVerticalScrollIndicator={false}
                >
                  <TextInput
                    value={uploadName}
                    onChangeText={setUploadName}
                    placeholder="File name"
                    placeholderTextColor={UPLOAD_MODAL_COLOR_TEXT_MUTED}
                    autoFocus
                    selectTextOnFocus
                    style={[styles.folderInput, styles.uploadWorkflowInput]}
                  />

                  <Pressable
                    {...(Platform.OS === 'web'
                      ? ({
                          onDragEnter: (event: any) => {
                            event.preventDefault();
                            event.stopPropagation?.();
                            if (!isSubmittingNew) {
                              setIsUploadDragActive(true);
                            }
                          },
                          onDragOver: (event: any) => {
                            event.preventDefault();
                            event.stopPropagation?.();
                            if (!isSubmittingNew) {
                              setIsUploadDragActive(true);
                            }
                          },
                          onDragLeave: (event: any) => {
                            event.preventDefault();
                            event.stopPropagation?.();
                            setIsUploadDragActive(false);
                          },
                          onDrop: handleUploadDrop,
                        } as any)
                      : {})}
                    onPress={handlePickUploadFile}
                    style={[
                      styles.uploadPicker,
                      styles.uploadWorkflowPicker,
                      {
                        borderColor: isUploadDragActive ? UPLOAD_MODAL_COLOR_PRIMARY : UPLOAD_MODAL_COLOR_BORDER,
                        borderStyle: isUploadDragActive || !pendingUploadAsset ? 'dashed' : 'solid',
                        backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
                      },
                    ]}
                  >
                    <Ionicons name={pendingUploadAsset ? 'document-text-outline' : 'archive-outline'} size={18} color={UPLOAD_MODAL_COLOR_PRIMARY} />
                    <View style={styles.uploadPickerMeta}>
                      <Text style={[styles.uploadPickerText, { color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY }]} numberOfLines={1}>
                        {pendingUploadAsset ? pendingUploadAsset.name : 'Select BAC document'}
                      </Text>
                      <Text style={[styles.uploadPickerHint, { color: UPLOAD_MODAL_COLOR_TEXT_MUTED }]}>The archive path is generated automatically</Text>
                    </View>
                  </Pressable>

                  <TextInput
                    value={bacDocumentYear}
                    onChangeText={setBacDocumentYear}
                    placeholder="Year"
                    placeholderTextColor={UPLOAD_MODAL_COLOR_TEXT_MUTED}
                    keyboardType="number-pad"
                    style={[styles.folderInput, styles.uploadWorkflowInput]}
                  />

                  <View style={styles.procurementChipRow}>
                    {BAC_PROCUREMENT_TYPE_OPTIONS.map((option) => {
                      const active = bacProcurementType === option;
                      return (
                        <Pressable
                          key={option}
                          onPress={() => setBacProcurementType(option)}
                          style={[
                            styles.procurementChip,
                            active ? styles.procurementChipActive : null,
                          ]}
                        >
                          <Text style={active ? styles.procurementChipTextActive : styles.procurementChipText}>{option}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.uploadProjectInputWrap}>
                    <TextInput
                      value={bacProjectName}
                      onChangeText={(value) => {
                        setBacProjectName(value);
                        setShowBacProjectSuggestions(true);
                      }}
                      onFocus={() => setShowBacProjectSuggestions(true)}
                      onBlur={() => {
                        setTimeout(() => setShowBacProjectSuggestions(false), 120);
                      }}
                      placeholder="Search project name"
                      placeholderTextColor={UPLOAD_MODAL_COLOR_TEXT_MUTED}
                      style={[styles.folderInput, styles.uploadWorkflowInput]}
                    />
                    {showBacProjectSuggestions && filteredBacProjectSuggestions.length > 0 ? (
                      <View
                        style={[
                          styles.uploadSuggestionList,
                          styles.uploadWorkflowSuggestionList,
                          styles.uploadProjectSuggestionList,
                        ]}
                      >
                        <ScrollView
                          keyboardShouldPersistTaps="handled"
                          nestedScrollEnabled
                          scrollEnabled={filteredBacProjectSuggestions.length > 3}
                          showsVerticalScrollIndicator={filteredBacProjectSuggestions.length > 3}
                        >
                          {filteredBacProjectSuggestions.map((suggestion) => (
                            <Pressable
                              key={suggestion}
                              onPress={() => {
                                setBacProjectName(suggestion);
                                setShowBacProjectSuggestions(false);
                              }}
                              style={({ hovered }: any) => [
                                styles.uploadSuggestionItem,
                                hovered ? styles.uploadWorkflowGhostButtonHover : null,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.uploadSuggestionText,
                                  { color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY },
                                ]}
                              >
                                {suggestion}
                              </Text>
                            </Pressable>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}
                  </View>
                  <TextInput
                    value={bacResolutionNumber}
                    onChangeText={setBacResolutionNumber}
                    placeholder="BAC resolution number"
                    placeholderTextColor={UPLOAD_MODAL_COLOR_TEXT_MUTED}
                    style={[styles.folderInput, styles.uploadWorkflowInput]}
                  />
                  <View style={styles.uploadProjectInputWrap}>
                    <TextInput
                      value={bacSupplierContractor}
                      onChangeText={(value) => {
                        setBacSupplierContractor(value);
                        setShowBacSupplierSuggestions(value.trim().length > 0);
                      }}
                      onFocus={() => setShowBacSupplierSuggestions(bacSupplierContractor.trim().length > 0)}
                      onBlur={() => {
                        setTimeout(() => setShowBacSupplierSuggestions(false), 120);
                      }}
                      placeholder="Supplier/Contractor"
                      placeholderTextColor={UPLOAD_MODAL_COLOR_TEXT_MUTED}
                      style={[styles.folderInput, styles.uploadWorkflowInput]}
                    />
                    {showBacSupplierSuggestions && filteredBacSupplierSuggestions.length > 0 ? (
                      <View
                        style={[
                          styles.uploadSuggestionList,
                          styles.uploadWorkflowSuggestionList,
                          styles.uploadProjectSuggestionList,
                        ]}
                      >
                        <ScrollView
                          keyboardShouldPersistTaps="handled"
                          nestedScrollEnabled
                          scrollEnabled={filteredBacSupplierSuggestions.length > 3}
                          showsVerticalScrollIndicator={filteredBacSupplierSuggestions.length > 3}
                        >
                          {filteredBacSupplierSuggestions.map((suggestion) => (
                            <Pressable
                              key={suggestion}
                              onPress={() => {
                                setBacSupplierContractor(suggestion);
                                setShowBacSupplierSuggestions(false);
                              }}
                              style={({ hovered }: any) => [
                                styles.uploadSuggestionItem,
                                hovered ? styles.uploadWorkflowGhostButtonHover : null,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.uploadSuggestionText,
                                  { color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY },
                                ]}
                              >
                                {suggestion}
                              </Text>
                            </Pressable>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}
                  </View>
                  <View style={[styles.uploadWorkflowFlatCard, styles.bacDatePickerCard]}>
                    <View style={styles.bacDatePickerHeader}>
                      <View style={styles.bacDatePickerCopy}>
                        <Text style={styles.uploadWorkflowSectionTitle}>Document date picker</Text>
                        <Text style={styles.uploadWorkflowSectionHint}>
                          Pick or type the document date in one place.
                        </Text>
                      </View>
                      <View style={styles.bacDateBadge}>
                        <Ionicons name="calendar-outline" size={14} color={UPLOAD_MODAL_COLOR_PRIMARY} />
                        <Text style={styles.bacDateBadgeText}>{bacDocumentDateLabel}</Text>
                      </View>
                    </View>

                    {Platform.OS === 'web' ? (
                      <>
                        <input
                          ref={bacDatePickerInputRef}
                          type="date"
                          value={bacDocumentDate}
                          onChange={(event) => setBacDocumentDate(event.currentTarget.value)}
                          aria-label="BAC document date"
                          style={{
                            width: '100%',
                            minHeight: 44,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderStyle: 'solid',
                            borderColor: UPLOAD_MODAL_COLOR_BORDER,
                            backgroundColor: UPLOAD_MODAL_COLOR_SURFACE_RAISED,
                            color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
                            paddingLeft: 16,
                            paddingRight: 16,
                            fontSize: 14,
                            fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
                            outline: 'none',
                          }}
                        />
                        <View style={styles.bacDatePickerActions}>
                          <Pressable
                            onPress={openBacDatePicker}
                            disabled={isSubmittingNew}
                            style={({ hovered }: any) => [
                              styles.bacDatePickerActionButton,
                              styles.uploadWorkflowGhostButton,
                              hovered && !isSubmittingNew ? styles.uploadWorkflowGhostButtonHover : null,
                              isSubmittingNew ? { opacity: 0.6 } : null,
                            ]}
                          >
                            <Ionicons name="calendar-clear-outline" size={16} color={UPLOAD_MODAL_COLOR_TEXT_MUTED} />
                            <Text style={styles.uploadWorkflowGhostButtonText}>Open calendar</Text>
                          </Pressable>
                          <Pressable
                            onPress={handleUseTodayForBacDate}
                            disabled={isSubmittingNew}
                            style={({ hovered }: any) => [
                              styles.bacDatePickerActionButton,
                              styles.uploadWorkflowGhostButton,
                              hovered && !isSubmittingNew ? styles.uploadWorkflowGhostButtonHover : null,
                              isSubmittingNew ? { opacity: 0.6 } : null,
                            ]}
                          >
                            <Ionicons name="today-outline" size={16} color={UPLOAD_MODAL_COLOR_TEXT_MUTED} />
                            <Text style={styles.uploadWorkflowGhostButtonText}>Use today</Text>
                          </Pressable>
                          {bacDocumentDate ? (
                            <Pressable
                              onPress={() => setBacDocumentDate('')}
                              disabled={isSubmittingNew}
                              style={({ hovered }: any) => [
                                styles.bacDatePickerActionButton,
                                styles.uploadWorkflowGhostButton,
                                hovered && !isSubmittingNew ? styles.uploadWorkflowGhostButtonHover : null,
                                isSubmittingNew ? { opacity: 0.6 } : null,
                              ]}
                            >
                              <Ionicons name="close-circle-outline" size={16} color={UPLOAD_MODAL_COLOR_TEXT_MUTED} />
                              <Text style={styles.uploadWorkflowGhostButtonText}>Clear</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </>
                    ) : (
                      <View style={styles.bacDatePickerActions}>
                        <Pressable
                          onPress={handleUseTodayForBacDate}
                          disabled={isSubmittingNew}
                          style={({ hovered }: any) => [
                            styles.bacDatePickerActionButton,
                            styles.uploadWorkflowGhostButton,
                            hovered && !isSubmittingNew ? styles.uploadWorkflowGhostButtonHover : null,
                            isSubmittingNew ? { opacity: 0.6 } : null,
                          ]}
                        >
                          <Ionicons name="today-outline" size={16} color={UPLOAD_MODAL_COLOR_TEXT_MUTED} />
                          <Text style={styles.uploadWorkflowGhostButtonText}>Use today</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                </ScrollView>

                <View style={styles.uploadWorkflowFooter}>
                  {singleUploadProgress ? (
                    <View style={styles.uploadWorkflowProgressCard}>
                      <View style={styles.uploadWorkflowProgressHeader}>
                        <Text style={styles.uploadWorkflowProgressLabel} numberOfLines={1}>
                          {singleUploadProgress.currentLabel}
                        </Text>
                        <Text style={styles.uploadWorkflowProgressPercent}>
                          {Math.round(displaySingleUploadProgressPercent)}%
                        </Text>
                      </View>
                      <View style={styles.uploadWorkflowProgressTrack}>
                        <View
                          style={[
                            styles.uploadWorkflowProgressFill,
                            { width: `${Math.round(displaySingleUploadProgressPercent)}%` },
                          ]}
                        />
                      </View>
                    </View>
                  ) : null}
                  <Pressable
                    onPress={closeNewDialog}
                    disabled={isSubmittingNew}
                    style={[
                      styles.uploadWorkflowFooterButton,
                      styles.uploadWorkflowFooterCancelButton,
                      isSubmittingNew ? { opacity: 0.6 } : null,
                    ]}
                  >
                    <Text style={styles.uploadWorkflowFooterCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleUploadBacDocument()}
                    disabled={!pendingUploadAsset || isSubmittingNew}
                    style={[
                      styles.uploadWorkflowFooterButton,
                      styles.uploadWorkflowFooterUploadButton,
                      (!pendingUploadAsset || isSubmittingNew) && { opacity: 0.6 },
                    ]}
                  >
                    <Text style={styles.uploadWorkflowFooterUploadText}>{isSubmittingNew ? 'Uploading...' : 'Upload BAC'}</Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={
          showNewDialog &&
          newDialogStep === 'upload' &&
          uploadShouldStamp &&
          isPendingUploadPdf &&
          isStampPlacementFullscreen
        }
        transparent
        animationType="fade"
        onRequestClose={closeStampPlacementFullscreen}
      >
        <Pressable
          style={styles.stampPlacementFullscreenOverlay}
          onPress={closeStampPlacementFullscreen}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            style={[
              styles.stampPlacementFullscreenCard,
              {
                maxHeight: Math.max(420, viewportHeight - spacing.lg * 2),
              },
            ]}
          >
            <View style={styles.stampPlacementFullscreenHeader}>
              <View style={styles.stampPlacementFullscreenHeaderText}>
                <Text style={styles.stampPlacementFullscreenTitle}> 
                  Signature placement preview
                </Text>
                <Text style={styles.stampPlacementFullscreenHint}> 
                  Place your actual signature on the last PDF page with more precision.
                </Text>
              </View>

              <View style={styles.stampPlacementFullscreenActions}>
                <Pressable
                  onPress={resetUploadStampPlacement}
                  disabled={isSubmittingNew}
                  style={({ hovered }: any) => [
                    styles.stampPlacementFullscreenActionButton,
                    styles.stampPlacementFullscreenActionButtonGhost,
                    hovered && !isSubmittingNew ? styles.stampPlacementFullscreenActionButtonGhostHover : null,
                    isSubmittingNew && { opacity: 0.6 },
                  ]}
                >
                  <Text style={styles.stampPlacementFullscreenActionTextGhost}> 
                    Reset
                  </Text>
                </Pressable>

                <Pressable
                  onPress={closeStampPlacementFullscreen}
                  style={({ hovered }: any) => [
                    styles.stampPlacementFullscreenActionButton,
                    styles.stampPlacementFullscreenActionButtonSolid,
                    hovered && { opacity: 0.92 },
                  ]}
                >
                  <Text style={styles.stampPlacementFullscreenActionTextSolid}> 
                    Done
                  </Text>
                </Pressable>
              </View>
            </View>

            <ScrollView
              style={styles.stampPlacementFullscreenBody}
              contentContainerStyle={styles.stampPlacementFullscreenBodyContent}
              showsVerticalScrollIndicator={false}
            >
              {renderFullscreenPreviewZoomControls()}

              {renderFullscreenSignatureSizeControls()}

              {renderStampPlacementTrack(fullscreenStampTrackHeight)}

              <Text style={styles.signaturePreviewPlacementMeta}> 
                Left {Math.round(uploadStampPlacement.x * 100)}% • Top {Math.round(uploadStampPlacement.y * 100)}% • Size {Math.round(uploadStampScale * 100)}%
              </Text>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {isDeletePending && deleteProgress ? (
        <View style={styles.deleteOverlay} pointerEvents="auto">
          <View
            style={[
              styles.deleteStatusCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.deleteStatusOrb,
                {
                  borderColor: theme.colors.danger,
                  backgroundColor: theme.colors.dangerLight,
                  transform: [{ scale: deletePulseAnim }],
                },
              ]}
            >
              <Animated.View style={{ transform: [{ rotate: deleteIconRotate }] }}>
                <Ionicons name="trash-outline" size={22} color={theme.colors.danger} />
              </Animated.View>
            </Animated.View>

            <Text style={[styles.deleteStatusTitle, { color: theme.colors.text }]}>Moving to bin...</Text>

            <Text
              style={[styles.deleteStatusCurrentItem, { color: theme.colors.textSecondary }]}
              numberOfLines={1}
            >
              {deleteProgress.currentItemLabel}
            </Text>

            <View
              style={[
                styles.deleteStatusTrack,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                },
              ]}
            >
              <View
                style={[
                  styles.deleteStatusFill,
                  {
                    width: `${deleteProgressPercent}%`,
                    backgroundColor: theme.colors.danger,
                  },
                ]}
              />
            </View>

            <Text style={[styles.deleteStatusMeta, { color: theme.colors.textSecondary }]}> 
              {deleteProgress.completed}/{deleteProgress.total} processed • {deleteProgress.successful} moved
              {deleteProgress.failed > 0 ? ` • ${deleteProgress.failed} failed` : ''}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  controlsWrap: {
    gap: spacing.sm,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
    minHeight: 34,
  },
  breadcrumbBackButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  breadcrumbItemPressable: {
    minHeight: 28,
    justifyContent: 'center',
    borderRadius: borderRadius.sm,
    paddingHorizontal: 2,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  breadcrumbItemText: {
    fontSize: 15,
  },
  breadcrumbItemCurrent: {
    fontWeight: '600',
    maxWidth: 420,
  },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  controlsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    zIndex: 30,
  },
  controlsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  selectionModeButton: {
    minHeight: 36,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  selectionModeButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  selectionActionBar: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  selectionActionMeta: {
    fontSize: 13,
    fontWeight: '500',
  },
  selectionActionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  selectionActionButton: {
    minHeight: 32,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  selectionActionDangerButton: {
    minHeight: 32,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  selectionActionButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  filterChipWrap: {
    position: 'relative',
  },
  filterChipWrapOpen: {
    zIndex: 70,
  },
  filterChip: {
    height: 40,
    minWidth: 116,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'space-between',
    flexDirection: 'row',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  filterDropdown: {
    position: 'absolute',
    top: 44,
    left: 0,
    minWidth: 180,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    ...shadow.lg,
    zIndex: 50,
  },
  filterDropdownItem: {
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  filterDropdownItemText: {
    fontSize: 13,
    fontWeight: '500',
  },
  viewSwitcher: {
    borderWidth: 1,
    borderRadius: borderRadius.round,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  viewSwitcherButton: {
    width: 42,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  infoButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderUploadStatusCard: {
    minWidth: 220,
    maxWidth: 300,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    gap: spacing.xs,
    ...WEB_NO_SELECT,
  },
  folderUploadStatusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  folderUploadStatusTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minWidth: 0,
    flex: 1,
  },
  folderUploadStatusHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  folderUploadStatusTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  folderUploadStatusPercent: {
    fontSize: 12,
    fontWeight: '700',
  },
  folderUploadCancelButton: {
    minHeight: 24,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  folderUploadCancelButtonText: {
    fontSize: 10,
    fontWeight: '700',
  },
  folderUploadStatusCurrentFile: {
    fontSize: 11,
  },
  folderUploadStatusTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  folderUploadStatusFill: {
    height: 6,
    borderRadius: 999,
  },
  folderUploadStatusMeta: {
    fontSize: 11,
  },
  deleteOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MODAL_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 140,
  },
  deleteStatusCard: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
    ...shadow.lg,
  },
  deleteStatusOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteStatusTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  deleteStatusCurrentItem: {
    width: '100%',
    textAlign: 'center',
    fontSize: 12,
  },
  deleteStatusTrack: {
    width: '100%',
    height: 8,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
  },
  deleteStatusFill: {
    height: '100%',
    borderRadius: borderRadius.round,
  },
  deleteStatusMeta: {
    fontSize: 12,
    textAlign: 'center',
  },
  loadingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: spacing.sm,
    fontSize: 13,
  },
  driveSkeletonGridContent: {
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  driveSkeletonToolbar: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  driveSkeletonChip: {
    width: 104,
    height: 18,
    borderRadius: borderRadius.round,
  },
  driveSkeletonChipWide: {
    width: 164,
    height: 14,
    borderRadius: borderRadius.round,
  },
  driveSkeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  driveSkeletonCard: {
    width: 220,
    minHeight: 144,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.md,
  },
  driveSkeletonCardIcon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.lg,
  },
  driveSkeletonCardLines: {
    gap: spacing.sm,
  },
  driveSkeletonLinePrimary: {
    width: '74%',
    height: 14,
    borderRadius: borderRadius.round,
  },
  driveSkeletonLineSecondary: {
    width: '48%',
    height: 10,
    borderRadius: borderRadius.round,
  },
  driveSkeletonTableContent: {
    paddingBottom: spacing.xl,
  },
  driveSkeletonHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.xs,
  },
  driveSkeletonHeaderName: {
    flex: 1.8,
    height: 14,
    borderRadius: borderRadius.round,
  },
  driveSkeletonHeaderMeta: {
    flex: 1,
    height: 12,
    borderRadius: borderRadius.round,
  },
  driveSkeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm,
  },
  driveSkeletonRowMain: {
    flex: 1.8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  driveSkeletonRowIcon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.lg,
  },
  driveSkeletonRowText: {
    flex: 1,
    gap: spacing.xs,
  },
  driveSkeletonMetaBlock: {
    flex: 1,
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
  driveSkeletonMetaLine: {
    width: '78%',
    height: 12,
    borderRadius: borderRadius.round,
  },
  driveSkeletonMetaLineShort: {
    width: '52%',
    height: 12,
    borderRadius: borderRadius.round,
  },
  homeFileTableContent: {
    paddingBottom: spacing.xl,
  },
  homeHero: {
    marginBottom: spacing.md,
  },
  homeHeroTitle: {
    fontSize: 22,
    fontWeight: '500',
    letterSpacing: -0.4,
  },
  homeSection: {
    marginBottom: spacing.lg,
  },
  homeSectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  homeSectionTitle: {
    fontSize: 16,
    fontWeight: '500',
  },
  homeFolderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: spacing.md,
  },
  homeFolderCard: {
    minHeight: 72,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    flexGrow: 0,
    flexShrink: 0,
    alignItems: 'center',
    gap: spacing.sm,
    ...WEB_NO_SELECT,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  homeFolderSpacer: {
    minHeight: 0,
    flexGrow: 0,
    flexShrink: 0,
  },
  homeFolderMeta: {
    flex: 1,
    minWidth: 0,
  },
  homeFolderName: {
    fontSize: 15,
    fontWeight: '500',
  },
  homeFolderLocation: {
    marginTop: 2,
    fontSize: 12,
  },
  homeSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  homeFileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    minHeight: 42,
  },
  homeNameHeader: {
    flex: 2,
    fontSize: 13,
    fontWeight: '600',
  },
  homeReasonHeader: {
    width: 300,
    fontSize: 13,
    fontWeight: '600',
  },
  homeOwnerHeader: {
    width: 170,
    fontSize: 13,
    fontWeight: '600',
  },
  homeLocationHeader: {
    width: 180,
    fontSize: 13,
    fontWeight: '600',
  },
  homeFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    minHeight: 58,
    ...WEB_NO_SELECT,
  },
  homeNameCol: {
    flex: 2,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  homeNameText: {
    flex: 1,
    fontSize: 15,
  },
  homeReasonCol: {
    width: 300,
    fontSize: 15,
  },
  homeOwnerCol: {
    width: 170,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  homeLocationCol: {
    width: 180,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  homeLocationText: {
    flex: 1,
    fontSize: 15,
  },
  tableContent: {
    paddingBottom: spacing.xl,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: spacing.sm,
  },
  headerSelectButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  headerPressableName: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerName: {
    fontSize: 13,
    fontWeight: '600',
  },
  headerOwner: {
    width: 210,
    fontSize: 13,
    fontWeight: '600',
  },
  headerDocumentDate: {
    width: 170,
    fontSize: 13,
    fontWeight: '600',
  },
  headerModifiedPressable: {
    width: 230,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerModified: {
    fontSize: 13,
    fontWeight: '600',
  },
  headerSizePressable: {
    width: 130,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerSize: {
    fontSize: 13,
    fontWeight: '600',
  },
  headerMenuSpace: {
    width: 34,
  },
  headerInlineActionSpace: {
    width: 136,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    minHeight: 58,
    ...WEB_NO_SELECT,
  },
  rowSelectButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  colName: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minWidth: 0,
  },
  rowNameWrap: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    fontSize: 16,
  },
  rowBiddingTag: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '700',
  },
  colOwner: {
    width: 210,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  colDocumentDate: {
    width: 170,
    fontSize: 15,
  },
  ownerAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarText: {
    fontSize: 12,
    fontWeight: '600',
  },
  rowMeta: {
    fontSize: 15,
  },
  colModified: {
    width: 230,
    fontSize: 15,
  },
  colSize: {
    width: 130,
    fontSize: 15,
  },
  rowInlineActions: {
    width: 136,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  rowInlineActionButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  rowMenuButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  gridContent: {
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  gridRow: {
    gap: spacing.md,
    marginBottom: spacing.md,
    justifyContent: 'flex-start',
  },
  gridCard: {
    minWidth: 0,
    minHeight: 132,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
    position: 'relative',
    ...WEB_NO_SELECT,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  gridSelectButton: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'color-mix(in srgb, var(--color-surface) 92%, transparent)',
    zIndex: 2,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  gridSpacer: {
    minHeight: 0,
    flexGrow: 0,
    flexShrink: 0,
  },
  gridName: {
    fontSize: 14,
    fontWeight: '600',
  },
  gridBiddingTag: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: -2,
  },
  gridMeta: {
    fontSize: 12,
  },
  emptyContent: {
    flexGrow: 1,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.xxxl,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  emptySubtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
  },
  contextOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 70,
  },
  contextMenu: {
    position: 'absolute',
    width: 216,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
    ...shadow.lg,
  },
  contextAction: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  contextActionText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  contextDivider: {
    borderBottomWidth: 1,
  },
  newModalOverlay: {
    flex: 1,
    backgroundColor: UPLOAD_MODAL_COLOR_BACKDROP,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    zIndex: 80,
  },
  newModalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  newModalUploadCard: {
    maxWidth: 980,
    width: '100%',
    padding: 24,
    gap: 12,
    overflow: 'hidden',
    ...MODAL_SURFACE_SHADOW,
  },
  uploadWorkflowTitle: {
    marginBottom: 0,
    color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
    fontSize: 20,
    fontWeight: '700',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  newModalTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  renameModalHint: {
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
    fontSize: 13,
  },
  newAction: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  uploadChoiceAction: {
    minHeight: 72,
    borderColor: UPLOAD_MODAL_COLOR_PANEL_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
  },
  uploadChoiceActionCopy: {
    flex: 1,
    minWidth: 0,
  },
  newActionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  newModalCancelButton: {
    alignSelf: 'flex-end',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  newModalCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  folderInput: {
    height: 48,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: 15,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  newFolderBiddingRow: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  newFolderBiddingCopy: {
    flex: 1,
    minWidth: 0,
  },
  newFolderBiddingTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  newFolderBiddingHint: {
    marginTop: 2,
    fontSize: 12,
  },
  newFolderBidInput: {
    marginTop: spacing.xs,
  },
  uploadDescriptionInput: {
    minHeight: 112,
    paddingTop: spacing.sm,
    textAlignVertical: 'top',
    marginTop: 0,
  },
  uploadModalScroll: {
    flex: 1,
  },
  uploadModalScrollContent: {
    gap: 12,
    paddingBottom: 12,
  },
  uploadWorkflowBody: {
    marginTop: 0,
  },
  uploadWorkflowBodyContent: {
    gap: 12,
    paddingBottom: 12,
  },
  uploadWorkflowInput: {
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
    borderRadius: 10,
    ...Platform.select({
      web: {
        fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
        transition: `border-color ${UPLOAD_MODAL_FAST_TRANSITION}` as any,
      },
    }),
  },
  uploadWorkflowDescriptionInput: {
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
    borderRadius: 10,
    ...Platform.select({
      web: {
        fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
        transition: `border-color ${UPLOAD_MODAL_FAST_TRANSITION}` as any,
      },
    }),
  },
  uploadWorkflowDescriptionInputFocused: {
    borderColor: UPLOAD_MODAL_COLOR_PRIMARY,
  },
  uploadWorkflowSuggestionList: {
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE_RAISED,
  },
  uploadWorkflowPicker: {
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    borderRadius: 10,
    ...Platform.select({
      web: {
        transition: `background-color ${UPLOAD_MODAL_FAST_TRANSITION}, border-color ${UPLOAD_MODAL_FAST_TRANSITION}` as any,
      },
    }),
  },
  uploadWorkflowFlatCard: {
    borderWidth: 1,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    borderRadius: 10,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
    padding: 12,
    gap: 12,
  },
  uploadWorkflowSectionTitle: {
    color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadWorkflowSectionHint: {
    color: UPLOAD_MODAL_COLOR_TEXT_MUTED,
    fontSize: 12,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadWorkflowStatus: {
    color: UPLOAD_MODAL_COLOR_ACCENT,
  },
  uploadWorkflowGhostButton: {
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
    ...Platform.select({
      web: {
        transition: `background-color ${UPLOAD_MODAL_FAST_TRANSITION}, border-color ${UPLOAD_MODAL_FAST_TRANSITION}` as any,
      },
    }),
  },
  uploadWorkflowGhostButtonHover: {
    backgroundColor: 'color-mix(in srgb, var(--color-surface-raised) 82%, var(--color-primary) 18%)',
  },
  uploadWorkflowGhostButtonText: {
    color: UPLOAD_MODAL_COLOR_TEXT_MUTED,
    fontSize: 12,
    fontWeight: '600',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  bacDatePickerCard: {
    gap: spacing.sm,
  },
  bacDatePickerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  bacDatePickerCopy: {
    flex: 1,
    minWidth: 180,
    gap: 2,
  },
  bacDateBadge: {
    minHeight: 30,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE_RAISED,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bacDateBadgeText: {
    color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
    fontSize: 12,
    fontWeight: '600',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  bacDatePickerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  bacDatePickerActionButton: {
    minHeight: 34,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  uploadWorkflowInlineNotice: {
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
  },
  uploadWorkflowFooter: {
    marginTop: 0,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: UPLOAD_MODAL_COLOR_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_PANEL_FOOTER,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 12,
    ...Platform.select({
      web: {
        position: 'sticky' as any,
        bottom: 0,
        zIndex: 4,
      },
    }),
  },
  uploadWorkflowFooterButton: {
    minWidth: 108,
    height: 40,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    ...Platform.select({
      web: {
        transition: `all ${UPLOAD_MODAL_FAST_TRANSITION}` as any,
        cursor: 'pointer' as any,
      },
    }),
  },
  uploadWorkflowProgressCard: {
    width: '100%',
    marginBottom: 4,
    gap: 8,
  },
  uploadWorkflowProgressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  uploadWorkflowProgressLabel: {
    flex: 1,
    color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
    fontSize: 13,
    fontWeight: '600',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadWorkflowProgressPercent: {
    color: UPLOAD_MODAL_COLOR_PRIMARY,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadWorkflowProgressTrack: {
    width: '100%',
    height: 10,
    borderRadius: borderRadius.round,
    backgroundColor: 'color-mix(in srgb, var(--color-border) 65%, white 35%)',
    overflow: 'hidden',
  },
  uploadWorkflowProgressFill: {
    height: '100%',
    borderRadius: borderRadius.round,
    backgroundColor: UPLOAD_MODAL_COLOR_PRIMARY,
  },
  uploadWorkflowFooterCancelButton: {
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
  },
  uploadWorkflowFooterCancelText: {
    color: UPLOAD_MODAL_COLOR_TEXT_MUTED,
    fontSize: 13,
    fontWeight: '600',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadWorkflowFooterUploadButton: {
    borderColor: UPLOAD_MODAL_COLOR_PRIMARY,
    backgroundColor: UPLOAD_MODAL_COLOR_PRIMARY,
  },
  uploadWorkflowFooterUploadButtonHover: {
    ...Platform.select({
      web: {
        filter: 'brightness(1.1)' as any,
      },
    }),
  },
  uploadWorkflowFooterUploadText: {
    color: UPLOAD_MODAL_COLOR_SURFACE,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadSuggestionList: {
    marginTop: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  uploadSuggestionItem: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  uploadSuggestionText: {
    fontSize: 13,
    fontWeight: '500',
  },
  uploadProjectInputWrap: {
    gap: spacing.xs,
  },
  uploadProjectSuggestionList: {
    maxHeight: 108,
  },
  uploadStampRow: {
    marginTop: 0,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  uploadStampMeta: {
    flex: 1,
    minWidth: 0,
  },
  uploadStampTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  uploadStampHint: {
    marginTop: 2,
    fontSize: 12,
  },
  uploadStampPlacementCard: {
    marginTop: 0,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: 12,
    gap: 12,
  },
  uploadStampPlacementHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  uploadStampPlacementHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  uploadStampPlacementHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  uploadStampPlacementTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  uploadStampPlacementHint: {
    marginTop: 2,
    fontSize: 12,
  },
  uploadStampPlacementStatus: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '500',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadStampScaleRow: {
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  uploadStampScaleRowCompact: {
    marginTop: 0,
  },
  uploadStampScaleLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  uploadStampScaleActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  uploadStampScaleButton: {
    width: 30,
    height: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  uploadStampScaleResetButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  uploadStampScaleResetButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  uploadStampScalePresetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  uploadStampScalePresetButton: {
    minHeight: 28,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  uploadStampScalePresetText: {
    fontSize: 12,
    fontWeight: '600',
  },
  signaturePreviewControlCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE_RAISED,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  signaturePreviewControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  signaturePreviewControlMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minWidth: 0,
  },
  signaturePreviewControlTitle: {
    color: UPLOAD_MODAL_COLOR_TEXT_PRIMARY,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  signaturePreviewControlBadge: {
    minHeight: 22,
    borderRadius: borderRadius.round,
    backgroundColor: UPLOAD_MODAL_COLOR_PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  signaturePreviewControlBadgeText: {
    color: UPLOAD_MODAL_COLOR_SURFACE,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  signaturePreviewSegmentedGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    borderRadius: borderRadius.round,
  },
  signaturePreviewSegmentButton: {
    minHeight: 30,
    borderWidth: 1,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
        transition: `all ${UPLOAD_MODAL_FAST_TRANSITION}` as any,
      },
    }),
  },
  signaturePreviewSegmentButtonFirst: {
    borderTopLeftRadius: borderRadius.round,
    borderBottomLeftRadius: borderRadius.round,
  },
  signaturePreviewSegmentButtonLast: {
    borderTopRightRadius: borderRadius.round,
    borderBottomRightRadius: borderRadius.round,
  },
  signaturePreviewSegmentButtonOverlap: {
    marginLeft: -1,
  },
  signaturePreviewSegmentButtonActive: {
    backgroundColor: UPLOAD_MODAL_COLOR_PRIMARY,
    borderColor: UPLOAD_MODAL_COLOR_PRIMARY,
    zIndex: 2,
  },
  signaturePreviewSegmentButtonInactive: {
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE_RAISED,
  },
  signaturePreviewSegmentButtonHover: {
    backgroundColor: 'color-mix(in srgb, var(--color-surface-raised) 80%, var(--color-primary) 20%)',
  },
  signaturePreviewSegmentButtonDisabled: {
    opacity: 0.5,
  },
  signaturePreviewSegmentButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: UPLOAD_MODAL_COLOR_TEXT_MUTED,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  signaturePreviewSegmentButtonTextActive: {
    color: UPLOAD_MODAL_COLOR_SURFACE,
  },
  signaturePreviewControlHelper: {
    fontSize: 11,
    color: UPLOAD_MODAL_COLOR_TEXT_MUTED,
    fontStyle: 'italic',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadStampPlacementFullscreenButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  uploadStampPlacementFullscreenButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  uploadStampPlacementResetButton: {
    minHeight: 30,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  uploadStampPlacementResetText: {
    fontSize: 12,
    fontWeight: '600',
  },
  uploadStampPlacementTrack: {
    minHeight: 228,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    position: 'relative',
  },
  uploadStampPlacementTrackScrollable: {
    ...Platform.select({
      web: {
        overflow: 'auto' as any,
      },
    }),
  },
  uploadStampPlacementCanvas: {
    position: 'relative',
  },
  uploadStampPlacementPreviewLayer: {
    position: 'absolute',
  },
  uploadStampPlacementPreviewPaper: {
    borderRadius: 8,
    overflow: 'hidden',
    ...Platform.select({
      web: {
        boxShadow:
          '0 10px 22px color-mix(in srgb, var(--color-text-primary) 24%, transparent)' as any,
      },
    }),
  },
  uploadStampPlacementPreviewImage: {
    width: '100%',
    height: '100%',
  },
  uploadStampPlacementPreviewFallback: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  uploadStampPlacementPreviewFallbackText: {
    fontSize: 12,
    textAlign: 'center',
  },
  uploadStampPlacementPreviewFrame: {
    position: 'absolute',
    borderWidth: 1,
  },
  uploadStampPlacementLoadingOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  uploadStampPlacementLoadingText: {
    fontSize: 12,
  },
  uploadStampPlacementInlineNotice: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    minHeight: 54,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  uploadStampPlacementInlineNoticeText: {
    flex: 1,
    fontSize: 12,
  },
  uploadStampPlacementMarker: {
    position: 'absolute',
    width: STAMP_PLACEMENT_MARKER_WIDTH,
    height: STAMP_PLACEMENT_MARKER_HEIGHT,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'grab' as any,
      },
    }),
  },
  uploadStampPlacementMarkerImage: {
    width: '92%',
    height: '80%',
  },
  uploadStampPlacementMarkerImageLight: {
    opacity: 0.72,
  },
  uploadStampPlacementMarkerImageWatermark: {
    opacity: 0.62,
  },
  uploadStampPlacementMarkerDragIconWrap: {
    position: 'absolute',
    top: 2,
    right: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'color-mix(in srgb, var(--color-surface) 82%, transparent)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadStampPlacementMarkerTooltip: {
    position: 'absolute',
    width: 128,
    minHeight: 24,
    borderRadius: borderRadius.round,
    backgroundColor: 'color-mix(in srgb, var(--color-text-primary) 88%, transparent)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  uploadStampPlacementMarkerTooltipText: {
    fontSize: 11,
    color: UPLOAD_MODAL_COLOR_SURFACE,
    fontWeight: '600',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  uploadStampPlacementMarkerFallback: {
    flex: 1,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  uploadStampPlacementMarkerLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  uploadStampPlacementMeta: {
    fontSize: 12,
  },
  signaturePreviewPlacementMeta: {
    fontSize: 12,
    color: FULLSCREEN_PREVIEW_MODAL_MUTED,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  stampPlacementFullscreenOverlay: {
    flex: 1,
    backgroundColor: 'color-mix(in srgb, var(--color-text-primary) 54%, transparent)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    zIndex: 90,
  },
  stampPlacementFullscreenCard: {
    width: '100%',
    maxWidth: 1260,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: FULLSCREEN_PREVIEW_MODAL_BORDER,
    backgroundColor: FULLSCREEN_PREVIEW_MODAL_BG,
    padding: spacing.lg,
    gap: spacing.lg,
    overflow: 'hidden',
    ...MODAL_SURFACE_SHADOW,
  },
  stampPlacementFullscreenHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderLeftWidth: 4,
    borderLeftColor: FULLSCREEN_PREVIEW_MODAL_EMERALD,
    paddingLeft: spacing.md,
  },
  stampPlacementFullscreenHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  stampPlacementFullscreenTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: FULLSCREEN_PREVIEW_MODAL_TEXT,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  stampPlacementFullscreenHint: {
    marginTop: 4,
    fontSize: 13,
    color: FULLSCREEN_PREVIEW_MODAL_MUTED,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  stampPlacementFullscreenActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  stampPlacementFullscreenBody: {
    flexGrow: 0,
  },
  stampPlacementFullscreenBodyContent: {
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  stampPlacementFullscreenActionButton: {
    minHeight: 36,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  stampPlacementFullscreenActionButtonGhost: {
    borderColor: FULLSCREEN_PREVIEW_MODAL_BORDER,
    backgroundColor: 'color-mix(in srgb, var(--color-surface-raised) 66%, var(--color-primary) 34%)',
  },
  stampPlacementFullscreenActionButtonGhostHover: {
    backgroundColor: 'color-mix(in srgb, var(--color-surface-raised) 58%, var(--color-primary) 42%)',
  },
  stampPlacementFullscreenActionButtonSolid: {
    borderColor: FULLSCREEN_PREVIEW_MODAL_EMERALD,
    backgroundColor: FULLSCREEN_PREVIEW_MODAL_EMERALD,
  },
  stampPlacementFullscreenActionText: {
    fontSize: 13,
    fontWeight: '600',
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  stampPlacementFullscreenActionTextGhost: {
    fontSize: 13,
    fontWeight: '600',
    color: FULLSCREEN_PREVIEW_MODAL_TEXT,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  stampPlacementFullscreenActionTextSolid: {
    fontSize: 13,
    fontWeight: '600',
    color: FULLSCREEN_PREVIEW_MODAL_SURFACE,
    fontFamily: FULLSCREEN_PREVIEW_MODAL_FONT,
  },
  newModalActions: {
    marginTop: spacing.md,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  newModalButton: {
    minWidth: 92,
    height: 38,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  newModalButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  newModalButtonPrimaryText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  uploadPicker: {
    minHeight: 64,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  uploadPickerMeta: {
    flex: 1,
    minWidth: 0,
  },
  uploadPickerText: {
    fontSize: 13,
    fontWeight: '500',
  },
  uploadPickerHint: {
    marginTop: 2,
    fontSize: 12,
  },
  procurementChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  procurementChip: {
    borderWidth: 1,
    borderColor: UPLOAD_MODAL_COLOR_BORDER,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: UPLOAD_MODAL_COLOR_SURFACE,
  },
  procurementChipActive: {
    borderColor: UPLOAD_MODAL_COLOR_PRIMARY,
    backgroundColor: 'color-mix(in srgb, var(--color-primary) 18%, transparent)' as any,
  },
  procurementChipText: {
    color: UPLOAD_MODAL_COLOR_TEXT_MUTED,
    fontSize: 13,
    fontWeight: '500',
  },
  procurementChipTextActive: {
    color: UPLOAD_MODAL_COLOR_PRIMARY,
    fontSize: 13,
    fontWeight: '600',
  },
});

export default WebDriveScreen;
