/**
 * Item Details Screen for FileFlow
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, spacing, borderRadius, shadow } from '../theme';
import type { ActivityLog } from '@/types/activity';
import type { Item } from '@/types/file';
import { isFileItem } from '@/types/file';
import { formatFileSize, getRecentActivity } from '../api/filesApi';
import { formatPhpBidPrice, parseFolderBiddingMetadata } from '../services/folderBidding';
import FileIcon from '../components/FileIcon';
import type { ItemDetailsScreenProps } from '@/types/navigation';

export const ItemDetailsScreen: React.FC<ItemDetailsScreenProps> = ({
  route,
  navigation,
}) => {
  const { item } = route.params;
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [activities, setActivities] = useState<ActivityLog[]>([]);

  const isWideScreen = width >= 768;
  const biddingMeta = parseFolderBiddingMetadata(item.description);

  useEffect(() => {
    // Load activity for this item
    const loadActivity = async () => {
      try {
        const allActivity = await getRecentActivity();
        const itemActivity = allActivity.filter((a) => a.itemId === item.id);
        setActivities(itemActivity);
      } catch (error) {
        console.error('Failed to load activity:', error);
      }
    };
    loadActivity();
  }, [item.id]);

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatDocumentDate = (dateStr?: string) => {
    if (!dateStr) {
      return '-';
    }

    const date = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
      return dateStr;
    }

    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const isBacItem = item.uploadCategory === 'bac';

  const getActivityIcon = (action: string) => {
    switch (action) {
      case 'created':
      case 'uploaded':
        return 'add-circle-outline';
      case 'modified':
        return 'pencil-outline';
      case 'renamed':
        return 'text-outline';
      case 'moved':
        return 'arrow-forward-outline';
      case 'shared':
        return 'share-social-outline';
      case 'deleted':
        return 'trash-outline';
      case 'restored':
        return 'refresh-outline';
      case 'starred':
        return 'star-outline';
      case 'unstarred':
        return 'star-outline';
      case 'downloaded':
        return 'download-outline';
      default:
        return 'ellipse-outline';
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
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
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.colors.text }]} numberOfLines={1}>
          Details
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + spacing.xxl },
        ]}
      >
        {/* File Preview */}
        <View style={[styles.previewCard, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.previewIcon}>
            <FileIcon
              extension={isFileItem(item) ? item.extension : ''}
              isFolder={item.type === 'folder'}
              size={80}
            />
          </View>
          <Text style={[styles.fileName, { color: theme.colors.text }]}>
            {item.name}
          </Text>
          {item.starred && (
            <View style={styles.starBadge}>
              <Ionicons name="star" size={16} color={theme.colors.primary} />
              <Text style={[styles.starText, { color: theme.colors.primary }]}>
                Starred
              </Text>
            </View>
          )}
        </View>

        {/* Metadata */}
        <View style={[styles.section, { backgroundColor: theme.colors.surface }]}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Information
          </Text>

          <View style={styles.metaRow}>
            <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}> 
              Type
            </Text>
            <Text style={[styles.metaValue, { color: theme.colors.text }]}> 
              {item.type === 'folder' ? 'Folder' : isFileItem(item) ? item.extension.toUpperCase() : 'File'}
            </Text>
          </View>

          {biddingMeta ? (
            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Bidding price</Text>
              <Text style={[styles.metaValue, { color: theme.colors.primary }]}> 
                {formatPhpBidPrice(biddingMeta.amount)}
              </Text>
            </View>
          ) : null}

          {isFileItem(item) && (
            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>
                Size
              </Text>
              <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                {formatFileSize(item.size)}
              </Text>
            </View>
          )}

          <View style={styles.metaRow}>
            <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>
              Owner
            </Text>
            <Text style={[styles.metaValue, { color: theme.colors.text }]}>
              {item.owner}
            </Text>
          </View>

          <View style={styles.metaRow}>
            <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}> 
              Created
            </Text>
            <Text style={[styles.metaValue, { color: theme.colors.text }]}> 
              {formatDate(item.createdAt)}
            </Text>
          </View>

          {isBacItem ? (
            <>
              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Document date</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {formatDocumentDate(item.documentDate)}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Uploaded</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {formatDate(item.uploadedAt || item.createdAt)}
                </Text>
              </View>
            </>
          ) : null}

          <View style={styles.metaRow}>
            <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}> 
              Modified
            </Text>
            <Text style={[styles.metaValue, { color: theme.colors.text }]}>
              {formatDate(item.modifiedAt)}
            </Text>
          </View>

          {isBacItem ? (
            <>
              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Procurement type</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {item.procurementType || '-'}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Project name</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {item.projectName || '-'}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Document type</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {item.documentType || '-'}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>BAC resolution</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {item.bacResolutionNumber || '-'}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Supplier / contractor</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {item.supplierContractor || '-'}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text style={[styles.metaLabel, { color: theme.colors.textSecondary }]}>Archive path</Text>
                <Text style={[styles.metaValue, { color: theme.colors.text }]}>
                  {item.storagePath || '-'}
                </Text>
              </View>
            </>
          ) : null}
        </View>

        {/* Sharing */}
        <View style={[styles.section, { backgroundColor: theme.colors.surface }]}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Sharing
          </Text>

          {item.sharedWith.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>
              Not shared with anyone
            </Text>
          ) : (
            item.sharedWith.map((share, index) => (
              <View key={index} style={styles.shareRow}>
                <View style={[styles.shareAvatar, { backgroundColor: theme.colors.primary }]}>
                  <Text style={{ color: theme.colors.textInverse, fontWeight: '600', fontSize: 12 }}>
                    {share.email[0].toUpperCase()}
                  </Text>
                </View>
                <View style={styles.shareInfo}>
                  <Text style={[styles.shareEmail, { color: theme.colors.text }]}>
                    {share.email}
                  </Text>
                  <Text style={[styles.sharePermission, { color: theme.colors.textSecondary }]}>
                    {share.permission.charAt(0).toUpperCase() + share.permission.slice(1)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Activity */}
        <View style={[styles.section, { backgroundColor: theme.colors.surface }]}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Activity
          </Text>

          {activities.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>
              No activity recorded
            </Text>
          ) : (
            activities.map((activity) => (
              <View key={activity.id} style={styles.activityRow}>
                <View style={[styles.activityIcon, { backgroundColor: theme.colors.surfaceElevated }]}>
                  <Ionicons
                    name={getActivityIcon(activity.action) as any}
                    size={18}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={styles.activityInfo}>
                  <Text style={[styles.activityText, { color: theme.colors.text }]}>
                    <Text style={{ fontWeight: '600' }}>{activity.actor}</Text>
                    {' '}
                    {activity.action} this {item.type}
                  </Text>
                  {activity.details && (
                    <Text style={[styles.activityDetails, { color: theme.colors.textSecondary }]}>
                      {activity.details}
                    </Text>
                  )}
                  <Text style={[styles.activityTime, { color: theme.colors.textTertiary }]}>
                    {formatDate(activity.timestamp)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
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
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
  },
  previewCard: {
    padding: spacing.xl,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    marginBottom: spacing.lg,
    ...shadow.sm,
  },
  previewIcon: {
    marginBottom: spacing.lg,
  },
  fileName: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  starBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  starText: {
    fontSize: 13,
    fontWeight: '500',
  },
  section: {
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.lg,
    ...shadow.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  metaLabel: {
    fontSize: 14,
  },
  metaValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  emptyText: {
    fontSize: 14,
    fontStyle: 'italic',
  },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  shareAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  shareInfo: {
    marginLeft: spacing.md,
  },
  shareEmail: {
    fontSize: 14,
    fontWeight: '500',
  },
  sharePermission: {
    fontSize: 12,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.sm,
  },
  activityIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activityInfo: {
    flex: 1,
    marginLeft: spacing.md,
  },
  activityText: {
    fontSize: 14,
  },
  activityDetails: {
    fontSize: 12,
    marginTop: 2,
  },
  activityTime: {
    fontSize: 11,
    marginTop: 4,
  },
});

export default ItemDetailsScreen;
