/**
 * Custom Animated Tab Bar for FileFlow
 * Features:
 * - Floating rounded pill container
 * - Circular bubble that rises for active tab
 * - Curved notch/indent behind the bubble
 * - Smooth animated transitions
 * - Works on mobile AND web
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, spacing, borderRadius, shadow } from '../theme';
import Svg, { Circle, Path } from 'react-native-svg';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Tab bar dimensions
const TAB_BAR_HEIGHT = 70;
const TAB_BAR_MARGIN = 20;
const BUBBLE_SIZE = 58;
const BUBBLE_RISE = 28;

// Simple icon components that work reliably on all platforms
const TabIcons = {
  Drive: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
      </Svg>
    ),
  },
  Recent: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z" />
        <Path d="M12 6v6l4 2" />
      </Svg>
    ),
  },
  Checklists: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 13H7v-2h3v2zm7-4H7v-2h10v2zm0-4H7V6h10v2z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M9 6h11" />
        <Path d="M9 12h11" />
        <Path d="M9 18h11" />
        <Path d="M5 6h.01" />
        <Path d="M5 12h.01" />
        <Path d="M5 18h.01" />
      </Svg>
    ),
  },
  BacChecklists: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M12 2 4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3zm-1 15-4-4 1.41-1.41L11 14.17l4.59-4.58L17 11l-6 6z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="m12 3 7 3v5c0 5-3.5 9.74-7 11-3.5-1.26-7-6-7-11V6l7-3z" />
        <Path d="m9 12 2 2 4-4" />
      </Svg>
    ),
  },
  Shared: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <Path d="M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" />
        <Path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </Svg>
    ),
  },
  Trash: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M3 6h18" />
        <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      </Svg>
    ),
  },
  Notifications: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm6-6V11a6 6 0 1 0-12 0v5l-2 2v1h16v-1l-2-2z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <Path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </Svg>
    ),
  },
  QrAccess: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm13 0h2v2h-2v-2zm3 0h2v2h-2v-2zm-3 3h5v4h-2v-2h-3v-2z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M3 3h7v7H3z" />
        <Path d="M14 3h7v7h-7z" />
        <Path d="M3 14h7v7H3z" />
        <Path d="M14 14h2" />
        <Path d="M19 14h2" />
        <Path d="M14 19h7" />
      </Svg>
    ),
  },
  DeptOverview: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M3 3h8v8H3V3zm10 0h8v5h-8V3zM3 13h5v8H3v-8zm7 4h11v4H10v-4z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M3 3h8v8H3z" />
        <Path d="M13 3h8v5h-8z" />
        <Path d="M3 13h5v8H3z" />
        <Path d="M10 17h11v4H10z" />
      </Svg>
    ),
  },
  DeptChecklists: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-9 13H7v-2h3v2zm7-4H7v-2h10v2zm0-4H7V6h10v2z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M9 6h11" />
        <Path d="M9 12h11" />
        <Path d="M9 18h11" />
        <Path d="M5 6h.01" />
        <Path d="M5 12h.01" />
        <Path d="M5 18h.01" />
      </Svg>
    ),
  },
  DeptUsers: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <Circle cx="9" cy="7" r="4" />
        <Path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <Path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </Svg>
    ),
  },
  DeptQrInvites: {
    active: () => (
      <Svg width={26} height={26} viewBox="0 0 24 24" fill="white">
        <Path d="M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm13 0h2v2h-2v-2zm3 0h2v2h-2v-2zm-3 3h5v4h-2v-2h-3v-2z" />
      </Svg>
    ),
    inactive: (color: string) => (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        <Path d="M3 3h7v7H3z" />
        <Path d="M14 3h7v7h-7z" />
        <Path d="M3 14h7v7H3z" />
        <Path d="M14 14h2" />
        <Path d="M19 14h2" />
        <Path d="M14 19h7" />
      </Svg>
    ),
  },
};

export const CustomTabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
}) => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const tabCount = state.routes.length;
  
  // Calculate tab width dynamically
  const containerWidth = Math.min(SCREEN_WIDTH - TAB_BAR_MARGIN * 2, 420);
  const tabWidth = containerWidth / tabCount;
  
  // Animated values
  const bubblePosition = useRef(new Animated.Value(state.index * tabWidth)).current;
  const bubbleScale = useRef(new Animated.Value(1)).current;

  // Animate bubble position when tab changes
  useEffect(() => {
    Animated.parallel([
      Animated.spring(bubblePosition, {
        toValue: state.index * tabWidth,
        useNativeDriver: true,
        tension: 80,
        friction: 12,
      }),
      Animated.sequence([
        Animated.timing(bubbleScale, {
          toValue: 0.85,
          duration: 80,
          useNativeDriver: true,
        }),
        Animated.spring(bubbleScale, {
          toValue: 1,
          useNativeDriver: true,
          tension: 150,
          friction: 8,
        }),
      ]),
    ]).start();
  }, [state.index, tabWidth]);

  const handleTabPress = (route: typeof state.routes[0], index: number) => {
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });

    if (!event.defaultPrevented) {
      navigation.navigate(route.name);
    }
  };

  const getIcon = (routeName: string, isFocused: boolean) => {
    const iconSet = TabIcons[routeName as keyof typeof TabIcons];
    if (!iconSet) return null;
    
    if (isFocused) {
      return iconSet.active();
    }
    return iconSet.inactive(theme.colors.tabBarIcon);
  };

  const getTabLabel = (routeName: string): string => {
    if (routeName === 'DeptOverview') {
      return 'Overview';
    }

    if (routeName === 'DeptUsers') {
      return 'Users';
    }

    if (routeName === 'DeptChecklists') {
      return 'Checklists';
    }

    if (routeName === 'DeptQrInvites') {
      return 'QR Invites';
    }

    if (routeName === 'QrAccess') {
      return 'QR';
    }

    if (routeName === 'Trash') {
      return 'Bin';
    }

    if (routeName === 'Checklists') {
      return 'Checklists';
    }

    if (routeName === 'BacChecklists') {
      return 'BAC Review';
    }

    if (routeName === 'Notifications') {
      return 'Inbox';
    }

    return routeName;
  };

  return (
    <View
      style={[
        styles.container,
        {
          paddingBottom: Math.max(insets.bottom, spacing.md),
        },
      ]}
    >
      <View
        style={[
          styles.tabBarContainer,
          {
            width: containerWidth,
            backgroundColor: theme.colors.tabBar,
          },
        ]}
      >
        {/* Active tab bubble */}
        <Animated.View
          style={[
            styles.bubble,
            {
              backgroundColor: theme.colors.primary,
              transform: [
                { translateX: Animated.add(bubblePosition, new Animated.Value(tabWidth / 2 - BUBBLE_SIZE / 2)) },
                { translateY: -BUBBLE_RISE },
                { scale: bubbleScale },
              ],
            },
          ]}
        >
          {getIcon(state.routes[state.index]?.name, true)}
        </Animated.View>

        {/* Tab buttons */}
        <View style={styles.tabsRow}>
          {state.routes.map((route, index) => {
            const isFocused = state.index === index;

            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                onPress={() => handleTabPress(route, index)}
                style={[
                  styles.tabButton,
                  { width: tabWidth },
                ]}
              >
                {/* Icon and label for non-active tabs */}
                {!isFocused && (
                  <View style={styles.tabContent}>
                    {getIcon(route.name, false)}
                    <Text
                      style={[
                        styles.tabLabel,
                        { color: theme.colors.tabBarIcon },
                      ]}
                    >
                      {getTabLabel(route.name)}
                    </Text>
                  </View>
                )}
                
                {/* Label only for active tab (icon is in bubble) */}
                {isFocused && (
                  <View style={[styles.tabContent, styles.activeTabContent]}>
                    <Text
                      style={[
                        styles.activeTabLabel,
                        { color: theme.colors.primary },
                      ]}
                    >
                      {getTabLabel(route.name)}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: TAB_BAR_MARGIN,
  },
  tabBarContainer: {
    height: TAB_BAR_HEIGHT,
    borderRadius: 35,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadow.lg,
    overflow: 'visible',
  },
  bubble: {
    position: 'absolute',
    top: 0,
    width: BUBBLE_SIZE,
    height: BUBBLE_SIZE,
    borderRadius: BUBBLE_SIZE / 2,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadow.lg,
    zIndex: 10,
  },
  tabsRow: {
    flex: 1,
    flexDirection: 'row',
    height: '100%',
  },
  tabButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    height: '100%',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  tabContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeTabContent: {
    marginTop: 24,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 4,
  },
  activeTabLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
});

export default CustomTabBar;
