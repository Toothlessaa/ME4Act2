import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { useTheme, borderRadius, spacing } from '../../theme';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import { useToast } from '../../components/Toast';
import WebWorkspaceShell from '../../components/web/WebWorkspaceShell';
import {
  formatFileSize,
  getCurrentUserStorageUsage,
  type UserStorageUsage,
} from '../../api/filesApi';

export const WebStorageScreen: React.FC = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [usage, setUsage] = useState<UserStorageUsage | null>(null);

  const loadUsage = useCallback(async () => {
    try {
      const payload = await getCurrentUserStorageUsage();
      setUsage(payload);
    } catch {
      showToast('Failed to load storage usage', 'error');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      loadUsage();
    }, [loadUsage])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadUsage();
  };

  const filteredBreakdown = useMemo(() => {
    if (!usage) {
      return [];
    }

    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return usage.typeBreakdown;
    }

    return usage.typeBreakdown.filter((entry) => entry.label.toLowerCase().includes(query));
  }, [searchQuery, usage]);

  const progress = usage?.usagePercentage || 0;

  return (
    <WebWorkspaceShell
      title="Storage"
      subtitle="See usage, limits, and category breakdown"
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Filter storage categories"
    >
      {isLoading ? (
        <LoadingSkeleton variant="cards" count={4} />
      ) : usage ? (
        <FlatList
          data={filteredBreakdown}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
            />
          }
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={[styles.summaryCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}> 
              <Text style={[styles.summaryTitle, { color: theme.colors.text }]}>Storage used</Text>
              <Text style={[styles.summaryValue, { color: theme.colors.text }]}> 
                {formatFileSize(usage.usedBytes)} of {formatFileSize(usage.limitBytes)}
              </Text>
              <View style={[styles.progressTrack, { backgroundColor: theme.colors.surfaceElevated }]}> 
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(Math.max(progress, 0), 100)}%`,
                      backgroundColor: theme.colors.primary,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.summaryMeta, { color: theme.colors.textSecondary }]}> 
                {usage.fileCount} files | {Math.round(progress)}% used | {formatFileSize(usage.remainingBytes)} free
              </Text>

              <View style={styles.splitWrap}> 
                <View style={styles.splitItem}> 
                  <Text style={[styles.splitLabel, { color: theme.colors.textSecondary }]}>Personal</Text>
                  <Text style={[styles.splitValue, { color: theme.colors.text }]}>{formatFileSize(usage.personalBytes)}</Text>
                </View>
                <View style={styles.splitItem}> 
                  <Text style={[styles.splitLabel, { color: theme.colors.textSecondary }]}>Archive total</Text>
                  <Text style={[styles.splitValue, { color: theme.colors.text }]}>{formatFileSize(usage.usedBytes)}</Text>
                </View>
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}> 
              <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>No storage categories</Text>
              <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Try another filter term</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={[styles.row, { borderBottomColor: theme.colors.divider }]}> 
              <Text style={[styles.typeLabel, { color: theme.colors.text }]}>{item.label}</Text>
              <Text style={[styles.typeFiles, { color: theme.colors.textSecondary }]}>{item.fileCount} files</Text>
              <Text style={[styles.typeSize, { color: theme.colors.textSecondary }]}>{formatFileSize(item.bytes)}</Text>
              <Text style={[styles.typePercent, { color: theme.colors.primary }]}>{Math.round(item.percentage)}%</Text>
            </View>
          )}
        />
      ) : (
        <View style={styles.emptyWrap}> 
          <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>Storage unavailable</Text>
          <Text style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}>Try refreshing this page</Text>
        </View>
      )}
    </WebWorkspaceShell>
  );
};

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: spacing.sm,
    fontSize: 13,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  summaryCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  summaryTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  summaryValue: {
    marginTop: spacing.xs,
    fontSize: 24,
    fontWeight: '700',
  },
  progressTrack: {
    marginTop: spacing.md,
    height: 8,
    borderRadius: borderRadius.round,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: borderRadius.round,
  },
  summaryMeta: {
    marginTop: spacing.sm,
    fontSize: 12,
  },
  splitWrap: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.xl,
  },
  splitItem: {
    flex: 1,
  },
  splitLabel: {
    fontSize: 12,
  },
  splitValue: {
    marginTop: 2,
    fontSize: 15,
    fontWeight: '600',
  },
  row: {
    minHeight: 52,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  typeLabel: {
    flex: 2,
    fontSize: 15,
    fontWeight: '500',
  },
  typeFiles: {
    width: 140,
    fontSize: 13,
  },
  typeSize: {
    width: 160,
    fontSize: 13,
  },
  typePercent: {
    width: 72,
    fontSize: 13,
    fontWeight: '600',
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  emptySubtitle: {
    marginTop: spacing.xs,
    fontSize: 13,
  },
});

export default WebStorageScreen;
