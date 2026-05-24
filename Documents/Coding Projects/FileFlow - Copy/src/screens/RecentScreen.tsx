/**
 * Recent Activity Screen for FileFlow
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';

import { useTheme, spacing, borderRadius } from '../theme';
import type { ActivityLog } from '@/types/activity';
import { getRecentActivity } from '../api/filesApi';
import LoadingSkeleton from '../components/LoadingSkeleton';
import EmptyState from '../components/EmptyState';

export const RecentScreen: React.FC = () => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadActivity = useCallback(async () => {
    try {
      const data = await getRecentActivity();
      setActivities(data);
    } catch (error) {
      console.error('Failed to load activity:', error);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadActivity();
    }, [loadActivity])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadActivity();
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      if (hours === 0) {
        const minutes = Math.floor(diffMs / (1000 * 60));
        return `${minutes} min ago`;
      }
      return `${hours}h ago`;
    } else if (diffDays === 1) {
      return 'Yesterday';
    } else if (diffDays < 7) {
      return `${diffDays} days ago`;
    } else {
      return date.toLocaleDateString();
    }
  };

  const getActivityIcon = (action: string): keyof typeof Ionicons.glyphMap => {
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
        return 'star';
      case 'unstarred':
        return 'star-outline';
      case 'downloaded':
        return 'download-outline';
      default:
        return 'ellipse-outline';
    }
  };

  const getActionText = (action: string) => {
    switch (action) {
      case 'created':
        return 'created';
      case 'uploaded':
        return 'uploaded';
      case 'modified':
        return 'modified';
      case 'renamed':
        return 'renamed';
      case 'moved':
        return 'moved';
      case 'shared':
        return 'shared';
      case 'deleted':
        return 'moved to bin';
      case 'restored':
        return 'restored';
      case 'starred':
        return 'starred';
      case 'unstarred':
        return 'unstarred';
      case 'downloaded':
        return 'downloaded';
      default:
        return action;
    }
  };

  const renderActivity = ({ item }: { item: ActivityLog }) => (
    <View style={[styles.activityCard, { backgroundColor: theme.colors.surface }]}>
      <View style={[styles.activityIcon, { backgroundColor: theme.colors.surfaceElevated }]}>
        <Ionicons
          name={getActivityIcon(item.action)}
          size={20}
          color={theme.colors.primary}
        />
      </View>
      <View style={styles.activityContent}>
        <Text style={[styles.activityTitle, { color: theme.colors.text }]}>
          {item.itemName}
        </Text>
        <Text style={[styles.activityText, { color: theme.colors.textSecondary }]}>
          {item.actor} {getActionText(item.action)}
        </Text>
        {item.details && (
          <Text style={[styles.activityDetails, { color: theme.colors.textTertiary }]}>
            {item.details}
          </Text>
        )}
      </View>
      <Text style={[styles.activityTime, { color: theme.colors.textTertiary }]}>
        {formatDate(item.timestamp)}
      </Text>
    </View>
  );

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
        <Text style={[styles.title, { color: theme.colors.primary }]}>
          Recent Activity
        </Text>
      </View>

      {/* Content */}
      {isLoading ? (
        <LoadingSkeleton count={8} />
      ) : activities.length === 0 ? (
        <EmptyState
          icon="time-outline"
          title="No recent activity"
          description="Your recent file activities will appear here"
        />
      ) : (
        <FlatList
          data={activities}
          keyExtractor={(item) => item.id}
          renderItem={renderActivity}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: 100 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  listContent: {
    padding: spacing.lg,
  },
  activityCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.sm,
  },
  activityIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activityContent: {
    flex: 1,
    marginLeft: spacing.md,
  },
  activityTitle: {
    fontSize: 15,
    fontWeight: '500',
  },
  activityText: {
    fontSize: 13,
    marginTop: 2,
  },
  activityDetails: {
    fontSize: 12,
    marginTop: 2,
  },
  activityTime: {
    fontSize: 12,
    marginLeft: spacing.sm,
  },
});

export default RecentScreen;
