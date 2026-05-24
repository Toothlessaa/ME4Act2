/**
 * Breadcrumb navigation component for FileFlow
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, spacing, borderRadius } from '../theme';
import type { FolderItem } from '@/types/file';
import type { BreadcrumbProps } from '@/types/ui/BreadcrumbProps';

export const Breadcrumb: React.FC<BreadcrumbProps> = ({ path, onNavigate }) => {
  const { theme } = useTheme();

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <Pressable
          onPress={() => onNavigate(null)}
          style={({ pressed, hovered }: any) => [
            styles.item,
            hovered && { backgroundColor: theme.colors.cardHover },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons
            name="home"
            size={18}
            color={theme.colors.primary}
          />
          <Text style={[styles.text, { color: theme.colors.primary }]}>
            My Drive
          </Text>
        </Pressable>

        {path.map((folder, index) => (
          <React.Fragment key={folder.id}>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.colors.textTertiary}
              style={styles.separator}
            />
            <Pressable
              onPress={() => onNavigate(folder.id)}
              style={({ pressed, hovered }: any) => [
                styles.item,
                hovered && { backgroundColor: theme.colors.cardHover },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text
                style={[
                  styles.text,
                  {
                    color: index === path.length - 1
                      ? theme.colors.text
                      : theme.colors.primary,
                  },
                ]}
                numberOfLines={1}
              >
                {folder.name}
              </Text>
            </Pressable>
          </React.Fragment>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  scrollContent: {
    alignItems: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  text: {
    fontSize: 16,
    fontWeight: '600',
    marginLeft: spacing.sm,
    maxWidth: 150,
  },
  separator: {
    marginHorizontal: spacing.xs,
  },
});

export default Breadcrumb;
