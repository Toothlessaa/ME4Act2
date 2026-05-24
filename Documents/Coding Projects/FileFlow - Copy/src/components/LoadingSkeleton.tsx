import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { borderRadius, spacing, useTheme } from '../theme';
import type { LoadingSkeletonProps } from '@/types/ui/LoadingSkeletonProps';

type SkeletonBlock = {
  width?: DimensionValue;
  height: number;
  radius?: number;
  flex?: number;
};

const ROW_ICON_SIZE = 40;

function clampAlpha(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function withAlpha(color: string, alpha: number): string {
  const normalized = clampAlpha(alpha);
  const trimmed = color.trim();

  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((entry) => `${entry}${entry}`)
        .join('');
    }

    if (hex.length === 6) {
      const red = Number.parseInt(hex.slice(0, 2), 16);
      const green = Number.parseInt(hex.slice(2, 4), 16);
      const blue = Number.parseInt(hex.slice(4, 6), 16);
      return `rgba(${red}, ${green}, ${blue}, ${normalized})`;
    }
  }

  const rgbMatch = trimmed.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${normalized})`;
  }

  return trimmed;
}

function SkeletonBar({
  opacity,
  backgroundColor,
  width = '100%',
  height,
  radius = borderRadius.round,
  flex,
}: SkeletonBlock & { opacity: Animated.AnimatedInterpolation<number>; backgroundColor: string }) {
  return (
    <Animated.View
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor,
        opacity,
        flex,
      }}
    />
  );
}

function renderRowSkeleton(
  count: number,
  opacity: Animated.AnimatedInterpolation<number>,
  surfaceColor: string,
  lineColor: string,
  accentColor: string,
  rowStyle?: StyleProp<ViewStyle>
) {
  return Array.from({ length: count }).map((_, index) => (
    <Animated.View
      key={`row-${index}`}
      style={[
        styles.rowCard,
        rowStyle,
        {
          backgroundColor: surfaceColor,
          borderColor: withAlpha(accentColor, 0.14),
          opacity,
        },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: withAlpha(accentColor, 0.12) }]} />
      <View style={styles.rowTextColumn}>
        <SkeletonBar opacity={opacity} backgroundColor={lineColor} width="66%" height={14} />
        <SkeletonBar opacity={opacity} backgroundColor={lineColor} width="42%" height={10} />
      </View>
    </Animated.View>
  ));
}

export const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({
  count = 5,
  variant = 'list',
  style,
}) => {
  const { theme } = useTheme();
  const animatedValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValue, {
          toValue: 0,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();
    return () => animation.stop();
  }, [animatedValue]);

  const opacity = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0.42, 0.9],
  });

  const lineColor = useMemo(() => withAlpha(theme.colors.text, theme.dark ? 0.12 : 0.08), [theme.colors.text, theme.dark]);
  const surfaceColor = useMemo(() => theme.colors.card, [theme.colors.card]);
  const accentColor = useMemo(() => theme.colors.primary, [theme.colors.primary]);

  if (variant === 'drive-grid') {
    return (
      <View style={[styles.gridContainer, style]}>
        {Array.from({ length: count }).map((_, index) => (
          <Animated.View
            key={`grid-${index}`}
            style={[
              styles.gridCard,
              {
                backgroundColor: surfaceColor,
                borderColor: withAlpha(accentColor, 0.14),
                opacity,
              },
            ]}
          >
            <View style={[styles.gridIcon, { backgroundColor: withAlpha(accentColor, 0.12) }]} />
            <SkeletonBar opacity={opacity} backgroundColor={lineColor} width="70%" height={14} />
            <SkeletonBar opacity={opacity} backgroundColor={lineColor} width="46%" height={10} />
          </Animated.View>
        ))}
      </View>
    );
  }

  if (variant === 'drive-list') {
    return (
      <View style={[styles.container, style]}>
        <View style={styles.driveHeaderRow}>
          <SkeletonBar opacity={opacity} backgroundColor={withAlpha(accentColor, 0.16)} flex={1.8} height={14} />
          <SkeletonBar opacity={opacity} backgroundColor={lineColor} flex={1} height={12} />
          <SkeletonBar opacity={opacity} backgroundColor={lineColor} flex={1} height={12} />
          <SkeletonBar opacity={opacity} backgroundColor={lineColor} flex={1} height={12} />
        </View>
        <View style={styles.stack}>{renderRowSkeleton(count, opacity, surfaceColor, lineColor, accentColor, styles.driveRow)}</View>
      </View>
    );
  }

  if (variant === 'cards') {
    return (
      <View style={[styles.container, style]}>
        <View style={styles.cardsRow}>
          {Array.from({ length: Math.min(count, 4) }).map((_, index) => (
            <Animated.View
              key={`card-${index}`}
              style={[
                styles.metricCard,
                {
                  backgroundColor: surfaceColor,
                  borderColor: withAlpha(accentColor, 0.14),
                  opacity,
                },
              ]}
            >
              <SkeletonBar opacity={opacity} backgroundColor={lineColor} width="54%" height={11} />
              <SkeletonBar opacity={opacity} backgroundColor={withAlpha(accentColor, 0.18)} width="34%" height={26} />
              <SkeletonBar opacity={opacity} backgroundColor={lineColor} width="78%" height={10} />
            </Animated.View>
          ))}
        </View>
        <View style={styles.stack}>{renderRowSkeleton(4, opacity, surfaceColor, lineColor, accentColor)}</View>
      </View>
    );
  }

  if (variant === 'panel') {
    return (
      <View style={[styles.container, style]}>
        <Animated.View
          style={[
            styles.panelCard,
            {
              backgroundColor: surfaceColor,
              borderColor: withAlpha(accentColor, 0.14),
              opacity,
            },
          ]}
        >
          <SkeletonBar opacity={opacity} backgroundColor={withAlpha(accentColor, 0.16)} width="30%" height={14} />
          <SkeletonBar opacity={opacity} backgroundColor={lineColor} width="58%" height={10} />
          <View style={styles.stack}>{renderRowSkeleton(count, opacity, 'transparent', lineColor, accentColor, styles.panelRow)}</View>
        </Animated.View>
      </View>
    );
  }

  if (variant === 'compact-list') {
    return <View style={[styles.container, style]}>{renderRowSkeleton(count, opacity, surfaceColor, lineColor, accentColor, styles.compactRow)}</View>;
  }

  return <View style={[styles.container, style]}>{renderRowSkeleton(count, opacity, surfaceColor, lineColor, accentColor)}</View>;
};

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
  },
  stack: {
    gap: spacing.sm,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    gap: spacing.md,
  },
  driveRow: {
    paddingVertical: spacing.md,
  },
  compactRow: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  panelRow: {
    paddingHorizontal: 0,
    paddingVertical: spacing.sm,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  rowIcon: {
    width: ROW_ICON_SIZE,
    height: ROW_ICON_SIZE,
    borderRadius: borderRadius.md,
  },
  rowTextColumn: {
    flex: 1,
    gap: spacing.xs,
  },
  driveHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    padding: spacing.lg,
  },
  gridCard: {
    width: 220,
    minHeight: 144,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.md,
  },
  gridIcon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.lg,
  },
  cardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  metricCard: {
    minWidth: 180,
    flexGrow: 1,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  panelCard: {
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
});

export default LoadingSkeleton;
