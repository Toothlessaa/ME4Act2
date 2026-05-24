import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme, borderRadius, shadow, spacing } from '../theme';
import { useToast } from '../components/Toast';
import type { FilePreviewScreenProps } from '@/types/ui/FilePreviewScreenProps';
import type { FileItem } from '@/types/file';
import { isFileItem } from '@/types/file';
import { formatFileSize } from '../api/filesApi';
import { getCurrentUser } from '../config/mockServer';
import FileIcon from '../components/FileIcon';

const AVAILABLE_FILES: Record<string, string> = {
  'Pascua_CV.pdf': '/files/Pascua%20CV.pdf',
  'Pascua CV.pdf': '/files/Pascua%20CV.pdf',
  'IMRAD_DRAFT.docx': '/files/IMRAD_DRAFT.docx',
  'sample-document.pdf': '/files/sample-document.pdf',
  'sample-document.doc': '/files/sample-document.doc',
  'sample-image.jpg': '/files/sample-image.jpg',
  'Welcome to FileFlow.pdf': '/files/sample-document.pdf',
  'Old Report.pdf': '/files/sample-document.pdf',
  'API Spec.pdf': '/files/sample-document.pdf',
  'Q1 Campaign Report.pdf': '/files/sample-document.pdf',
};

const TEXT_PREVIEW_EXTENSIONS = [
  'txt',
  'md',
  'json',
  'js',
  'ts',
  'tsx',
  'jsx',
  'html',
  'css',
  'xml',
  'csv',
  'log',
];

const IMAGE_PREVIEW_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'svg',
  'webp',
  'bmp',
  'heic',
  'tif',
  'tiff',
  'avif',
];

const OFFICE_PREVIEW_EXTENSIONS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
const OFFICE_EMBED_BASE_URL = 'https://view.officeapps.live.com/op/embed.aspx?src=';
const OFFICE_MIME_EXTENSION_HINTS: Array<{ match: string; extension: string }> = [
  {
    match: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
  },
  { match: 'application/msword', extension: 'doc' },
  {
    match: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: 'xlsx',
  },
  { match: 'application/vnd.ms-excel', extension: 'xls' },
  {
    match: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    extension: 'pptx',
  },
  { match: 'application/vnd.ms-powerpoint', extension: 'ppt' },
];

const resolveOfficeExtension = (extension: string, mimeType: string): string | null => {
  const normalizedExtension = extension.trim().toLowerCase();
  if (OFFICE_PREVIEW_EXTENSIONS.includes(normalizedExtension)) {
    return normalizedExtension;
  }

  const normalizedMimeType = mimeType.trim().toLowerCase();
  const match = OFFICE_MIME_EXTENSION_HINTS.find((entry) =>
    normalizedMimeType.includes(entry.match)
  );
  return match?.extension || null;
};

const isRemoteHttpFile = (value: string): boolean => /^https?:\/\//i.test(value);

const isWebRelativePreviewUri = (uri: string): boolean => {
  return uri.startsWith('/') || uri.startsWith('./') || uri.startsWith('../');
};

const normalizePreviewUri = (rawUri?: string): string | null => {
  if (!rawUri) {
    return null;
  }

  const trimmed = rawUri.trim();
  if (!trimmed) {
    return null;
  }

  if (isRemoteHttpFile(trimmed) || isWebRelativePreviewUri(trimmed) || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }

  return trimmed;
};

const findAvailableFile = (name: string): string | null => {
  if (AVAILABLE_FILES[name]) {
    return AVAILABLE_FILES[name];
  }

  const normalized = name.replace(/[\s_-]+/g, '_').toLowerCase();
  for (const [key, value] of Object.entries(AVAILABLE_FILES)) {
    if (key.replace(/[\s_-]+/g, '_').toLowerCase() === normalized) {
      return value;
    }
  }

  return null;
};

const toAbsoluteUrl = (value: string): string | null => {
  if (isRemoteHttpFile(value)) {
    return value;
  }

  if (!isWebRelativePreviewUri(value)) {
    return null;
  }

  const location = (globalThis as { location?: Location }).location;
  if (!location?.origin) {
    return null;
  }

  const withLeadingSlash = value.startsWith('/') ? value : `/${value}`;
  return `${location.origin}${withLeadingSlash}`;
};

