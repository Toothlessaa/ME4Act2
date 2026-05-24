/**
 * File type icons for FileFlow
 */

import React from 'react';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import type { FileIconProps } from '@/types/ui/FileIconProps';

export const FileIcon: React.FC<FileIconProps> = ({
  extension,
  size = 40,
  isFolder = false,
}) => {
  const { theme } = useTheme();

  if (isFolder) {
    return (
      <Ionicons
        name="folder"
        size={size}
        color={theme.colors.folderIcon}
      />
    );
  }

  const iconSize = size * 0.8;
  const ext = extension.toLowerCase();

  // Get icon based on extension
  const getIconConfig = () => {
    switch (ext) {
      // Documents
      case 'pdf':
        return { icon: 'file-pdf-box', color: '#E53935' };
      case 'doc':
      case 'docx':
        return { icon: 'file-word-box', color: '#2196F3' };
      case 'xls':
      case 'xlsx':
        return { icon: 'file-excel-box', color: '#4CAF50' };
      case 'ppt':
      case 'pptx':
        return { icon: 'file-powerpoint-box', color: '#FF5722' };
      case 'txt':
        return { icon: 'file-document-outline', color: theme.colors.fileIcon };
      
      // Images
      case 'png':
      case 'jpg':
      case 'jpeg':
      case 'gif':
      case 'svg':
      case 'webp':
        return { icon: 'file-image', color: '#9C27B0' };
      
      // Media
      case 'mp4':
      case 'mov':
      case 'avi':
        return { icon: 'file-video', color: '#FF9800' };
      case 'mp3':
      case 'wav':
        return { icon: 'file-music', color: '#E91E63' };
      
      // Archives
      case 'zip':
      case 'rar':
      case '7z':
        return { icon: 'folder-zip', color: '#795548' };
      
      // Code
      case 'js':
      case 'ts':
      case 'jsx':
      case 'tsx':
        return { icon: 'file-code-outline', color: '#FFEB3B' };
      case 'html':
        return { icon: 'file-code-outline', color: '#FF5722' };
      case 'css':
        return { icon: 'file-code-outline', color: '#2196F3' };
      case 'json':
        return { icon: 'code-json', color: '#4CAF50' };
      
      default:
        return { icon: 'file-outline', color: theme.colors.fileIcon };
    }
  };

  const { icon, color } = getIconConfig();

  return (
    <MaterialCommunityIcons
      name={icon as any}
      size={iconSize}
      color={color}
    />
  );
};

export default FileIcon;
