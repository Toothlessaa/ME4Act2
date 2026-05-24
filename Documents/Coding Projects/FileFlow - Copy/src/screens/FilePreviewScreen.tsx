/**
 * File Preview Screen for FileFlow
 * Allows users to preview files, view/edit document content, and add comments
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  FlatList,
  Animated,
  Platform,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Image,
  ActivityIndicator,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import { WebView } from 'react-native-webview';
import { useTheme, spacing, borderRadius, shadow } from '../theme';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import type { Comment, FileItem, Item } from '@/types/file';
import { isFileItem } from '@/types/file';
import { formatFileSize } from '../api/filesApi';
import { API_BASE_URL, getCurrentUser } from '../config/mockServer';
import FileIcon from '../components/FileIcon';
import type { FilePreviewScreenProps } from '@/types/ui/FilePreviewScreenProps';

// Map of available files in assets/files directory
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

const findAvailableFile = (name: string): string | null => {
  if (AVAILABLE_FILES[name]) return AVAILABLE_FILES[name];
  // Try normalising spaces / underscores / hyphens
  const normalised = name.replace(/[\s_-]+/g, '_').toLowerCase();
  for (const [key, value] of Object.entries(AVAILABLE_FILES)) {
    if (key.replace(/[\s_-]+/g, '_').toLowerCase() === normalised) return value;
  }
  return null;
};

const isRemoteHttpFile = (value: string): boolean => /^https?:\/\//i.test(value);

const normalizePreviewUri = (rawUri?: string): string | null => {
  if (!rawUri) {
    return null;
  }

  if (Platform.OS !== 'web') {
    if (rawUri.startsWith('blob:')) {
      return null;
    }

    if (rawUri.startsWith('/')) {
      return `${API_BASE_URL.replace(/\/$/, '')}${rawUri}`;
    }

    if (isRemoteHttpFile(rawUri)) {
      try {
        const url = new URL(rawUri);
        if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
          const apiUrl = new URL(API_BASE_URL);
          url.hostname = apiUrl.hostname;
          if (!url.port) {
            url.port = apiUrl.port;
          }
          return url.toString();
        }
      } catch {
        // Fallback to raw URI when URL parsing fails.
      }
    }
  }

  return rawUri;
};

// Get actual file URL for a file item
const getFileUrl = (item: FileItem): string | null => {
  const fromItem = normalizePreviewUri(item.previewUri);
  if (fromItem) {
    return fromItem;
  }

  // Prefer static file mappings (always reliable, survives page reloads)
  const mapped = findAvailableFile(item.name);
  if (mapped) {
    const fromMapped = normalizePreviewUri(mapped);
    if (fromMapped) return fromMapped;
  }

  return null;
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

// Mock comments data
const getMockComments = (itemId: string): Comment[] => [
  {
    id: '1',
    userId: 'user1',
    userName: 'John Doe',
    text: 'This looks great! Can we update the header section?',
    timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    replies: [
      {
        id: '1-1',
        userId: 'user2',
        userName: 'Jane Smith',
        text: 'Sure, I\'ll work on it today.',
        timestamp: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
      },
    ],
  },
  {
    id: '2',
    userId: 'user3',
    userName: 'Mike Johnson',
    text: 'Please review the changes I made on page 3.',
    timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  },
];

const getOfficePreviewUrl = (fileUrl: string, extension: string): string | null => {
  const normalizedExtension = extension.trim().toLowerCase();
  if (normalizedExtension === 'pdf') {
    return fileUrl;
  }

  if (!isRemoteHttpFile(fileUrl)) {
    return null;
  }

  if (OFFICE_PREVIEW_EXTENSIONS.includes(normalizedExtension)) {
    return `${OFFICE_EMBED_BASE_URL}${encodeURIComponent(fileUrl)}`;
  }

  return `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(fileUrl)}`;
};

const isWebRelativePreviewUri = (uri: string): boolean => {
  if (Platform.OS !== 'web') {
    return false;
  }

  return uri.startsWith('/') || uri.startsWith('./') || uri.startsWith('../');
};

const canUseEmbeddedPreview = (uri: string): boolean => {
  if (Platform.OS === 'web' && uri.startsWith('blob:')) {
    return true;
  }

  return (
    isWebRelativePreviewUri(uri) ||
    isRemoteHttpFile(uri) ||
    uri.startsWith('file://') ||
    uri.startsWith('content://') ||
    uri.startsWith('data:')
  );
};

export const FilePreviewScreen: React.FC<FilePreviewScreenProps> = ({ item, onClose }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();

  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [showComments, setShowComments] = useState(false);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [documentContent, setDocumentContent] = useState('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showImageZoom, setShowImageZoom] = useState(false);
  const [resolvedFileUrl, setResolvedFileUrl] = useState<string | null>(
    isFileItem(item) ? getFileUrl(item) : null
  );

  // Animation
  const fadeIn = useRef(new Animated.Value(0)).current;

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

    setComments(getMockComments(item.id));
    setDocumentContent('');
    setPreviewError(null);
    setIsPreviewLoading(false);
    setShowImageZoom(false);

    const loadTextPreview = async () => {
      if (!isFileItem(item)) {
        return;
      }

      const extension = item.extension.toLowerCase();
      if (!TEXT_PREVIEW_EXTENSIONS.includes(extension)) {
        return;
      }

      const fileUrl = resolvedFileUrl;
      if (!fileUrl) {
        if (!isCancelled) {
          setPreviewError('File source is not available for text preview.');
        }
        return;
      }

      if (!isCancelled) {
        setIsPreviewLoading(true);
      }

      try {
        let content = '';

        if (fileUrl.startsWith('file://') && Platform.OS !== 'web') {
          content = await FileSystem.readAsStringAsync(fileUrl);
        } else {
          const response = await fetch(fileUrl);
          if (!response.ok) {
            throw new Error(`Failed to load file (${response.status})`);
          }
          content = await response.text();
        }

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
    };

    loadTextPreview();
    
    Animated.timing(fadeIn, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
    
    return () => {
      isCancelled = true;
    };
  }, [item, resolvedFileUrl]);

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffHours < 1) {
      return 'Just now';
    } else if (diffHours < 24) {
      return `${diffHours}h ago`;
    } else if (diffDays < 7) {
      return `${diffDays}d ago`;
    } else {
      return date.toLocaleDateString();
    }
  };

  const handleAddComment = () => {
    if (!newComment.trim()) return;

    const comment: Comment = {
      id: Date.now().toString(),
      userId: user?.email || 'me',
      userName: user?.name || 'You',
      text: newComment.trim(),
      timestamp: new Date().toISOString(),
    };

    if (replyingTo) {
      // Add as reply
      setComments(
        comments.map((c) =>
          c.id === replyingTo
            ? { ...c, replies: [...(c.replies || []), comment] }
            : c
        )
      );
      setReplyingTo(null);
    } else {
      // Add as new comment
      setComments([comment, ...comments]);
    }

    setNewComment('');
    showToast('Comment added', 'success');
  };

  const handleDownload = async () => {
    if (!isFileItem(item)) return;

    const fileUrl = resolvedFileUrl;

    if (!fileUrl) {
      showToast(`File ${item.name} is not available for download on this device`, 'warning');
      return;
    }
    
    // For web platform, create a download link
    if (Platform.OS === 'web') {
      showToast(`Downloading ${item.name}...`, 'info');
      
      try {
        // Create anchor element for download
        const link = document.createElement('a');
        link.href = fileUrl;
        link.download = item.name;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        // Show success after a brief delay
        setTimeout(() => {
          showToast(`${item.name} downloaded successfully!`, 'success');
        }, 500);
      } catch (error) {
        showToast(`Failed to download ${item.name}`, 'error');
      }
    } else {
      // For native platforms, use Linking to open file or file system APIs
      try {
        await Linking.openURL(fileUrl);
        showToast(`Opening ${item.name}...`, 'info');
      } catch (error) {
        showToast(`Failed to open ${item.name}`, 'error');
      }
    }
  };

  const imageExtensions = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'heic', 'tif', 'tiff', 'avif'];
  const currentImageUri =
    isFileItem(item) &&
    (imageExtensions.includes(item.extension.toLowerCase()) ||
      item.mimeType.toLowerCase().startsWith('image/'))
      ? resolvedFileUrl
      : null;

  const getFilePreviewContent = () => {
    if (!isFileItem(item)) {
      return (
        <View style={styles.previewPlaceholder}>
          <FileIcon extension="" isFolder size={80} />
          <Text style={[styles.previewText, { color: theme.colors.textSecondary }]}>
            Folder preview not available
          </Text>
        </View>
      );
    }

    const ext = item.extension.toLowerCase();
    const mimeType = item.mimeType.toLowerCase();
    const officeExtension = resolveOfficeExtension(ext, mimeType);
    const isImageFile = imageExtensions.includes(ext) || mimeType.startsWith('image/');
    const isPdfFile = ext === 'pdf' || mimeType === 'application/pdf';

    // Text-like file preview from actual file content
    if (TEXT_PREVIEW_EXTENSIONS.includes(ext)) {
      return (
        <View style={[styles.docPreviewContainer, { backgroundColor: theme.colors.surface }]}> 
          <View style={[styles.docToolbar, { borderBottomColor: theme.colors.divider }]}> 
            <View style={styles.docToolbarLeft}>
              <FileIcon extension={ext} size={24} />
              <View style={styles.docTitleContainer}>
                <Text style={[styles.docFileName, { color: theme.colors.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.docMeta, { color: theme.colors.textTertiary }]}> 
                  {formatFileSize(item.size)} • Last modified: {formatTime(item.modifiedAt)}
                </Text>
              </View>
            </View>
          </View>

          <ScrollView 
            style={styles.docScrollView}
            contentContainerStyle={styles.docContentContainer}
            showsVerticalScrollIndicator={true}
          >
            <View style={[styles.documentPaper, { backgroundColor: '#fff', ...shadow.md }]}> 
              {isPreviewLoading ? (
                <View style={styles.previewStatusWrap}>
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                  <Text style={[styles.previewStatusText, { color: theme.colors.textSecondary }]}>Loading file preview...</Text>
                </View>
              ) : previewError ? (
                <View style={styles.previewStatusWrap}>
                  <Text style={[styles.previewStatusText, { color: theme.colors.warning }]}>{previewError}</Text>
                </View>
              ) : (
                <Text style={[styles.documentText, { color: '#333' }]}> 
                  {documentContent.trim().length > 0 ? documentContent : 'This file is empty.'}
                </Text>
              )}
            </View>
          </ScrollView>

          <View style={[styles.editActions, { backgroundColor: theme.colors.surfaceElevated, borderTopColor: theme.colors.divider }]}> 
            <Pressable
              onPress={handleDownload}
              style={[styles.actionButton, { backgroundColor: theme.colors.primary }]}
            >
              <Text style={[styles.actionButtonText, { color: '#fff' }]}>Download</Text>
            </Pressable>
          </View>
        </View>
      );
    }

    // Image preview
    if (isImageFile) {
      const fileUrl = resolvedFileUrl;

      if (fileUrl) {
        return (
          <View style={[styles.imagePreview, { backgroundColor: theme.colors.surfaceElevated }]}> 
            <Pressable
              onPress={() => setShowImageZoom(true)}
              style={({ pressed }) => [styles.imagePreviewTapTarget, pressed && { opacity: 0.9 }]}
            >
              <Image source={{ uri: fileUrl }} style={styles.imagePreviewActual} resizeMode="contain" />
            </Pressable>

            <Text style={[styles.previewLabel, { color: theme.colors.textSecondary }]}>Tap image to enlarge</Text>
            <Text style={[styles.previewNote, { color: theme.colors.textTertiary }]}>{item.name}</Text>

            <Pressable
              onPress={handleDownload}
              style={[styles.previewDownloadButton, { backgroundColor: theme.colors.primary }]}
            >
              <Ionicons name="download-outline" size={18} color="#fff" />
              <Text style={styles.previewDownloadButtonText}>Download</Text>
            </Pressable>
          </View>
        );
      }

      return (
        <View style={[styles.imagePreview, { backgroundColor: theme.colors.surfaceElevated }]}> 
          <Svg width={120} height={120} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={1}>
            <Rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <Circle cx="8.5" cy="8.5" r="1.5" />
            <Path d="M21 15l-5-5L5 21" />
          </Svg>
          <Text style={[styles.previewLabel, { color: theme.colors.textSecondary }]}>
            Image Preview
          </Text>
          <Text style={[styles.previewNote, { color: theme.colors.textTertiary }]}> 
            {item.name}
          </Text>
          <Text style={[styles.previewNote, { color: theme.colors.warning, marginTop: spacing.sm }]}>Image file not available for preview</Text>
        </View>
      );
    }

    // PDF and office document preview
    if (isPdfFile || officeExtension) {
      const previewExtension = isPdfFile ? 'pdf' : officeExtension || ext;
      const fileUrl = resolvedFileUrl;

      // If a previous render attempt failed (e.g. WebView onError), show fallback
      if (previewError) {
        return (
          <View style={styles.previewPlaceholder}>
            <FileIcon extension={previewExtension} size={80} />
            <Text style={[styles.previewText, { color: theme.colors.warning }]}>
              {previewError}
            </Text>
            <Text style={[styles.previewNote, { color: theme.colors.textTertiary }]}>
              {item.name} • {formatFileSize(item.size)}
            </Text>
            <Pressable
              onPress={handleDownload}
              style={[styles.previewDownloadButton, { backgroundColor: theme.colors.primary }]}
            >
              <Ionicons name="download-outline" size={18} color="#fff" />
              <Text style={styles.previewDownloadButtonText}>Download</Text>
            </Pressable>
          </View>
        );
      }

      if (fileUrl) {
        const previewUrl = getOfficePreviewUrl(fileUrl, previewExtension);

        if (previewUrl) {
          if (!canUseEmbeddedPreview(previewUrl)) {
            return (
              <View style={styles.previewPlaceholder}>
                <FileIcon extension={previewExtension} size={80} />
                <Text style={[styles.previewText, { color: theme.colors.textSecondary }]}> 
                  In-app preview is unavailable on this device for this file
                </Text>
                <Text style={[styles.previewNote, { color: theme.colors.textTertiary }]}> 
                  {item.name} • {formatFileSize(item.size)}
                </Text>
                <Pressable
                  onPress={handleDownload}
                  style={[styles.previewDownloadButton, { backgroundColor: theme.colors.primary }]}
                >
                  <Ionicons name="download-outline" size={18} color="#fff" />
                  <Text style={styles.previewDownloadButtonText}>Download</Text>
                </Pressable>
              </View>
            );
          }

          if (Platform.OS === 'web') {
            return (
              <View style={styles.pdfPreviewContainer}>
                <View style={[styles.pdfToolbar, { borderBottomColor: theme.colors.divider, backgroundColor: theme.colors.surface }]}> 
                  <View style={styles.pdfToolbarLeft}>
                    <FileIcon extension={previewExtension} size={24} />
                    <View style={styles.pdfTitleContainer}>
                      <Text style={[styles.pdfFileName, { color: theme.colors.text }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.pdfMeta, { color: theme.colors.textTertiary }]}> 
                        {formatFileSize(item.size)} • {previewExtension.toUpperCase()} document
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.pdfIframeContainer}>
                  <iframe
                    src={previewUrl}
                    style={{
                      width: '100%',
                      height: '100%',
                      border: 'none',
                      backgroundColor: '#525659',
                    }}
                    title={item.name}
                  />
                </View>
              </View>
            );
          }

          return (
            <View style={styles.pdfPreviewContainer}>
              <View style={[styles.pdfToolbar, { borderBottomColor: theme.colors.divider, backgroundColor: theme.colors.surface }]}> 
                <View style={styles.pdfToolbarLeft}>
                  <FileIcon extension={previewExtension} size={24} />
                  <View style={styles.pdfTitleContainer}>
                    <Text style={[styles.pdfFileName, { color: theme.colors.text }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={[styles.pdfMeta, { color: theme.colors.textTertiary }]}> 
                      {formatFileSize(item.size)} • {previewExtension.toUpperCase()} document
                    </Text>
                  </View>
                </View>
              </View>
              <WebView
                source={{ uri: previewUrl }}
                style={styles.previewWebView}
                originWhitelist={['*']}
                allowFileAccess
                allowUniversalAccessFromFileURLs
                javaScriptEnabled
                scalesPageToFit
                startInLoadingState
                renderLoading={() => (
                  <View style={styles.previewStatusWrap}>
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  </View>
                )}
                onError={() => setPreviewError(`Unable to render ${previewExtension.toUpperCase()} preview on this device.`)}
                onHttpError={() => setPreviewError(`Failed to load ${previewExtension.toUpperCase()} file from server.`)}
              />
            </View>
          );
        }

        return (
          <View style={styles.previewPlaceholder}>
            <FileIcon extension={previewExtension} size={80} />
            <Text style={[styles.previewText, { color: theme.colors.textSecondary }]}> 
              In-app preview is unavailable for this local {previewExtension.toUpperCase()} file
            </Text>
            <Text style={[styles.previewNote, { color: theme.colors.textTertiary }]}> 
              {item.name} • {formatFileSize(item.size)}
            </Text>
            <Pressable
              onPress={handleDownload}
              style={[styles.previewDownloadButton, { backgroundColor: theme.colors.primary }]}
            >
              <Ionicons name="download-outline" size={18} color="#fff" />
              <Text style={styles.previewDownloadButtonText}>Download</Text>
            </Pressable>
          </View>
        );
      }

      // Source for file is missing.
      return (
        <View style={styles.previewPlaceholder}>
          <FileIcon extension={previewExtension} size={80} />
          <Text style={[styles.previewText, { color: theme.colors.textSecondary }]}> 
            File source is not available for preview
          </Text>
          <Text style={[styles.previewNote, { color: theme.colors.textTertiary }]}> 
            {item.name} • {formatFileSize(item.size)}
          </Text>
        </View>
      );
    }

    // Default preview
    return (
      <View style={styles.previewPlaceholder}>
        <FileIcon extension={ext} size={80} />
        <Text style={[styles.previewText, { color: theme.colors.textSecondary }]}> 
          Preview not available for this file type
        </Text>
        <Text style={[styles.previewNote, { color: theme.colors.textTertiary }]}> 
          {item.name} • {formatFileSize(item.size)}
        </Text>
        <Pressable
          onPress={handleDownload}
          style={[styles.previewDownloadButton, { backgroundColor: theme.colors.primary }]}
        >
          <Ionicons name="download-outline" size={18} color="#fff" />
          <Text style={styles.previewDownloadButtonText}>Download</Text>
        </Pressable>
      </View>
    );
  };

  const renderComment = ({ item: comment }: { item: Comment }) => (
    <View style={[styles.commentCard, { backgroundColor: theme.colors.surface }]}>
      <View style={styles.commentHeader}>
        <View style={[styles.commentAvatar, { backgroundColor: theme.colors.primary }]}>
          <Text style={styles.commentAvatarText}>
            {comment.userName[0].toUpperCase()}
          </Text>
        </View>
        <View style={styles.commentMeta}>
          <Text style={[styles.commentAuthor, { color: theme.colors.text }]}>
            {comment.userName}
          </Text>
          <Text style={[styles.commentTime, { color: theme.colors.textTertiary }]}>
            {formatTime(comment.timestamp)}
          </Text>
        </View>
      </View>
      <Text style={[styles.commentText, { color: theme.colors.text }]}>
        {comment.text}
      </Text>
      
      {/* Replies */}
      {comment.replies && comment.replies.length > 0 && (
        <View style={styles.repliesContainer}>
          {comment.replies.map((reply) => (
            <View key={reply.id} style={[styles.replyCard, { borderLeftColor: theme.colors.primary }]}>
              <View style={styles.replyHeader}>
                <Text style={[styles.replyAuthor, { color: theme.colors.text }]}>
                  {reply.userName}
                </Text>
                <Text style={[styles.replyTime, { color: theme.colors.textTertiary }]}>
                  {formatTime(reply.timestamp)}
                </Text>
              </View>
              <Text style={[styles.replyText, { color: theme.colors.text }]}>
                {reply.text}
              </Text>
            </View>
          ))}
        </View>
      )}
      
      <Pressable
        onPress={() => setReplyingTo(comment.id)}
        style={styles.replyButton}
      >
        <Text style={[styles.replyButtonText, { color: theme.colors.primary }]}>
          Reply
        </Text>
      </Pressable>
    </View>
  );

  return (
    <Animated.View style={[styles.container, { backgroundColor: theme.colors.background, opacity: fadeIn }]}>
      {/* Header */}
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
        <Pressable onPress={onClose} style={styles.backButton}>
          <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={theme.colors.text} strokeWidth={2}>
            <Path d="M19 12H5M12 19l-7-7 7-7" />
          </Svg>
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: theme.colors.text }]} numberOfLines={1}>
            {item.name}
          </Text>
          {isFileItem(item) && (
            <Text style={[styles.headerSubtitle, { color: theme.colors.textSecondary }]}> 
              {item.owner === getCurrentUser() ? 'You' : item.owner.split('@')[0]} • {formatFileSize(item.size)}
            </Text>
          )}
        </View>
        {/* Header Actions */}
        <View style={styles.headerActions}>
          {/* Download Button */}
          {isFileItem(item) && (
            <Pressable
              onPress={handleDownload}
              style={[styles.headerActionButton, { backgroundColor: theme.colors.surfaceElevated }]}
            >
              <Ionicons name="download-outline" size={20} color={theme.colors.primary} />
            </Pressable>
          )}
          {/* Comments Toggle */}
          <Pressable
            onPress={() => setShowComments(!showComments)}
            style={[styles.commentToggle, showComments && { backgroundColor: theme.colors.primary + '20' }]}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={showComments ? theme.colors.primary : theme.colors.textSecondary} strokeWidth={2}>
              <Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </Svg>
            {comments.length > 0 && (
              <View style={[styles.commentBadge, { backgroundColor: theme.colors.primary }]}>
                <Text style={styles.commentBadgeText}>{comments.length}</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      <View style={styles.contentContainer}>
        {/* Preview Area */}
        <View style={[styles.previewArea, !showComments && styles.previewAreaFull]}>
          {getFilePreviewContent()}
        </View>

        {/* Comments Panel */}
        {showComments && (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={[styles.commentsPanel, { backgroundColor: theme.colors.surfaceElevated, borderLeftColor: theme.colors.divider }]}
          >
            <View style={[styles.commentsPanelHeader, { borderBottomColor: theme.colors.divider }]}>
              <Text style={[styles.commentsPanelTitle, { color: theme.colors.text }]}>
                Comments ({comments.length})
              </Text>
            </View>

            <FlatList
              data={comments}
              keyExtractor={(item) => item.id}
              renderItem={renderComment}
              contentContainerStyle={styles.commentsList}
              ListEmptyComponent={
                <View style={styles.noComments}>
                  <Svg width={48} height={48} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={1.5}>
                    <Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </Svg>
                  <Text style={[styles.noCommentsText, { color: theme.colors.textSecondary }]}>
                    No comments yet
                  </Text>
                  <Text style={[styles.noCommentsHint, { color: theme.colors.textTertiary }]}>
                    Be the first to comment
                  </Text>
                </View>
              }
            />

            {/* Comment Input */}
            <View style={[styles.commentInputContainer, { borderTopColor: theme.colors.divider }]}>
              {replyingTo && (
                <View style={[styles.replyingTo, { backgroundColor: theme.colors.primaryLight + '20' }]}>
                  <Text style={[styles.replyingToText, { color: theme.colors.primary }]}>
                    Replying to comment...
                  </Text>
                  <Pressable onPress={() => setReplyingTo(null)}>
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={theme.colors.primary} strokeWidth={2}>
                      <Path d="M18 6L6 18M6 6l12 12" />
                    </Svg>
                  </Pressable>
                </View>
              )}
              <View style={styles.commentInputRow}>
                <TextInput
                  style={[
                    styles.commentInput,
                    {
                      backgroundColor: theme.colors.inputBackground,
                      borderColor: theme.colors.inputBorder,
                      color: theme.colors.text,
                    },
                  ]}
                  placeholder="Add a comment..."
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  value={newComment}
                  onChangeText={setNewComment}
                  multiline
                />
                <Pressable
                  onPress={handleAddComment}
                  disabled={!newComment.trim()}
                  style={[
                    styles.sendButton,
                    {
                      backgroundColor: newComment.trim() ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                >
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2}>
                    <Path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                  </Svg>
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>

      <Modal
        visible={showImageZoom && Boolean(currentImageUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setShowImageZoom(false)}
      >
        <Pressable style={styles.imageZoomOverlay} onPress={() => setShowImageZoom(false)}>
          <Pressable
            style={[styles.imageZoomClose, { backgroundColor: 'rgba(0, 0, 0, 0.58)' }]}
            onPress={() => setShowImageZoom(false)}
          >
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>

          {currentImageUri && (
            <Image source={{ uri: currentImageUri }} style={styles.imageZoomImage} resizeMode="contain" />
          )}

          <Text style={styles.imageZoomHint}>Tap anywhere to close</Text>
        </Pressable>
      </Modal>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
  },
  backButton: {
    padding: spacing.sm,
  },
  headerCenter: {
    flex: 1,
    marginHorizontal: spacing.md,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerActionButton: {
    padding: spacing.sm,
    borderRadius: borderRadius.md,
  },
  commentToggle: {
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    position: 'relative',
  },
  commentBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  commentBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  contentContainer: {
    flex: 1,
    flexDirection: 'row',
  },
  previewArea: {
    flex: 1,
  },
  previewAreaFull: {
    flex: 1,
  },
  previewPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  previewText: {
    fontSize: 16,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  previewNote: {
    fontSize: 13,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  previewLabel: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: spacing.md,
  },
  imagePreview: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    borderRadius: borderRadius.lg,
    margin: spacing.lg,
  },
  imagePreviewTapTarget: {
    width: '100%',
    maxWidth: 680,
    aspectRatio: 16 / 10,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    backgroundColor: '#00000010',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imagePreviewActual: {
    width: '100%',
    height: '100%',
  },
  previewDownloadButton: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
  },
  previewDownloadButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  previewStatusWrap: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  previewStatusText: {
    fontSize: 13,
    textAlign: 'center',
  },
  imageZoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  imageZoomImage: {
    width: '100%',
    height: '82%',
  },
  imageZoomClose: {
    position: 'absolute',
    top: 52,
    right: 24,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  imageZoomHint: {
    color: '#fff',
    fontSize: 12,
    marginTop: spacing.md,
    opacity: 0.8,
  },
  // Document styles
  docPreviewContainer: {
    flex: 1,
    borderRadius: borderRadius.lg,
    margin: spacing.md,
    overflow: 'hidden',
    ...shadow.sm,
  },
  docToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderBottomWidth: 1,
  },
  docToolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.sm,
  },
  docTitleContainer: {
    flex: 1,
  },
  docFileName: {
    fontSize: 14,
    fontWeight: '600',
  },
  docMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  editToggleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: borderRadius.md,
  },
  editToggleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  docScrollView: {
    flex: 1,
  },
  docContentContainer: {
    padding: spacing.lg,
  },
  documentPaper: {
    padding: spacing.xl,
    borderRadius: borderRadius.md,
    minHeight: 400,
  },
  documentText: {
    fontSize: 14,
    lineHeight: 24,
  },
  documentEditInput: {
    fontSize: 14,
    lineHeight: 24,
    minHeight: 400,
    textAlignVertical: 'top',
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
  },
  actionButton: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
  },
  actionButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  // PDF styles
  pdfPreview: {
    flex: 1,
    margin: spacing.lg,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
  },
  pdfHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  pdfTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#E53935',
  },
  pdfContent: {
    padding: spacing.lg,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
  },
  pdfLine: {
    height: 10,
    borderRadius: 5,
    marginBottom: spacing.sm,
  },
  // PDF Viewer styles (for actual PDF viewing)
  pdfPreviewContainer: {
    flex: 1,
    margin: spacing.md,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    ...shadow.md,
  },
  pdfToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderBottomWidth: 1,
  },
  pdfToolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.sm,
  },
  pdfTitleContainer: {
    flex: 1,
  },
  pdfFileName: {
    fontSize: 14,
    fontWeight: '600',
  },
  pdfMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  pdfIframeContainer: {
    flex: 1,
    backgroundColor: '#525659',
  },
  previewWebView: {
    flex: 1,
    backgroundColor: '#525659',
  },
  // Spreadsheet styles
  spreadsheetPreview: {
    flex: 1,
    margin: spacing.lg,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
  },
  spreadsheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  spreadsheetTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  spreadsheetContent: {
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    overflow: 'hidden',
  },
  spreadsheetRow: {
    flexDirection: 'row',
  },
  spreadsheetCell: {
    flex: 1,
    padding: spacing.sm,
    borderWidth: 0.5,
    borderColor: '#E0E0E0',
  },
  spreadsheetHeaderCell: {},
  cellText: {
    fontSize: 12,
    textAlign: 'center',
  },
  headerCellText: {
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  // Comments styles
  commentsPanel: {
    width: 320,
    borderLeftWidth: 1,
  },
  commentsPanelHeader: {
    padding: spacing.md,
    borderBottomWidth: 1,
  },
  commentsPanelTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  commentsList: {
    padding: spacing.md,
  },
  commentCard: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    ...shadow.sm,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  commentAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  commentAvatarText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  commentMeta: {
    marginLeft: spacing.sm,
  },
  commentAuthor: {
    fontSize: 14,
    fontWeight: '600',
  },
  commentTime: {
    fontSize: 11,
  },
  commentText: {
    fontSize: 14,
    lineHeight: 20,
  },
  repliesContainer: {
    marginTop: spacing.md,
    marginLeft: spacing.lg,
  },
  replyCard: {
    paddingLeft: spacing.md,
    borderLeftWidth: 2,
    marginBottom: spacing.sm,
  },
  replyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  replyAuthor: {
    fontSize: 13,
    fontWeight: '600',
  },
  replyTime: {
    fontSize: 11,
  },
  replyText: {
    fontSize: 13,
    marginTop: 2,
  },
  replyButton: {
    marginTop: spacing.sm,
  },
  replyButtonText: {
    fontSize: 13,
    fontWeight: '500',
  },
  noComments: {
    alignItems: 'center',
    padding: spacing.xxl,
  },
  noCommentsText: {
    fontSize: 15,
    fontWeight: '500',
    marginTop: spacing.md,
  },
  noCommentsHint: {
    fontSize: 13,
    marginTop: spacing.xs,
  },
  commentInputContainer: {
    padding: spacing.md,
    borderTopWidth: 1,
  },
  replyingTo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: borderRadius.sm,
    marginBottom: spacing.sm,
  },
  replyingToText: {
    fontSize: 12,
    fontWeight: '500',
  },
  commentInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  commentInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    fontSize: 14,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default FilePreviewScreen;