const getOfficePreviewUrl = (fileUrl: string, extension: string): string | null => {
  const normalizedExtension = extension.trim().toLowerCase();
  if (normalizedExtension === 'pdf') {
    return fileUrl;
  }

  const absoluteUrl = toAbsoluteUrl(fileUrl);
  if (!absoluteUrl) {
    return null;
  }

  if (OFFICE_PREVIEW_EXTENSIONS.includes(normalizedExtension)) {
    return `${OFFICE_EMBED_BASE_URL}${encodeURIComponent(absoluteUrl)}`;
  }

  return `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(absoluteUrl)}`;
};

const canUseEmbeddedPreview = (uri: string): boolean => {
  return (
    isWebRelativePreviewUri(uri) ||
    isRemoteHttpFile(uri) ||
    uri.startsWith('blob:') ||
    uri.startsWith('data:')
  );
};

const getFileUrl = (item: FileItem): string | null => {
  const fromItem = normalizePreviewUri(item.previewUri);
  if (fromItem) {
    return fromItem;
  }

  const mapped = findAvailableFile(item.name);
  if (mapped) {
    const fromMapped = normalizePreviewUri(mapped);
    if (fromMapped) {
      return fromMapped;
    }
  }

  return normalizePreviewUri(item.previewUri);
};

const isLikelySameOrigin = (urlValue: string): boolean => {
  if (isWebRelativePreviewUri(urlValue)) {
    return true;
  }

  if (!isRemoteHttpFile(urlValue)) {
    return false;
  }

  try {
    const parsed = new URL(urlValue);
    const location = (globalThis as { location?: Location }).location;
    return Boolean(location?.origin && parsed.origin === location.origin);
  } catch {
    return false;
  }
};

