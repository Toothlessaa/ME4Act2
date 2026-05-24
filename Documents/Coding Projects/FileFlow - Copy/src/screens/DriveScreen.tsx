/**
 * Drive Screen for FileFlow - Main file browser
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Animated,
  Easing,
  View,
  Text,
  FlatList,
  ScrollView,
  Pressable,
  StyleSheet,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Keyboard,
  Alert,
  Image,
  Platform,
  Switch,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, spacing, borderRadius, shadow, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../theme';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import type { FileTypeFilter, FolderItem, Item, ProcurementType, SortBy, SortOrder } from '@/types/file';
import { isFileItem } from '@/types/file';
import * as api from '../api/filesApi';
import { getCurrentUser } from '../config/mockServer';
import { getQueryClient } from '../hooks/useQueryClient';
import { FOLDER_CONTENTS_QUERY_KEY, FOLDER_PATH_QUERY_KEY, DRIVE_FOLDER_CACHE_STALE_TIME_MS } from '../hooks/useFolderContents';
import {
  canDeleteArchive,
  canCreateArchiveFolder,
  canRenameArchive,
  canShareArchive,
  canUploadArchive,
} from '../services/rbac';
import {
  buildFolderBiddingDescription,
  parsePhpBidPrice,
  sanitizeBidPriceInput,
} from '../services/folderBidding';

import FileItemRow from '../components/FileItemRow';
import Breadcrumb from '../components/Breadcrumb';
import LoadingSkeleton from '../components/LoadingSkeleton';
import EmptyState from '../components/EmptyState';
import ActionMenu from '../components/ActionMenu';
import ShareModal from '../components/ShareModal';
import QrScannerModal from '../components/QrScannerModal';
import { RenameItemModal } from '../components/RenameItemModal';
import type { DriveStackParamList, RootStackParamList } from '@/types/navigation';
import type { DriveScreenProps } from '@/types/ui/DriveScreenProps';

type UploadProgressState = {
  percent: number;
  label: string;
  fileName: string;
};

const FILE_TYPE_FILTER_OPTIONS: Array<{ key: FileTypeFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'folder', label: 'Folders' },
  { key: 'pdf', label: 'PDF' },
  { key: 'word', label: 'Word' },
  { key: 'sheet', label: 'Sheet' },
  { key: 'image', label: 'Image' },
  { key: 'video', label: 'Video' },
  { key: 'audio', label: 'Audio' },
  { key: 'archive', label: 'Archive' },
  { key: 'other', label: 'Other' },
];

const BAC_PROCUREMENT_TYPE_OPTIONS: ProcurementType[] = [
  'Goods',
  'Infrastructure',
  'Services',
  'Others',
];

const SUGGESTION_ITEM_HEIGHT = 44;
const SUGGESTION_VISIBLE_ITEMS = 3;

export const DriveScreen: React.FC<DriveScreenProps> = ({
  folderId = null,
  folderName,
}) => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { user, activeOrgView } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<DriveStackParamList>>();
  const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { width } = useWindowDimensions();
  const isEmployeeView = activeOrgView === 'employee';
  const archiveAccessSubject = useMemo(() => {
    if (!user) {
      return user;
    }

    if (user.orgRole === 'dept_head' && activeOrgView === 'employee') {
      return {
        ...user,
        orgRole: 'employee' as const,
      };
    }

    return user;
  }, [activeOrgView, user]);
  const canCreateFolders = !isEmployeeView && canCreateArchiveFolder(archiveAccessSubject);
  const canUploadFiles = canUploadArchive(archiveAccessSubject);
  const canWriteToArchive = canCreateFolders || canUploadFiles;
  const canRenameItems = canRenameArchive(archiveAccessSubject);
  const canDeleteItems = canDeleteArchive(archiveAccessSubject);
  const canShareItems = canShareArchive(archiveAccessSubject);

  // State
  const [items, setItems] = useState<Item[]>([]);
  const [breadcrumbPath, setBreadcrumbPath] = useState<FolderItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isGrid, setIsGrid] = useState(false);
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  // Multi-select state
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [isDeleting, setIsDeleting] = useState(false);

  const clearSelectionState = useCallback(() => {
    setIsSelectionMode(false);
    setSelectedItems(new Set());
  }, []);

  // Modals
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [showActionMenu, setShowActionMenu] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [showUploadTypeModal, setShowUploadTypeModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showBacUploadModal, setShowBacUploadModal] = useState(false);
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [showSortModal, setShowSortModal] = useState(false);
  const [showQrScannerModal, setShowQrScannerModal] = useState(false);
  const [isRedeemingQrInvite, setIsRedeemingQrInvite] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderIsBidding, setNewFolderIsBidding] = useState(false);
  const [newFolderBidPrice, setNewFolderBidPrice] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const [isRenamingItem, setIsRenamingItem] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [displayUploadProgressPercent, setDisplayUploadProgressPercent] = useState(0);
  const [pendingUploadAsset, setPendingUploadAsset] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploadDescription, setUploadDescription] = useState('');
  const [bacDocumentYear, setBacDocumentYear] = useState(String(new Date().getFullYear()));
  const [bacProcurementType, setBacProcurementType] = useState<ProcurementType>('Goods');
  const [bacProjectName, setBacProjectName] = useState('');
  const [availableProjectSuggestions, setAvailableProjectSuggestions] = useState<string[]>([]);
  const [bacResolutionNumber, setBacResolutionNumber] = useState('');
  const [bacSupplierContractor, setBacSupplierContractor] = useState('');
  const [availableSupplierSuggestions, setAvailableSupplierSuggestions] = useState<string[]>([]);
  const [bacDocumentDate, setBacDocumentDate] = useState('');
  const [showProjectSuggestions, setShowProjectSuggestions] = useState(false);
  const [showSupplierSuggestions, setShowSupplierSuggestions] = useState(false);
  const [showIosBacDatePicker, setShowIosBacDatePicker] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [bacDateSectionOffsetY, setBacDateSectionOffsetY] = useState(0);
  const bacModalScrollRef = useRef<ScrollView | null>(null);

  const filteredProjectSuggestions = useMemo(() => {
    const query = bacProjectName.trim().toLowerCase();
    if (!query) {
      return availableProjectSuggestions;
    }

    return availableProjectSuggestions.filter((suggestion) =>
      suggestion.toLowerCase().includes(query)
    );
  }, [availableProjectSuggestions, bacProjectName]);

  const filteredSupplierSuggestions = useMemo(() => {
    const query = bacSupplierContractor.trim().toLowerCase();
    if (!query) {
      return availableSupplierSuggestions;
    }

    return availableSupplierSuggestions.filter((suggestion) =>
      suggestion.toLowerCase().includes(query)
    );
  }, [availableSupplierSuggestions, bacSupplierContractor]);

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

  const bacPickerDate = useMemo(() => {
    if (!bacDocumentDate) {
      return new Date();
    }

    const parsedDate = new Date(`${bacDocumentDate}T00:00:00`);
    if (Number.isNaN(parsedDate.getTime())) {
      return new Date();
    }

    return parsedDate;
  }, [bacDocumentDate]);

  const resetTransientUiState = useCallback(() => {
    clearSelectionState();
    setShowSearch(false);
    setSearchQuery('');
    setShowActionMenu(false);
    setShowShareModal(false);
    setShowNewFolderModal(false);
    setShowUploadTypeModal(false);
    setShowUploadModal(false);
    setShowBacUploadModal(false);
    setShowRenameModal(false);
    setShowSortModal(false);
    setShowQrScannerModal(false);
    setIsRenamingItem(false);
    setIsRedeemingQrInvite(false);
    setSelectedItem(null);
    setPendingUploadAsset(null);
    setUploadDescription('');
    setBacDocumentYear(String(new Date().getFullYear()));
    setBacProcurementType('Goods');
    setBacProjectName('');
    setAvailableProjectSuggestions([]);
    setBacResolutionNumber('');
    setBacSupplierContractor('');
    setAvailableSupplierSuggestions([]);
    setBacDocumentDate('');
    setShowIosBacDatePicker(false);
    setShowProjectSuggestions(false);
    setShowSupplierSuggestions(false);
    setUploadProgress(null);
    setDisplayUploadProgressPercent(0);
    setNewFolderName('');
    setNewFolderIsBidding(false);
    setNewFolderBidPrice('');
    setRenameValue('');
  }, [clearSelectionState]);

  const resetNewFolderDraft = useCallback(() => {
    setNewFolderName('');
    setNewFolderIsBidding(false);
    setNewFolderBidPrice('');
  }, []);

  const openNewFolderModal = useCallback(() => {
    if (!canCreateFolders) {
      showToast(
        'Your account is view-only. Only admins, BAC Secretariat, and department heads can create folders.',
        'warning'
      );
      return;
    }

    resetNewFolderDraft();
    setShowNewFolderModal(true);
  }, [canCreateFolders, resetNewFolderDraft, showToast]);

  const closeNewFolderModal = useCallback(() => {
    setShowNewFolderModal(false);
    resetNewFolderDraft();
  }, [resetNewFolderDraft]);

  // Responsive layout
  const isWideScreen = width >= 768;
  const showTwoPane = isWideScreen;
  // Keep FAB above the custom floating tab bar (70px) plus bottom padding.
  const tabBarBottomPadding = Math.max(insets.bottom, spacing.md);
  const fabBottomOffset = tabBarBottomPadding + 70 + spacing.md;
  const settingsSpin = useRef(new Animated.Value(0)).current;
  const redeemQrInviteLockRef = useRef(false);
  const settingsSpinInterpolation = settingsSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const beginUploadProgress = useCallback((fileName: string, label: string, percent: number) => {
    setUploadProgress({ percent, label, fileName });
  }, []);

  const updateUploadProgress = useCallback((label: string, minimumPercent?: number) => {
    setUploadProgress((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        label,
        percent:
          typeof minimumPercent === 'number' ? Math.max(current.percent, minimumPercent) : current.percent,
      };
    });
  }, []);

  const completeUploadProgress = useCallback(
    async (label: string) => {
      setUploadProgress((current) =>
        current
          ? {
              ...current,
              percent: 100,
              label,
            }
          : current
      );
      await new Promise((resolve) => setTimeout(resolve, 260));
    },
    []
  );

  const resetUploadProgress = useCallback(() => {
    setUploadProgress(null);
    setDisplayUploadProgressPercent(0);
  }, []);

  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(settingsSpin, {
        toValue: 1,
        duration: 7000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    spinLoop.start();

    return () => {
      spinLoop.stop();
      settingsSpin.setValue(0);
    };
  }, [settingsSpin]);

  useEffect(() => {
    if (!uploadProgress) {
      setDisplayUploadProgressPercent(0);
      return;
    }

    const target = Math.max(0, Math.min(100, uploadProgress.percent));
    const timer = setInterval(() => {
      setDisplayUploadProgressPercent((current) => {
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
  }, [uploadProgress]);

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
          setBreadcrumbPath(cachedPath ?? []);
          setSelectedItems((previous) => {
            if (previous.size === 0) return previous;
            const availableIds = new Set(cachedItems.map((item) => item.id));
            return new Set(Array.from(previous).filter((id) => availableIds.has(id)));
          });
          setIsLoading(false);
          return;
        }
      }
    }

    setIsLoading(true);
    try {
      const data = await api.listItemsByParent(folderId);
      setItems(data);
      setSelectedItems((previous) => {
        if (previous.size === 0) {
          return previous;
        }

        const availableIds = new Set(data.map((item) => item.id));
        return new Set(Array.from(previous).filter((id) => availableIds.has(id)));
      });

      let path: FolderItem[] = [];
      if (folderId) {
        path = await api.getFolderPathOptimized(folderId);
        setBreadcrumbPath(path);
      } else {
        setBreadcrumbPath([]);
      }

      // Update React Query cache for instant subsequent loads
      queryClient.setQueryData([FOLDER_CONTENTS_QUERY_KEY, folderId], data);
      queryClient.setQueryData([FOLDER_PATH_QUERY_KEY, folderId], path);
    } catch (error) {
      showToast('Failed to load files', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [folderId, showToast]);

  useFocusEffect(
    useCallback(() => {
      loadItems();

      return () => {
        resetTransientUiState();
      };
    }, [loadItems, resetTransientUiState])
  );

  useEffect(() => {
    if (!showBacUploadModal) {
      setAvailableProjectSuggestions([]);
      setAvailableSupplierSuggestions([]);
      return;
    }

    const parsedYear = Number.parseInt(bacDocumentYear, 10);
    if (!Number.isFinite(parsedYear) || parsedYear < 2000 || parsedYear > 9999) {
      setAvailableProjectSuggestions([]);
      setAvailableSupplierSuggestions([]);
      return;
    }

    let cancelled = false;

    void api
      .getBacUploadSuggestions({
        documentYear: parsedYear,
        procurementType: bacProcurementType,
        projectName: bacProjectName,
      })
      .then((suggestions) => {
        if (cancelled) {
          return;
        }

        setAvailableProjectSuggestions(suggestions.projectNames);
        setAvailableSupplierSuggestions(suggestions.supplierContractors);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        setAvailableProjectSuggestions([]);
        setAvailableSupplierSuggestions([]);
      });

    return () => {
      cancelled = true;
    };
  }, [bacDocumentYear, bacProcurementType, bacProjectName, showBacUploadModal]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      const nextKeyboardHeight = Math.max(0, event.endCoordinates?.height || 0);
      setKeyboardHeight(nextKeyboardHeight);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const bacModalKeyboardPadding = useMemo(() => {
    if (!showBacUploadModal || keyboardHeight <= 0) {
      return 0;
    }

    const safeAreaOffset = Platform.OS === 'ios' ? insets.bottom : 0;
    return Math.max(0, keyboardHeight - safeAreaOffset);
  }, [insets.bottom, keyboardHeight, showBacUploadModal]);

  const matchesTypeFilter = (item: Item, filter: FileTypeFilter): boolean => {
    if (filter === 'all') {
      return true;
    }

    if (filter === 'folder') {
      return item.type === 'folder';
    }

    if (!isFileItem(item)) {
      return false;
    }

    const ext = item.extension.toLowerCase();

    switch (filter) {
      case 'pdf':
        return ext === 'pdf';
      case 'word':
        return ['doc', 'docx', 'txt'].includes(ext);
      case 'sheet':
        return ['xls', 'xlsx', 'csv'].includes(ext);
      case 'image':
        return ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'heic'].includes(ext);
      case 'video':
        return ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext);
      case 'audio':
        return ['mp3', 'wav', 'aac', 'flac', 'ogg'].includes(ext);
      case 'archive':
        return ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext);
      case 'other':
        return ![
          'pdf',
          'doc',
          'docx',
          'txt',
          'xls',
          'xlsx',
          'csv',
          'png',
          'jpg',
          'jpeg',
          'gif',
          'svg',
          'webp',
          'bmp',
          'heic',
          'mp4',
          'mov',
          'avi',
          'mkv',
          'webm',
          'mp3',
          'wav',
          'aac',
          'flac',
          'ogg',
          'zip',
          'rar',
          '7z',
          'tar',
          'gz',
        ].includes(ext);
      default:
        return true;
    }
  };

  // Sort and filter items
  const getSortedItems = () => {
    let filtered = items;

    const normalizedQuery = searchQuery.trim().toLowerCase();

    if (normalizedQuery) {
      filtered = items.filter((item) => {
        if (item.name.toLowerCase().includes(normalizedQuery)) {
          return true;
        }

        return item.description?.toLowerCase().includes(normalizedQuery) ?? false;
      });
    }

    if (typeFilter !== 'all') {
      filtered = filtered.filter((item) => matchesTypeFilter(item, typeFilter));
    }

    // Separate folders and files
    const folders = filtered.filter((item) => item.type === 'folder');
    const files = filtered.filter((item) => item.type === 'file');

    // Sort function based on current sort settings
    const sortFn = (a: Item, b: Item) => {
      let result = 0;
      switch (sortBy) {
        case 'name':
          result = a.name.localeCompare(b.name);
          break;
        case 'modified':
          result = new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime();
          break;
        case 'size':
          const sizeA = isFileItem(a) ? a.size : 0;
          const sizeB = isFileItem(b) ? b.size : 0;
          result = sizeB - sizeA;
          break;
        case 'type':
          const typeA = isFileItem(a) ? a.extension : 'folder';
          const typeB = isFileItem(b) ? b.extension : 'folder';
          result = typeA.localeCompare(typeB);
          break;
      }
      return sortOrder === 'asc' ? result : -result;
    };

    // Separate starred and non-starred within each group
    const starredFolders = folders.filter((item) => item.starred).sort((a, b) => a.name.localeCompare(b.name));
    const nonStarredFolders = folders.filter((item) => !item.starred).sort(sortFn);
    const starredFiles = files.filter((item) => item.starred).sort((a, b) => a.name.localeCompare(b.name));
    const nonStarredFiles = files.filter((item) => !item.starred).sort(sortFn);

    // Order: starred folders, non-starred folders, starred files, non-starred files
    return [...starredFolders, ...nonStarredFolders, ...starredFiles, ...nonStarredFiles];
  };

  // Handlers
  const handleFolderBackPress = () => {
    navigation.goBack();
  };

  const handleItemPress = (item: Item) => {
    if (item.type === 'folder') {
      navigation.push('Folder', {
        folderId: item.id,
        folderName: item.name,
      });
    } else {
      // Navigate to FilePreview via root navigation (outside tabs)
      rootNavigation.navigate('FilePreview', { item });
    }
  };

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

    try {
      const requestedName = newFolderName.trim();
      const createdFolder = await api.createFolder(folderId, requestedName, {
        description: folderDescription,
      });

      if (createdFolder.name !== requestedName) {
        showToast(`Name already exists. Saved as "${createdFolder.name}"`, 'info');
      } else {
        showToast('Folder created', 'success');
      }

      closeNewFolderModal();
      loadItems({ force: true });
    } catch (error) {
      showToast('Failed to create folder', 'error');
    }
  };

  const handleUploadFile = async () => {
    if (!pendingUploadAsset) {
      showToast('Choose a file first', 'warning');
      return;
    }

    const resolvedDescription = uploadDescription.trim() || undefined;
    const requestedName = (pendingUploadAsset.name || `File-${Date.now()}`).trim();

    setIsUploadingFile(true);
    beginUploadProgress(requestedName, 'Preparing upload...', 12);

    try {
      updateUploadProgress('Checking file details...', 34);
      const uploadedFile = await api.uploadFile(folderId, {
        name: requestedName,
        size: typeof pendingUploadAsset.size === 'number' ? pendingUploadAsset.size : 0,
        mimeType: pendingUploadAsset.mimeType || 'application/octet-stream',
        owner: user?.email || getCurrentUser(),
        description: resolvedDescription,
        previewUri: pendingUploadAsset.uri,
      });

      await completeUploadProgress('Finalizing upload...');

      if (uploadedFile.name !== requestedName) {
        showToast(`Duplicate found. Saved as "${uploadedFile.name}"`, 'info');
      } else {
        showToast('File uploaded', 'success');
      }

      setPendingUploadAsset(null);
      setUploadDescription('');
      setShowUploadModal(false);
      loadItems({ force: true });
    } catch (error: any) {
      if (error.code === 'FILE_TOO_LARGE') {
        showToast(error.message, 'error');
      } else {
        showToast(error?.message || 'Failed to upload file', 'error');
      }
    } finally {
      setIsUploadingFile(false);
      resetUploadProgress();
    }
  };

  const handlePickUploadFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (result.canceled || result.assets.length === 0) {
        return;
      }

      setPendingUploadAsset(result.assets[0]);
    } catch (error: any) {
      showToast('Failed to pick file', 'error');
    }
  };

  const openUploadModal = () => {
    if (!canUploadFiles) {
      showToast(
        'Your account is view-only. Only admins, BAC Secretariat, and department heads can upload files.',
        'warning'
      );
      return;
    }

    setPendingUploadAsset(null);
    setUploadDescription('');
    setShowUploadTypeModal(true);
  };

  const handleScanQrInvite = useCallback(async (rawValue: string) => {
    if (isRedeemingQrInvite || redeemQrInviteLockRef.current) {
      return;
    }

    redeemQrInviteLockRef.current = true;
    setIsRedeemingQrInvite(true);

    try {
      const result = await api.redeemQrInvite(rawValue);
      setShowQrScannerModal(false);
      showToast(result.message || 'QR invite redeemed successfully.', 'success');
      await loadItems({ force: true });
    } catch (error: any) {
      showToast(error?.message || 'Failed to redeem QR invite', 'error');
    } finally {
      redeemQrInviteLockRef.current = false;
      setIsRedeemingQrInvite(false);
    }
  }, [isRedeemingQrInvite, loadItems, showToast]);

  const closeUploadModal = () => {
    if (isUploadingFile) {
      return;
    }

    setShowUploadModal(false);
    setPendingUploadAsset(null);
    setUploadDescription('');
    resetUploadProgress();
  };

  const resetBacUploadDraft = useCallback(() => {
    setPendingUploadAsset(null);
    setBacResolutionNumber('');
    setBacSupplierContractor('');
    setBacDocumentDate('');
    setShowIosBacDatePicker(false);

    // Pre-fill from context if in BAC_ARCHIVE
    const archiveIdx = breadcrumbPath.findIndex(p => p.name === 'BAC_ARCHIVE');
    if (archiveIdx !== -1) {
      const yearFolder = breadcrumbPath[archiveIdx + 1];
      const procFolder = breadcrumbPath[archiveIdx + 2];
      const projectFolder = breadcrumbPath[archiveIdx + 3];

      if (yearFolder) setBacDocumentYear(yearFolder.name);
      if (procFolder) {
        const found = BAC_PROCUREMENT_TYPE_OPTIONS.find(o => o.toLowerCase() === procFolder.name.toLowerCase());
        if (found) setBacProcurementType(found);
      }
      if (projectFolder) setBacProjectName(projectFolder.name);
    } else {
      setBacDocumentYear(String(new Date().getFullYear()));
      setBacProcurementType('Goods');
      setBacProjectName('');
    }
  }, [breadcrumbPath]);

  const openNormalUploadModal = useCallback(() => {
    setShowUploadTypeModal(false);
    setPendingUploadAsset(null);
    setUploadDescription('');
    setShowUploadModal(true);
  }, []);

  const openBacUploadModal = useCallback(() => {
    setShowUploadTypeModal(false);
    resetBacUploadDraft();
    setShowBacUploadModal(true);
  }, [resetBacUploadDraft]);

  const closeUploadTypeModal = useCallback(() => {
    if (isUploadingFile) {
      return;
    }

    setShowUploadTypeModal(false);
  }, [isUploadingFile]);

  const closeBacUploadModal = useCallback(() => {
    if (isUploadingFile) {
      return;
    }

    setShowBacUploadModal(false);
    resetBacUploadDraft();
    resetUploadProgress();
  }, [isUploadingFile, resetBacUploadDraft, resetUploadProgress]);

  const setBacDateFromDate = useCallback((value: Date) => {
    const formatted = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
      value.getDate()
    ).padStart(2, '0')}`;
    setBacDocumentDate(formatted);
  }, []);

  const scrollToBacDateSection = useCallback(() => {
    requestAnimationFrame(() => {
      bacModalScrollRef.current?.scrollTo({
        y: Math.max(0, bacDateSectionOffsetY - spacing.lg),
        animated: true,
      });
    });
  }, [bacDateSectionOffsetY]);

  const openBacDatePicker = useCallback(() => {
    setShowProjectSuggestions(false);
    setShowSupplierSuggestions(false);
    Keyboard.dismiss();

    if (Platform.OS === 'android') {
      setTimeout(() => {
        DateTimePickerAndroid.open({
          value: bacPickerDate,
          mode: 'date',
          is24Hour: true,
          onChange: (event: DateTimePickerEvent, selectedDate?: Date) => {
            if (event.type !== 'set' || !selectedDate) {
              return;
            }

            setBacDateFromDate(selectedDate);
          },
        });
      }, 120);
      return;
    }

    if (Platform.OS === 'ios') {
      setShowIosBacDatePicker((current) => {
        const nextValue = !current;
        if (nextValue) {
          setTimeout(() => {
            scrollToBacDateSection();
          }, 120);
        }
        return nextValue;
      });
      scrollToBacDateSection();
    }
  }, [bacPickerDate, scrollToBacDateSection, setBacDateFromDate]);

  const handleUseTodayForBacDate = useCallback(() => {
    setBacDateFromDate(new Date());
  }, [setBacDateFromDate]);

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

    const requestedName = (pendingUploadAsset.name || `File-${Date.now()}`).trim();

    setIsUploadingFile(true);
    beginUploadProgress(requestedName, 'Validating BAC document...', 12);

    try {
      updateUploadProgress('Preparing BAC archive path...', 38);
      updateUploadProgress('Uploading BAC document...', 78);
      const uploadedFile = await api.uploadBacDocument({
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

      await completeUploadProgress('Finalizing BAC archive...');

      showToast(`BAC document uploaded to ${uploadedFile.storagePath || 'archive'}`, 'success');
      setShowBacUploadModal(false);
      resetBacUploadDraft();
      loadItems({ force: true });
    } catch (error: any) {
      showToast(error?.message || 'Failed to upload BAC document', 'error');
    } finally {
      setIsUploadingFile(false);
      resetUploadProgress();
    }
  };

  const handleRename = async () => {
    if (!selectedItem || !renameValue.trim()) return;

    const requestedName = renameValue.trim();
    setIsRenamingItem(true);

    try {
      const renamedItem = await api.renameItem(selectedItem.id, requestedName);

      if (renamedItem.name !== requestedName) {
        showToast(`Name already exists. Saved as "${renamedItem.name}"`, 'info');
      } else {
        showToast('Item renamed', 'success');
      }

      setShowRenameModal(false);
      setRenameValue('');
      loadItems({ force: true });
    } catch (error: any) {
      showToast(error?.message || 'Failed to rename', 'error');
    } finally {
      setIsRenamingItem(false);
    }
  };

  const handleToggleStar = async () => {
    if (!selectedItem) return;

    try {
      await api.toggleStar(selectedItem.id);
      showToast(selectedItem.starred ? 'Removed from starred' : 'Added to starred', 'success');
      loadItems({ force: true });
    } catch (error) {
      showToast('Failed to update star', 'error');
    }
  };

  const handleDelete = async () => {
    if (!selectedItem) return;

    const confirmDelete = () => {
      api.deleteItem(selectedItem.id)
        .then(() => {
          showToast('Moved to bin', 'success');
          loadItems({ force: true });
        })
        .catch(() => {
          showToast('Failed to delete', 'error');
        });
    };

    if (Platform.OS === 'web') {
      if (confirm(`Move "${selectedItem.name}" to bin?`)) {
        confirmDelete();
      }
    } else {
      Alert.alert(
        'Move to Bin',
        `Move "${selectedItem.name}" to bin?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Move to Bin', style: 'destructive', onPress: confirmDelete },
        ]
      );
    }
  };

  const handleBreadcrumbNavigate = (targetFolderId: string | null) => {
    if (targetFolderId === null) {
      navigation.popToTop();
    } else {
      const targetFolder = breadcrumbPath.find((f) => f.id === targetFolderId);
      if (targetFolder) {
        navigation.push('Folder', {
          folderId: targetFolder.id,
          folderName: targetFolder.name,
        });
      }
    }
  };

  // Multi-select handlers
  const handleLongPress = (item: Item) => {
    if (!isSelectionMode) {
      // Enter selection mode and select this item
      setIsSelectionMode(true);
      setSelectedItems(new Set([item.id]));
    }
  };

  const handleItemPressInSelectionMode = (item: Item) => {
    const newSelected = new Set(selectedItems);
    if (newSelected.has(item.id)) {
      newSelected.delete(item.id);
    } else {
      newSelected.add(item.id);
    }
    setSelectedItems(newSelected);
  };

  const handleCancelSelection = () => {
    clearSelectionState();
  };

  const handleSelectAll = () => {
    const allIds = new Set(sortedItems.map((item) => item.id));

    if (allIds.size === 0) {
      setSelectedItems(new Set());
      return;
    }

    if (selectedItems.size === allIds.size) {
      setSelectedItems(new Set());
      return;
    }

    setSelectedItems(allIds);
  };

  const handleBatchDelete = async () => {
    if (selectedItems.size === 0) return;

    const confirmDelete = async () => {
      setIsDeleting(true);
      try {
        const result = await api.batchDeleteItems(Array.from(selectedItems));
        const count = result.success.length;
        showToast(`${count} item${count !== 1 ? 's' : ''} moved to bin`, 'success');
        loadItems({ force: true });
      } catch (error) {
        showToast('Failed to delete items', 'error');
      } finally {
        setIsDeleting(false);
      }
    };

    if (Platform.OS === 'web') {
      if (confirm(`Move ${selectedItems.size} item${selectedItems.size !== 1 ? 's' : ''} to bin?`)) {
        confirmDelete();
      }
    } else {
      Alert.alert(
        'Move to Bin',
        `Move ${selectedItems.size} item${selectedItems.size !== 1 ? 's' : ''} to bin?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Move to Bin', style: 'destructive', onPress: confirmDelete },
        ]
      );
    }
  };

  const sortedItems = getSortedItems();
  const isAllSelected = sortedItems.length > 0 && selectedItems.size === sortedItems.length;
  const hasActiveFilters = searchQuery.trim().length > 0 || typeFilter !== 'all';
  const canScanQrInvites = Platform.OS !== 'web' && !folderId;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Selection Header - shown when in selection mode */}
      {isSelectionMode && (
        <View
          style={[
            styles.selectionHeader,
            {
              paddingTop: insets.top + spacing.md,
              backgroundColor: theme.colors.primary,
            },
          ]}
        >
          <View style={styles.selectionHeaderContent}>
            <View style={styles.selectionLeft}>
              <Pressable onPress={handleCancelSelection} style={styles.selectionButton}>
                <Ionicons name="close" size={24} color="#fff" />
              </Pressable>
              <Text style={styles.selectionCount}>
                {selectedItems.size} selected
              </Text>
            </View>
            <View style={styles.selectionRight}>
              <Pressable onPress={handleSelectAll} style={styles.selectionButton}>
                <Ionicons name={isAllSelected ? 'checkbox' : 'checkbox-outline'} size={22} color="#fff" />
              </Pressable>
              <Pressable
                onPress={handleBatchDelete}
                disabled={isDeleting || selectedItems.size === 0}
                style={[styles.selectionButton, (isDeleting || selectedItems.size === 0) && { opacity: 0.5 }]}
              >
                <Ionicons name="trash-outline" size={22} color="#fff" />
              </Pressable>
            </View>
          </View>
          <Text style={styles.selectionHint}>Tap X to exit selection mode</Text>
        </View>
      )}

      {/* Regular Header */}
      {!isSelectionMode && (
        <View
          style={[
            styles.header,
            {
              paddingTop: insets.top + spacing.md,
              backgroundColor: theme.colors.surface,
              borderBottomColor: theme.colors.divider,
            },
          ]}
        >
          <View style={styles.headerTop}>
            {!showSearch ? (
              <>
                <View style={styles.headerLeft}>
                  {folderId && (
                    <Pressable
                      onPress={handleFolderBackPress}
                      style={styles.backButton}
                    >
                      <Ionicons name="chevron-back" size={28} color={theme.colors.primary} />
                    </Pressable>
                  )}
                  <Text style={[styles.title, { color: theme.colors.primary }]}>
                    {folderId ? folderName : 'FileFlow'}
                  </Text>
                </View>
                <View style={styles.headerRight}>
                  <Pressable
                    onPress={() => setShowSearch(true)}
                    style={styles.headerButton}
                  >
                    <Ionicons name="search" size={22} color={theme.colors.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => rootNavigation.navigate('Settings')}
                    style={styles.headerButton}
                  >
                    <Animated.View
                      style={[
                        styles.settingsGearWrap,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderColor: theme.colors.border,
                          transform: [{ rotate: settingsSpinInterpolation }],
                        },
                      ]}
                    >
                      <Ionicons name="settings-outline" size={18} color={theme.colors.primary} />
                    </Animated.View>
                  </Pressable>
                </View>
              </>
            ) : (
              <View style={styles.searchContainer}>
                <Ionicons name="search" size={20} color={theme.colors.textTertiary} />
                <TextInput
                  style={[styles.searchInput, { color: theme.colors.text }]}
                  placeholder="Search files..."
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoFocus
                />
                <Pressable onPress={() => { setShowSearch(false); setSearchQuery(''); }}>
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </Pressable>
              </View>
            )}
          </View>

          {/* Breadcrumb */}
          <Breadcrumb path={breadcrumbPath} onNavigate={handleBreadcrumbNavigate} />

          {/* Toolbar */}
          <View style={styles.toolbar}>
            <View style={styles.toolbarLeft}>
              {canScanQrInvites ? (
                <Pressable
                  onPress={() => setShowQrScannerModal(true)}
                  disabled={isRedeemingQrInvite}
                  style={[
                    styles.toolbarButton,
                    styles.toolbarSecondaryButton,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceElevated,
                    },
                    isRedeemingQrInvite && { opacity: 0.6 },
                  ]}
                >
                  <Ionicons name="qr-code-outline" size={18} color={theme.colors.primary} />
                  <Text style={[styles.toolbarButtonText, { color: theme.colors.text }]}>Scan QR</Text>
                </Pressable>
              ) : null}

              {canCreateFolders ? (
                <Pressable
                  onPress={openNewFolderModal}
                  style={[styles.toolbarButton, { backgroundColor: theme.colors.primary }]}
                >
                  <Ionicons name="folder-outline" size={18} color={theme.colors.textInverse} />
                  <Text style={[styles.toolbarButtonText, { color: theme.colors.textInverse }]}> 
                    New Folder
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.toolbarRight}>
              <Pressable
                onPress={() => setShowSortModal(true)}
                style={styles.iconButton}
              >
                <Ionicons name="swap-vertical" size={20} color={theme.colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => setIsGrid(!isGrid)}
                style={styles.iconButton}
              >
                <Ionicons
                  name={isGrid ? 'list' : 'grid'}
                  size={20}
                  color={theme.colors.textSecondary}
                />
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Content */}
      {isLoading ? (
        <LoadingSkeleton count={6} />
      ) : sortedItems.length === 0 ? (
        <EmptyState
          icon={hasActiveFilters ? 'search' : 'folder-open-outline'}
          title={hasActiveFilters ? 'No results found' : 'This folder is empty'}
          description={
            hasActiveFilters
              ? 'Try a different search or file type filter'
              : canWriteToArchive
                ? 'Create a folder or upload files to get started'
                : 'No files yet. This account has view-only access.'
          }
        />
      ) : (
        <FlatList
          data={sortedItems}
          keyExtractor={(item) => item.id}
          numColumns={isGrid ? 2 : 1}
          key={isGrid ? 'grid' : 'list'}
          contentContainerStyle={[
            styles.listContent,
            isGrid && styles.gridContent,
            { paddingBottom: 100 },
          ]}
          columnWrapperStyle={isGrid ? styles.gridRow : undefined}
          renderItem={({ item }) => (
            <FileItemRow
              item={item}
              isGrid={isGrid}
              isSelectionMode={isSelectionMode}
              isSelected={selectedItems.has(item.id)}
              onPress={() => {
                if (isSelectionMode) {
                  handleItemPressInSelectionMode(item);
                } else {
                  handleItemPress(item);
                }
              }}
              onLongPress={() => {
                if (!isSelectionMode) {
                  handleLongPress(item);
                }
              }}
              onMenuPress={() => {
                if (!isSelectionMode) {
                  setSelectedItem(item);
                  setShowActionMenu(true);
                }
              }}
            />
          )}
        />
      )}

      {!isSelectionMode && canUploadFiles && (
        <Pressable
          onPress={openUploadModal}
          disabled={isUploadingFile || !canUploadFiles}
          style={({ pressed, hovered }: any) => [
            styles.uploadFab,
            {
              backgroundColor: theme.colors.primary,
              bottom: fabBottomOffset,
            },
            hovered && { opacity: 0.92 },
            pressed && { opacity: 0.82 },
            (isUploadingFile || !canUploadFiles) && { opacity: 0.6 },
          ]}
        >
          <Ionicons name="add" size={32} color={theme.colors.textInverse} />
        </Pressable>
      )}

      <QrScannerModal
        visible={showQrScannerModal}
        isProcessing={isRedeemingQrInvite}
        onClose={() => {
          if (!isRedeemingQrInvite) {
            setShowQrScannerModal(false);
          }
        }}
        onScan={handleScanQrInvite}
      />

      {/* Action Menu */}
        <ActionMenu
          visible={showActionMenu}
          item={selectedItem}
          canRenameArchive={canRenameItems}
          canDeleteArchive={canDeleteItems}
          canShareItems={canShareItems}
        onClose={() => setShowActionMenu(false)}
        onRename={() => {
          setRenameValue(selectedItem?.name || '');
          setShowRenameModal(true);
        }}
        onMove={() => showToast('Move feature coming soon', 'info')}
        onShare={() => {
          setShowActionMenu(false);
          setShowShareModal(true);
        }}
        onToggleStar={handleToggleStar}
        onDelete={handleDelete}
        onViewDetails={() => {
          if (selectedItem) {
            navigation.navigate('ItemDetails', { item: selectedItem });
          }
        }}
      />

      {/* Share Modal */}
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

      {/* New Folder Modal */}
      <Modal
        visible={showNewFolderModal}
        transparent
        animationType="fade"
        onRequestClose={closeNewFolderModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeNewFolderModal}>
          <View style={[styles.modalContent, { backgroundColor: theme.colors.surface }]}> 
            <Text style={[styles.modalTitle, { color: theme.colors.text }]}> 
              New Folder
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: theme.colors.inputBackground,
                  borderColor: theme.colors.inputBorder,
                  color: theme.colors.text,
                },
              ]}
              placeholder="Folder name"
              placeholderTextColor={theme.colors.inputPlaceholder}
              value={newFolderName}
              onChangeText={setNewFolderName}
              autoFocus
            />
            <View style={styles.folderBiddingRow}>
              <View style={styles.folderBiddingCopy}>
                <Text style={[styles.folderBiddingTitle, { color: theme.colors.text }]}>Bidding folder</Text>
                <Text style={[styles.folderBiddingHint, { color: theme.colors.textSecondary }]}>Mark this folder for bid processing</Text>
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
                style={[
                  styles.modalInput,
                  styles.folderBidInput,
                  {
                    backgroundColor: theme.colors.inputBackground,
                    borderColor: theme.colors.inputBorder,
                    color: theme.colors.text,
                  },
                ]}
                placeholder="Bid price (PHP)"
                placeholderTextColor={theme.colors.inputPlaceholder}
                value={newFolderBidPrice}
                onChangeText={(value) => setNewFolderBidPrice(sanitizeBidPriceInput(value))}
                keyboardType="decimal-pad"
              />
            ) : null}
            <View style={styles.modalButtons}>
              <Pressable
                onPress={closeNewFolderModal}
                style={[styles.modalButton, { backgroundColor: theme.colors.surfaceElevated }]}
              >
                <Text style={{ color: theme.colors.text }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleCreateFolder}
                style={[styles.modalButton, { backgroundColor: theme.colors.primary }]}
              >
                <Text style={{ color: theme.colors.textInverse }}>Create</Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* Upload Type Modal */}
      <Modal
        visible={showUploadTypeModal}
        transparent
        animationType="fade"
        onRequestClose={closeUploadTypeModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeUploadTypeModal}>
          <KeyboardAvoidingView
            style={styles.modalKeyboardAvoiding}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={insets.top + spacing.md}
          >
            <Pressable
              style={[styles.modalContent, { backgroundColor: theme.colors.surface }]}
              onPress={(event) => event.stopPropagation()}
            >
              <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Upload</Text>
              <Text style={[styles.modalSubtext, { color: theme.colors.textSecondary }]}>Choose the upload type</Text>

              <Pressable
                onPress={openBacUploadModal}
                style={[styles.uploadTypeCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
              >
                <Ionicons name="archive-outline" size={22} color={theme.colors.primary} />
                <View style={styles.uploadTypeCardCopy}>
                  <Text style={[styles.uploadTypeCardTitle, { color: theme.colors.text }]}>Upload BAC Document</Text>
                  <Text style={[styles.uploadTypeCardHint, { color: theme.colors.textSecondary }]}>Auto-organize using year, procurement type, and project name</Text>
                </View>
              </Pressable>

              <Pressable
                onPress={openNormalUploadModal}
                style={[styles.uploadTypeCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}
              >
                <Ionicons name="document-outline" size={22} color={theme.colors.primary} />
                <View style={styles.uploadTypeCardCopy}>
                  <Text style={[styles.uploadTypeCardTitle, { color: theme.colors.text }]}>Upload Normal File</Text>
                  <Text style={[styles.uploadTypeCardHint, { color: theme.colors.textSecondary }]}>Upload quickly to the current folder without BAC metadata</Text>
                </View>
              </Pressable>

              <View style={styles.modalButtons}>
                <Pressable onPress={closeUploadTypeModal} style={[styles.modalButton, { backgroundColor: theme.colors.surfaceElevated }]}>
                  <Text style={{ color: theme.colors.text }}>Cancel</Text>
                </Pressable>
              </View>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>

      {/* Upload Modal */}
      <Modal
        visible={showUploadModal}
        transparent
        animationType="fade"
        onRequestClose={closeUploadModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeUploadModal}>
          <KeyboardAvoidingView
            style={styles.modalKeyboardAvoiding}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={insets.top + spacing.md}
          >
            <Pressable
              style={[
                styles.modalContent,
                styles.uploadModalContent,
                { backgroundColor: theme.colors.surface },
              ]}
              onPress={(event) => event.stopPropagation()}
            >
              <ScrollView
                style={styles.uploadModalBody}
                contentContainerStyle={styles.uploadModalScrollContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                nestedScrollEnabled
              >
                <Text style={[styles.modalTitle, { color: theme.colors.text }]}> 
                  Upload File
                </Text>
                <Text style={[styles.modalSubtext, { color: theme.colors.textSecondary }]}> 
                  Max file size: 250MB
                </Text>
                <View style={[styles.uploadDropzone, { borderColor: theme.colors.border }]}> 
                  <Ionicons name="cloud-upload-outline" size={48} color={theme.colors.primary} />
                  <Text style={[styles.dropzoneText, { color: theme.colors.textSecondary }]}> 
                    Choose a file, review it, then upload
                  </Text>

                  {pendingUploadAsset ? (
                    <View style={[styles.uploadPreviewCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                      {pendingUploadAsset.mimeType?.startsWith('image/') ? (
                        <Image source={{ uri: pendingUploadAsset.uri }} style={styles.uploadPreviewImage} resizeMode="cover" />
                      ) : (
                        <View style={[styles.uploadPreviewIcon, { backgroundColor: theme.colors.inputBackground }]}> 
                          <Ionicons name="document-outline" size={24} color={theme.colors.primary} />
                        </View>
                      )}

                      <View style={styles.uploadPreviewMeta}> 
                        <Text style={[styles.uploadPreviewName, { color: theme.colors.text }]} numberOfLines={1}>
                          {pendingUploadAsset.name}
                        </Text>
                        <Text style={[styles.uploadPreviewSubtext, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                          {pendingUploadAsset.mimeType || 'Unknown type'}
                        </Text>
                        <Text style={[styles.uploadPreviewSubtext, { color: theme.colors.textSecondary }]}> 
                          {typeof pendingUploadAsset.size === 'number'
                            ? api.formatFileSize(pendingUploadAsset.size)
                            : 'Unknown size'}
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <Text style={[styles.uploadHint, { color: theme.colors.textTertiary }]}>No file selected yet</Text>
                  )}
                </View>
                <Text style={[styles.uploadDescriptionLabel, { color: theme.colors.text }]}>Description (optional)</Text>
                <TextInput
                  style={[
                    styles.uploadDescriptionInput,
                    {
                      backgroundColor: theme.colors.inputBackground,
                      borderColor: theme.colors.inputBorder,
                      color: theme.colors.text,
                    },
                  ]}
                  placeholder="Add context to help find this file later"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  value={uploadDescription}
                  onChangeText={setUploadDescription}
                  multiline
                  numberOfLines={3}
                  maxLength={240}
                />
              </ScrollView>
              {uploadProgress ? (
                <View style={[styles.uploadProgressCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}>
                  <View style={styles.uploadProgressHeader}>
                    <Text style={[styles.uploadProgressLabel, { color: theme.colors.text }]} numberOfLines={1}>
                      {uploadProgress.label}
                    </Text>
                    <Text style={[styles.uploadProgressPercent, { color: theme.colors.primary }]}>
                      {Math.round(displayUploadProgressPercent)}%
                    </Text>
                  </View>
                  <View style={[styles.uploadProgressTrack, { backgroundColor: theme.colors.inputBackground }]}> 
                    <View style={[styles.uploadProgressFill, { backgroundColor: theme.colors.primary, width: `${displayUploadProgressPercent}%` }]} />
                  </View>
                  <Text style={[styles.uploadProgressFileName, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {uploadProgress.fileName}
                  </Text>
                </View>
              ) : null}
              <View style={[styles.modalButtons, styles.uploadModalButtons]}>
                <Pressable
                  onPress={closeUploadModal}
                  disabled={isUploadingFile}
                  style={[styles.modalButton, { backgroundColor: theme.colors.surfaceElevated }, isUploadingFile && { opacity: 0.6 }]}
                >
                  <Text style={{ color: theme.colors.text }}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={handlePickUploadFile}
                  disabled={isUploadingFile}
                  style={[styles.modalButton, { backgroundColor: theme.colors.surfaceElevated }, isUploadingFile && { opacity: 0.6 }]}
                >
                  <Text style={{ color: theme.colors.text }}>
                    {pendingUploadAsset ? 'Change File' : 'Choose File'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleUploadFile}
                  disabled={!pendingUploadAsset || isUploadingFile}
                  style={[styles.modalButton, { backgroundColor: theme.colors.primary }, (!pendingUploadAsset || isUploadingFile) && { opacity: 0.6 }]}
                >
                  <Text style={{ color: theme.colors.textInverse }}>
                    {isUploadingFile ? 'Uploading...' : 'Upload'}
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>

      {/* BAC Upload Modal */}
      <Modal
        visible={showBacUploadModal}
        transparent
        animationType="fade"
        onRequestClose={closeBacUploadModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeBacUploadModal}>
          <View style={styles.modalKeyboardAvoiding}>
            <Pressable
              style={[styles.modalContent, styles.uploadModalContent, { backgroundColor: theme.colors.surface }]}
              onPress={(event) => event.stopPropagation()}
            >
              <ScrollView
                ref={bacModalScrollRef}
                style={styles.uploadModalBody}
                contentContainerStyle={[
                  styles.uploadModalScrollContent,
                  { paddingBottom: spacing.xl + bacModalKeyboardPadding },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="always"
                keyboardDismissMode="on-drag"
                nestedScrollEnabled
              >
                <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Upload BAC Document</Text>
                <Text style={[styles.modalSubtext, { color: theme.colors.textSecondary }]}>The system will generate the archive folders automatically</Text>

                <View style={[styles.uploadDropzone, { borderColor: theme.colors.border }]}> 
                  <Ionicons name="archive-outline" size={48} color={theme.colors.primary} />
                  <Text style={[styles.dropzoneText, { color: theme.colors.textSecondary }]}>Choose the BAC document to archive</Text>

                  {pendingUploadAsset ? (
                    <View style={[styles.uploadPreviewCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                      <View style={[styles.uploadPreviewIcon, { backgroundColor: theme.colors.inputBackground }]}> 
                        <Ionicons name="document-text-outline" size={24} color={theme.colors.primary} />
                      </View>
                      <View style={styles.uploadPreviewMeta}> 
                        <Text style={[styles.uploadPreviewName, { color: theme.colors.text }]} numberOfLines={1}>{pendingUploadAsset.name}</Text>
                        <Text style={[styles.uploadPreviewSubtext, { color: theme.colors.textSecondary }]} numberOfLines={1}>{pendingUploadAsset.mimeType || 'Unknown type'}</Text>
                      </View>
                    </View>
                  ) : (
                    <Text style={[styles.uploadHint, { color: theme.colors.textTertiary }]}>No file selected yet</Text>
                  )}
                </View>

                <Text style={[styles.uploadDescriptionLabel, { color: theme.colors.text }]}>Procurement Type</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.procurementTypeRow}>
                  {BAC_PROCUREMENT_TYPE_OPTIONS.map((option) => {
                    const active = bacProcurementType === option;
                    return (
                      <Pressable
                        key={option}
                        onPress={() => setBacProcurementType(option)}
                        style={[
                          styles.procurementTypeChip,
                          {
                            borderColor: active ? theme.colors.primary : theme.colors.border,
                            backgroundColor: active ? theme.colors.primary + '18' : theme.colors.surfaceElevated,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? theme.colors.primary : theme.colors.textSecondary }}>{option}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text style={[styles.uploadDescriptionLabel, { color: theme.colors.text }]}>Project Name</Text>
                <View style={styles.projectInputContainer}>
                  <TextInput
                    style={[styles.modalInput, styles.projectInput, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder, color: theme.colors.text }]}
                    value={bacProjectName}
                    onChangeText={(text) => {
                      setBacProjectName(text);
                      setShowProjectSuggestions(true);
                    }}
                    onFocus={() => {
                      setShowIosBacDatePicker(false);
                      setShowProjectSuggestions(true);
                    }}
                    onBlur={() => {
                      setTimeout(() => setShowProjectSuggestions(false), 120);
                    }}
                    placeholder="Search or select project name"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                  />
                  {showProjectSuggestions && filteredProjectSuggestions.length > 0 && (
                    <View style={[styles.suggestionsContainer, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                      <ScrollView style={styles.suggestionsList} keyboardShouldPersistTaps="handled">
                        {filteredProjectSuggestions.map((suggestion) => (
                            <Pressable
                              key={suggestion}
                              onPress={() => {
                                setBacProjectName(suggestion);
                                setShowProjectSuggestions(false);
                              }}
                              style={({ pressed }) => [
                                styles.suggestionItem,
                                pressed && { backgroundColor: theme.colors.cardHover }
                              ]}
                            >
                              <Text style={[styles.suggestionText, { color: theme.colors.text }]}>{suggestion}</Text>
                            </Pressable>
                          ))}
                      </ScrollView>
                    </View>
                  )}
                </View>

                <Text style={[styles.uploadDescriptionLabel, { color: theme.colors.text }]}>Year</Text>
                <TextInput
                  style={[styles.modalInput, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder, color: theme.colors.text }]}
                  value={bacDocumentYear}
                  onChangeText={setBacDocumentYear}
                  keyboardType="number-pad"
                />

                <Text style={[styles.uploadDescriptionLabel, { color: theme.colors.text }]}>BAC Resolution Number</Text>
                <TextInput
                  style={[styles.modalInput, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder, color: theme.colors.text }]}
                  value={bacResolutionNumber}
                  onChangeText={setBacResolutionNumber}
                  placeholder="Enter BAC resolution number"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                />

                <Text style={[styles.uploadDescriptionLabel, { color: theme.colors.text }]}>Supplier/Contractor</Text>
                <View style={styles.projectInputContainer}>
                  <TextInput
                    style={[styles.modalInput, styles.projectInput, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder, color: theme.colors.text }]}
                    value={bacSupplierContractor}
                    onChangeText={(text) => {
                      setBacSupplierContractor(text);
                      setShowSupplierSuggestions(text.trim().length > 0);
                    }}
                    onFocus={() => {
                      setShowIosBacDatePicker(false);
                      setShowSupplierSuggestions(bacSupplierContractor.trim().length > 0);
                    }}
                    onBlur={() => {
                      setTimeout(() => setShowSupplierSuggestions(false), 120);
                    }}
                    placeholder="Enter supplier or contractor"
                    placeholderTextColor={theme.colors.inputPlaceholder}
                  />
                  {showSupplierSuggestions && filteredSupplierSuggestions.length > 0 && (
                    <View style={[styles.suggestionsContainer, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}> 
                      <ScrollView style={styles.suggestionsList} keyboardShouldPersistTaps="handled">
                        {filteredSupplierSuggestions.map((suggestion) => (
                          <Pressable
                            key={suggestion}
                            onPress={() => {
                              setBacSupplierContractor(suggestion);
                              setShowSupplierSuggestions(false);
                            }}
                            style={({ pressed }) => [
                              styles.suggestionItem,
                              pressed && { backgroundColor: theme.colors.cardHover }
                            ]}
                          >
                            <Text style={[styles.suggestionText, { color: theme.colors.text }]}>{suggestion}</Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                </View>

                <Text style={[styles.uploadDescriptionLabel, { color: theme.colors.text }]}>Document date picker</Text>
                <View
                  style={[styles.bacDatePickerCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}
                  onLayout={(event) => {
                    setBacDateSectionOffsetY(event.nativeEvent.layout.y);
                  }}
                > 
                  <View style={styles.bacDatePickerHeader}> 
                    <Text style={[styles.bacDatePickerHint, { color: theme.colors.textSecondary }]}>Pick or use today for the BAC document date.</Text>
                    <View style={[styles.bacDateBadge, { backgroundColor: theme.colors.primary + '1a', borderColor: theme.colors.primary + '40' }]}> 
                      <Ionicons name="calendar-outline" size={14} color={theme.colors.primary} />
                      <Text style={[styles.bacDateBadgeText, { color: theme.colors.text }]} numberOfLines={1}>{bacDocumentDateLabel}</Text>
                    </View>
                  </View>

                  <View style={styles.bacDatePickerActions}>
                    <Pressable
                      onPress={openBacDatePicker}
                      disabled={isUploadingFile}
                      style={[styles.bacDatePickerActionButton, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder }, isUploadingFile && { opacity: 0.6 }]}
                    >
                      <Ionicons name="calendar-clear-outline" size={15} color={theme.colors.textSecondary} />
                      <Text style={[styles.bacDatePickerActionText, { color: theme.colors.textSecondary }]}>Open calendar</Text>
                    </Pressable>

                    <Pressable
                      onPress={handleUseTodayForBacDate}
                      disabled={isUploadingFile}
                      style={[styles.bacDatePickerActionButton, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder }, isUploadingFile && { opacity: 0.6 }]}
                    >
                      <Ionicons name="today-outline" size={15} color={theme.colors.textSecondary} />
                      <Text style={[styles.bacDatePickerActionText, { color: theme.colors.textSecondary }]}>Use today</Text>
                    </Pressable>

                    {bacDocumentDate ? (
                      <Pressable
                        onPress={() => setBacDocumentDate('')}
                        disabled={isUploadingFile}
                        style={[styles.bacDatePickerActionButton, { backgroundColor: theme.colors.inputBackground, borderColor: theme.colors.inputBorder }, isUploadingFile && { opacity: 0.6 }]}
                      >
                        <Ionicons name="close-circle-outline" size={15} color={theme.colors.textSecondary} />
                        <Text style={[styles.bacDatePickerActionText, { color: theme.colors.textSecondary }]}>Clear</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {Platform.OS === 'ios' && showIosBacDatePicker ? (
                    <View style={styles.bacDatePickerInline}>
                      <DateTimePicker
                        value={bacPickerDate}
                        mode="date"
                        display="spinner"
                        onChange={(_event, selectedDate) => {
                          if (selectedDate) {
                            setBacDateFromDate(selectedDate);
                          }
                        }}
                      />
                      <View style={styles.bacDatePickerInlineActions}>
                        <Pressable
                          onPress={() => setShowIosBacDatePicker(false)}
                          disabled={isUploadingFile}
                          style={[
                            styles.bacDatePickerInlineDoneButton,
                            { backgroundColor: theme.colors.primary },
                            isUploadingFile && { opacity: 0.6 },
                          ]}
                        >
                          <Text style={{ color: theme.colors.textInverse, fontWeight: '600' }}>Done</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              </ScrollView>

              {uploadProgress ? (
                <View style={[styles.uploadProgressCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}>
                  <View style={styles.uploadProgressHeader}>
                    <Text style={[styles.uploadProgressLabel, { color: theme.colors.text }]} numberOfLines={1}>
                      {uploadProgress.label}
                    </Text>
                    <Text style={[styles.uploadProgressPercent, { color: theme.colors.primary }]}>
                      {Math.round(displayUploadProgressPercent)}%
                    </Text>
                  </View>
                  <View style={[styles.uploadProgressTrack, { backgroundColor: theme.colors.inputBackground }]}> 
                    <View style={[styles.uploadProgressFill, { backgroundColor: theme.colors.primary, width: `${displayUploadProgressPercent}%` }]} />
                  </View>
                  <Text style={[styles.uploadProgressFileName, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {uploadProgress.fileName}
                  </Text>
                </View>
              ) : null}

              <View style={[styles.modalButtons, styles.uploadModalButtons]}>
                <Pressable
                  onPress={closeBacUploadModal}
                  disabled={isUploadingFile}
                  style={[styles.modalButton, { backgroundColor: theme.colors.surfaceElevated }, isUploadingFile && { opacity: 0.6 }]}
                >
                  <Text style={{ color: theme.colors.text }}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={handlePickUploadFile}
                  disabled={isUploadingFile}
                  style={[styles.modalButton, { backgroundColor: theme.colors.surfaceElevated }, isUploadingFile && { opacity: 0.6 }]}
                >
                  <Text style={{ color: theme.colors.text }}>{pendingUploadAsset ? 'Change File' : 'Choose File'}</Text>
                </Pressable>
                <Pressable
                  onPress={handleUploadBacDocument}
                  disabled={!pendingUploadAsset || isUploadingFile}
                  style={[styles.modalButton, { backgroundColor: theme.colors.primary }, (!pendingUploadAsset || isUploadingFile) && { opacity: 0.6 }]}
                >
                  <Text style={{ color: theme.colors.textInverse }}>{isUploadingFile ? 'Uploading...' : 'Upload BAC'}</Text>
                </Pressable>
              </View>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <RenameItemModal
        visible={showRenameModal}
        value={renameValue}
        currentName={selectedItem?.name}
        itemType={selectedItem?.type}
        accentColor={theme.colors.primary}
        isLoading={isRenamingItem}
        onChangeText={setRenameValue}
        onCancel={() => {
          if (isRenamingItem) {
            return;
          }

          setShowRenameModal(false);
        }}
        onConfirm={() => void handleRename()}
      />

      {/* Sort Modal */}
      <Modal
        visible={showSortModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSortModal(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setShowSortModal(false)}>
          <Pressable
            style={[styles.modalContent, { backgroundColor: theme.colors.surface }]}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.sortHeaderRow}>
              <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Sort and Filter</Text>
              <Pressable onPress={() => setShowSortModal(false)} style={styles.sortCloseButton}>
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.sortSectionTitle, { color: theme.colors.textSecondary }]}>Sort by</Text>
            {(['name', 'modified', 'size', 'type'] as SortBy[]).map((option) => (
              <Pressable
                key={option}
                onPress={() => {
                  if (sortBy === option) {
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  } else {
                    setSortBy(option);
                    setSortOrder('asc');
                  }
                }}
                style={[
                  styles.sortOption,
                  sortBy === option && { backgroundColor: theme.colors.cardHover },
                ]}
              >
                <Text style={[styles.sortOptionText, { color: theme.colors.text }]}> 
                  {option.charAt(0).toUpperCase() + option.slice(1)}
                </Text>
                {sortBy === option && (
                  <Ionicons
                    name={sortOrder === 'asc' ? 'arrow-up' : 'arrow-down'}
                    size={18}
                    color={theme.colors.primary}
                  />
                )}
              </Pressable>
            ))}

            <Text style={[styles.sortSectionTitle, { color: theme.colors.textSecondary, marginTop: spacing.md }]}>Filter by type</Text>
            <View style={styles.typeFilterWrap}>
              {FILE_TYPE_FILTER_OPTIONS.map((option) => {
                const active = typeFilter === option.key;

                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setTypeFilter(option.key)}
                    style={[
                      styles.typeFilterChip,
                      {
                        backgroundColor: active ? theme.colors.primary : theme.colors.surfaceElevated,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.typeFilterChipText, { color: active ? theme.colors.textInverse : theme.colors.textSecondary }]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modalButtons}>
              <Pressable
                onPress={() => {
                  setSortBy('name');
                  setSortOrder('asc');
                  setTypeFilter('all');
                }}
                style={[styles.modalButton, { backgroundColor: theme.colors.surfaceElevated }]}
              >
                <Text style={{ color: theme.colors.text }}>Reset</Text>
              </Pressable>
              <Pressable
                onPress={() => setShowSortModal(false)}
                style={[styles.modalButton, { backgroundColor: theme.colors.primary }]}
              >
                <Text style={{ color: theme.colors.textInverse }}>Done</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  // Selection mode header
  selectionHeader: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.2)',
  },
  selectionHeaderContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  selectionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  selectionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  selectionButton: {
    padding: spacing.sm,
  },
  selectionCount: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  selectionHint: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 12,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  header: {
    borderBottomWidth: 1,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    marginRight: spacing.xs,
    marginLeft: -spacing.sm,
    padding: spacing.xs,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerButton: {
    padding: spacing.sm,
  },
  settingsGearWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  toolbarLeft: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  toolbarRight: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  toolbarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: spacing.xs,
  },
  toolbarSecondaryButton: {
    borderWidth: 1,
  },
  toolbarButtonText: {
    fontSize: 13,
    fontWeight: '500',
  },
  iconButton: {
    padding: spacing.sm,
    borderRadius: borderRadius.sm,
  },
  uploadFab: {
    position: 'absolute',
    right: spacing.lg,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    ...shadow.lg,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  listContent: {
    flexGrow: 1,
  },
  gridContent: {
    padding: spacing.lg,
  },
  gridRow: {
    justifyContent: 'space-between',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalKeyboardAvoiding: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    padding: spacing.xl,
    borderRadius: borderRadius.lg,
    ...MODAL_SURFACE_SHADOW,
  },
  uploadModalContent: {
    maxHeight: '88%',
  },
  uploadModalBody: {
    flexGrow: 1,
    minHeight: 0,
  },
  uploadModalScrollContent: {
    paddingBottom: spacing.xl,
  },
  uploadModalButtons: {
    marginTop: spacing.md,
  },
  uploadProgressCard: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  uploadProgressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  uploadProgressLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  uploadProgressPercent: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  uploadProgressTrack: {
    height: 10,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
  },
  uploadProgressFill: {
    height: '100%',
    borderRadius: borderRadius.round,
  },
  uploadProgressFileName: {
    fontSize: 12,
  },
  uploadTypeCard: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  uploadTypeCardCopy: {
    flex: 1,
  },
  uploadTypeCardTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  uploadTypeCardHint: {
    marginTop: 4,
    fontSize: 12,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: spacing.lg,
  },
  modalSubtext: {
    fontSize: 13,
    marginTop: -spacing.md,
    marginBottom: spacing.md,
  },
  modalInput: {
    height: 48,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  folderBiddingRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  folderBiddingCopy: {
    flex: 1,
    minWidth: 0,
  },
  folderBiddingTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  folderBiddingHint: {
    marginTop: 2,
    fontSize: 12,
  },
  folderBidInput: {
    marginTop: spacing.sm,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  modalButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
  },
  uploadDropzone: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: borderRadius.lg,
    padding: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropzoneText: {
    marginTop: spacing.md,
    textAlign: 'center',
  },
  uploadDescriptionLabel: {
    marginTop: spacing.md,
    fontSize: 13,
    fontWeight: '600',
  },
  procurementTypeRow: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  procurementTypeChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  uploadDescriptionInput: {
    marginTop: spacing.xs,
    minHeight: 90,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
    textAlignVertical: 'top',
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  uploadBiddingRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  uploadBiddingCopy: {
    flex: 1,
    minWidth: 0,
  },
  uploadBiddingTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  uploadBiddingHint: {
    marginTop: 2,
    fontSize: 12,
  },
  uploadBidInput: {
    marginTop: spacing.sm,
  },
  uploadHint: {
    marginTop: spacing.sm,
    fontSize: 12,
  },
  bacDatePickerCard: {
    marginTop: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  bacDatePickerHeader: {
    gap: spacing.xs,
  },
  bacDatePickerHint: {
    fontSize: 12,
  },
  bacDateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  bacDateBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bacDatePickerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  bacDatePickerActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  bacDatePickerActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bacDatePickerInline: {
    marginTop: spacing.xs,
  },
  bacDatePickerInlineActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: spacing.xs,
  },
  bacDatePickerInlineDoneButton: {
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  uploadPreviewCard: {
    width: '100%',
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  uploadPreviewImage: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.sm,
  },
  uploadPreviewIcon: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadPreviewMeta: {
    flex: 1,
    minWidth: 0,
  },
  uploadPreviewName: {
    fontSize: 13,
    fontWeight: '600',
  },
  uploadPreviewSubtext: {
    fontSize: 12,
    marginTop: 2,
  },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: borderRadius.sm,
  },
  sortOptionText: {
    fontSize: 16,
  },
  sortHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sortCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: spacing.xs,
  },
  typeFilterWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  typeFilterChip: {
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
  },
  typeFilterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  projectInputContainer: {
    zIndex: 100,
  },
  projectInput: {
    zIndex: 101,
  },
  suggestionsContainer: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    maxHeight: SUGGESTION_ITEM_HEIGHT * SUGGESTION_VISIBLE_ITEMS,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    zIndex: 100,
    ...shadow.md,
  },
  suggestionsList: {
    flex: 1,
  },
  suggestionItem: {
    minHeight: SUGGESTION_ITEM_HEIGHT,
    padding: spacing.md,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  suggestionText: {
    fontSize: 14,
  },
});

export default DriveScreen;