const formatTime = (timestamp: string): string => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown';
  }

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const FilePreviewScreen: React.FC<FilePreviewScreenProps> = ({ item, onClose }) => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();

  const [resolvedFileUrl, setResolvedFileUrl] = useState<string | null>(
    isFileItem(item) ? getFileUrl(item) : null
  );
  const [documentContent, setDocumentContent] = useState('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFileItem(item)) {
      setResolvedFileUrl(null);
      return;
    }

    const nextFileUrl = getFileUrl(item);
    setResolvedFileUrl(nextFileUrl);
  }, [item]);

  useEffect(() => {
    let isCancelled = false;

    setDocumentContent('');
    setPreviewError(null);

    if (!isFileItem(item)) {
      return () => {
        isCancelled = true;
      };
    }

    const extension = item.extension.toLowerCase();
    if (!TEXT_PREVIEW_EXTENSIONS.includes(extension)) {
      return () => {
        isCancelled = true;
      };
    }

    if (!resolvedFileUrl) {
      setPreviewError('File source is not available for text preview.');
      return () => {
        isCancelled = true;
      };
    }

    setIsPreviewLoading(true);

    void (async () => {
      try {
        const response = await fetch(resolvedFileUrl);
        if (!response.ok) {
          throw new Error();
        }

        const content = await response.text();
        if (!isCancelled) {
          setDocumentContent(content);
          setPreviewError(null);
        }
      } catch {
        if (!isCancelled) {
          setPreviewError('Unable to render text preview for this file.');
        }
      } finally {
        if (!isCancelled) {
          setIsPreviewLoading(false);
        }
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [item, resolvedFileUrl]);

  const fileKind = useMemo(() => {
    if (!isFileItem(item)) {
      return {
        isImage: false,
        isPdf: false,
        isOffice: false,
        isText: false,
      };
    }

    const extension = item.extension.toLowerCase();
    const mimeType = item.mimeType.toLowerCase();
    const officeExtension = resolveOfficeExtension(extension, mimeType);

    return {
      isImage: IMAGE_PREVIEW_EXTENSIONS.includes(extension) || mimeType.startsWith('image/'),
      isPdf: extension === 'pdf' || mimeType === 'application/pdf',
      isOffice: Boolean(officeExtension),
      isText: TEXT_PREVIEW_EXTENSIONS.includes(extension),
    };
  }, [item]);

  useEffect(() => {
    if (!isFileItem(item)) {
      setIsPreviewLoading(false);
      return;
    }

    if ((fileKind.isPdf || fileKind.isOffice) && resolvedFileUrl) {
      setIsPreviewLoading(true);
    }
  }, [fileKind.isOffice, fileKind.isPdf, item, resolvedFileUrl]);

  useEffect(() => {
    if (!isFileItem(item)) {
      return;
    }

    if (resolvedFileUrl?.startsWith('blob:') && item.owner !== getCurrentUser()) {
      setPreviewError(
        'This preview is a temporary browser URL from the uploader session. Re-upload the file after fixing the backend upload and preview flow.'
      );
    }
  }, [item, resolvedFileUrl]);

  useEffect(() => {
    let isCancelled = false;

    if (!isFileItem(item) || !fileKind.isPdf || !resolvedFileUrl || !isLikelySameOrigin(resolvedFileUrl)) {
      return () => {
        isCancelled = true;
      };
    }

    void (async () => {
      try {
        const response = await fetch(resolvedFileUrl, { method: 'HEAD' });
        if (!response.ok) {
          if (!isCancelled) {
            setPreviewError(`Failed to load PDF source (${response.status}).`);
          }
          return;
        }

        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          if (!isCancelled) {
            setPreviewError('Preview source returned an HTML page instead of a PDF file.');
          }
          return;
        }

        if (!isCancelled) {
          setPreviewError(null);
        }
      } catch {
        // Let the iframe attempt rendering when HEAD checks are unavailable.
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [fileKind.isPdf, item, resolvedFileUrl]);

  const handleDownload = useCallback(() => {
    if (!isFileItem(item)) {
      return;
    }

    const fileUrl = resolvedFileUrl;
    if (!fileUrl) {
      showToast(`File ${item.name} is not available for download`, 'warning');
      return;
    }

    const webDocument = (globalThis as { document?: Document }).document;
    if (!webDocument?.createElement) {
      showToast('Download is not supported in this browser', 'warning');
      return;
    }

    try {
      const link = webDocument.createElement('a');
      link.href = fileUrl;
      link.download = item.name;
      link.rel = 'noopener';
      link.style.display = 'none';
      webDocument.body?.appendChild(link);
      link.click();
      webDocument.body?.removeChild(link);
      showToast(`Downloading ${item.name}...`, 'info');
    } catch {
      showToast(`Failed to download ${item.name}`, 'error');
    }
  }, [item, resolvedFileUrl, showToast]);

  const handleOpenInNewTab = useCallback(() => {
    if (!isFileItem(item)) {
      return;
    }

    const fileUrl = resolvedFileUrl;
    if (!fileUrl || typeof globalThis.open !== 'function') {
      showToast('Cannot open preview in new tab', 'warning');
      return;
    }

    const extension = item.extension.toLowerCase();
    const officeExtension = resolveOfficeExtension(extension, item.mimeType);
    const targetUrl = officeExtension ? getOfficePreviewUrl(fileUrl, officeExtension) || fileUrl : fileUrl;

    globalThis.open(targetUrl, '_blank', 'noopener,noreferrer');
  }, [item, resolvedFileUrl, showToast]);

  const ownerLabel = useMemo(() => {
    if (!isFileItem(item)) {
      return '';
    }

    return item.owner === getCurrentUser() ? 'You' : item.owner.split('@')[0];
  }, [item]);

  const renderPreviewContent = () => {
    if (!isFileItem(item)) {
      return (
        <View style={styles.placeholderWrap}>
          <FileIcon extension="" isFolder size={72} />
          <Text style={[styles.placeholderTitle, { color: theme.colors.text }]}>Folder preview is unavailable</Text>
        </View>
      );
    }

    const extension = item.extension.toLowerCase();
    const officeExtension = resolveOfficeExtension(extension, item.mimeType);

    if (fileKind.isText) {
      return (
        <View style={[styles.documentSurface, { backgroundColor: theme.colors.surface }]}> 
          {isPreviewLoading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={[styles.stateText, { color: theme.colors.textSecondary }]}>Loading file preview...</Text>
            </View>
          ) : previewError ? (
            <View style={styles.centerState}>
              <Text style={[styles.stateText, { color: theme.colors.warning }]}>{previewError}</Text>
            </View>
          ) : (
            <ScrollView
              style={styles.documentScroll}
              contentContainerStyle={styles.documentScrollContent}
              showsVerticalScrollIndicator
            >
              <View style={[styles.documentPaper, { backgroundColor: theme.dark ? '#131313' : '#FFFFFF' }]}> 
                <Text style={[styles.documentText, { color: theme.colors.text }]}> 
                  {documentContent.trim().length > 0 ? documentContent : 'This file is empty.'}
                </Text>
              </View>
            </ScrollView>
          )}
        </View>
      );
    }

    if (fileKind.isImage && resolvedFileUrl) {
      return (
        <View style={[styles.imageWrap, { backgroundColor: theme.colors.surface }]}> 
          <Image source={{ uri: resolvedFileUrl }} style={styles.imagePreview} resizeMode="contain" />
        </View>
      );
    }

    if (fileKind.isPdf || fileKind.isOffice) {
      const previewExtension = fileKind.isPdf ? 'pdf' : officeExtension || extension;

      if (!resolvedFileUrl) {
        return (
          <View style={styles.placeholderWrap}>
            <FileIcon extension={previewExtension} size={72} />
            <Text style={[styles.placeholderTitle, { color: theme.colors.text }]}>File source is not available for preview</Text>
            <Text style={[styles.placeholderMeta, { color: theme.colors.textSecondary }]}> 
              {item.name} • {formatFileSize(item.size)}
            </Text>
          </View>
        );
      }

      const previewUrl = getOfficePreviewUrl(resolvedFileUrl, previewExtension);
      if (!previewUrl || !canUseEmbeddedPreview(previewUrl) || previewError) {
        return (
          <View style={styles.placeholderWrap}>
            <FileIcon extension={previewExtension} size={72} />
            <Text style={[styles.placeholderTitle, { color: previewError ? theme.colors.warning : theme.colors.text }]}> 
              {previewError || 'In-app preview is unavailable for this file'}
            </Text>
            <Text style={[styles.placeholderMeta, { color: theme.colors.textSecondary }]}> 
              {item.name} • {formatFileSize(item.size)}
            </Text>
            <View style={styles.placeholderActions}>
              <Pressable
                onPress={handleOpenInNewTab}
                style={[styles.ghostButton, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}
              >
                <Ionicons name="open-outline" size={16} color={theme.colors.text} />
                <Text style={[styles.ghostButtonText, { color: theme.colors.text }]}>Open in new tab</Text>
              </Pressable>
              <Pressable
                onPress={handleDownload}
                style={[styles.primaryButton, { backgroundColor: theme.colors.primary }]}
              >
                <Ionicons name="download-outline" size={16} color="#fff" />
                <Text style={styles.primaryButtonText}>Download</Text>
              </Pressable>
            </View>
          </View>
        );
      }

      return (
        <View style={[styles.viewerWrap, { backgroundColor: theme.colors.surface }]}> 
          <View style={[styles.viewerToolbar, { borderBottomColor: theme.colors.divider }]}> 
            <View style={styles.viewerTitleWrap}> 
              <FileIcon extension={previewExtension} size={22} />
              <View style={styles.viewerTitleTextWrap}>
                <Text style={[styles.viewerFileName, { color: theme.colors.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.viewerMeta, { color: theme.colors.textSecondary }]}> 
                  {formatFileSize(item.size)} • {previewExtension.toUpperCase()} document
                </Text>
              </View>
            </View>

            <View style={styles.viewerToolbarActions}>
              <Pressable
                onPress={handleOpenInNewTab}
                style={[styles.viewerToolbarButton, { borderColor: theme.colors.border }]}
              >
                <Ionicons name="open-outline" size={16} color={theme.colors.text} />
              </Pressable>
              <Pressable
                onPress={handleDownload}
                style={[styles.viewerToolbarButton, { borderColor: theme.colors.border }]}
              >
                <Ionicons name="download-outline" size={16} color={theme.colors.primary} />
              </Pressable>
            </View>
          </View>

          <View style={styles.viewerFrameWrap}>
            <iframe
              src={previewUrl}
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                backgroundColor: '#0E0E10',
              }}
              title={item.name}
              onLoad={() => setIsPreviewLoading(false)}
            />

            {isPreviewLoading ? (
              <View style={styles.viewerLoadingOverlay}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                <Text style={[styles.stateText, { color: theme.colors.textSecondary }]}>Loading preview...</Text>
              </View>
            ) : null}
          </View>
        </View>
      );
    }

    return (
      <View style={styles.placeholderWrap}>
        <FileIcon extension={extension} size={72} />
        <Text style={[styles.placeholderTitle, { color: theme.colors.text }]}>Preview is unavailable for this file type</Text>
        <Text style={[styles.placeholderMeta, { color: theme.colors.textSecondary }]}> 
          {item.name} • {formatFileSize(item.size)}
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: '#111316' }]}> 
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + spacing.md,
            borderBottomColor: '#242932',
            backgroundColor: '#15181E',
          },
        ]}
      >
        <View style={styles.topBarLeft}>
          <Pressable onPress={onClose} style={[styles.iconAction, { borderColor: '#2B313B' }]}> 
            <Ionicons name="arrow-back" size={20} color="#F1F3F5" />
          </Pressable>
          <View style={styles.topBarTitleWrap}>
            <Text style={styles.topBarTitle} numberOfLines={1}>
              {item.name}
            </Text>
            {isFileItem(item) ? (
              <Text style={styles.topBarSubtitle} numberOfLines={1}>
                {ownerLabel} • {formatFileSize(item.size)} • Updated {formatTime(item.modifiedAt)}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.topBarActions}>
          {isFileItem(item) ? (
            <>
              <Pressable onPress={handleDownload} style={[styles.iconAction, { borderColor: '#2B313B' }]}> 
                <Ionicons name="download-outline" size={18} color="#FF8A33" />
              </Pressable>
              <Pressable onPress={handleOpenInNewTab} style={[styles.iconAction, { borderColor: '#2B313B' }]}> 
                <Ionicons name="open-outline" size={18} color="#F1F3F5" />
              </Pressable>
            </>
          ) : null}
        </View>
      </View>

      <View style={styles.contentArea}>{renderPreviewContent()}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    borderBottomWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  topBarLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  topBarTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  topBarTitle: {
    color: '#F8F9FA',
    fontSize: 30,
    fontWeight: '700',
  },
  topBarSubtitle: {
    marginTop: spacing.xs,
    color: '#9BA3AF',
    fontSize: 13,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconAction: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  contentArea: {
    flex: 1,
    padding: spacing.md,
  },
  viewerWrap: {
    flex: 1,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: '#20242B',
    overflow: 'hidden',
    ...shadow.md,
  },
  viewerToolbar: {
    borderBottomWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  viewerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  viewerTitleTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  viewerFileName: {
    fontSize: 15,
    fontWeight: '700',
  },
  viewerMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  viewerToolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  viewerToolbarButton: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  viewerFrameWrap: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#0E0E10',
  },
  viewerLoadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 17, 20, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
  },
  documentSurface: {
    flex: 1,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: '#20242B',
    overflow: 'hidden',
  },
  documentScroll: {
    flex: 1,
  },
  documentScrollContent: {
    padding: spacing.xl,
  },
  documentPaper: {
    borderRadius: borderRadius.md,
    padding: spacing.xl,
    minHeight: 420,
  },
  documentText: {
    fontSize: 14,
    lineHeight: 24,
  },
  imageWrap: {
    flex: 1,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: '#20242B',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  imagePreview: {
    width: '100%',
    height: '100%',
  },
  placeholderWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: '#20242B',
    backgroundColor: '#14171C',
  },
  placeholderTitle: {
    fontSize: 17,
    textAlign: 'center',
    fontWeight: '600',
  },
  placeholderMeta: {
    fontSize: 13,
    textAlign: 'center',
  },
  placeholderActions: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ghostButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  ghostButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  primaryButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
  },
});

export default FilePreviewScreen;
