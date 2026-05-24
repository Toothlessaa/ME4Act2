/**
 * Splash Screen for FileFlow
 * Elaborate animated splash with particles, pulsing effects, and loading indicator
 * Shows for 2.5 seconds then transitions to auth flow
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  Dimensions,
} from 'react-native';
import Svg, { Path, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useTheme, spacing } from '../theme';
import type { SplashScreenProps } from '@/types/ui/SplashScreenProps';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Animated SVG wrapper
const AnimatedSvg = Animated.createAnimatedComponent(Svg);

// Particle component
const Particle: React.FC<{
  delay: number;
  size: number;
  startX: number;
  startY: number;
  color: string;
}> = ({ delay, size, startX, startY, color }) => {
  const translateY = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const timeout = setTimeout(() => {
      Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(opacity, {
              toValue: 0.8,
              duration: 800,
              useNativeDriver: true,
            }),
            Animated.timing(opacity, {
              toValue: 0.2,
              duration: 1200,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(translateY, {
              toValue: -100 - Math.random() * 100,
              duration: 2000,
              easing: Easing.out(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(translateY, {
              toValue: 0,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(translateX, {
              toValue: (Math.random() - 0.5) * 80,
              duration: 2000,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(translateX, {
              toValue: 0,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(scale, {
              toValue: 1.2,
              duration: 1000,
              useNativeDriver: true,
            }),
            Animated.timing(scale, {
              toValue: 0.5,
              duration: 1000,
              useNativeDriver: true,
            }),
          ]),
        ])
      ).start();
    }, delay);

    return () => clearTimeout(timeout);
  }, []);

  return (
    <Animated.View
      style={[
        styles.particle,
        {
          left: startX,
          top: startY,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          opacity,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      ]}
    />
  );
};

// Pulsing ring component
const PulsingRing: React.FC<{ delay: number; color: string }> = ({ delay, color }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    const timeout = setTimeout(() => {
      Animated.loop(
        Animated.parallel([
          Animated.timing(scale, {
            toValue: 2.5,
            duration: 2000,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0,
            duration: 2000,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      ).start();
    }, delay);

    return () => clearTimeout(timeout);
  }, []);

  return (
    <Animated.View
      style={[
        styles.pulsingRing,
        {
          borderColor: color,
          opacity,
          transform: [{ scale }],
        },
      ]}
    />
  );
};

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const { theme } = useTheme();
  
  // Animation values
  const logoScale = useRef(new Animated.Value(0)).current;
  const logoRotate = useRef(new Animated.Value(0)).current;
  const logoPulse = useRef(new Animated.Value(1)).current;
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const titleTranslateY = useRef(new Animated.Value(30)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const loadingOpacity = useRef(new Animated.Value(0)).current;
  const loadingRotate = useRef(new Animated.Value(0)).current;
  const fadeOut = useRef(new Animated.Value(1)).current;

  // Generate particles
  const particles = useRef(
    Array.from({ length: 12 }).map((_, i) => ({
      id: i,
      delay: i * 150,
      size: Math.random() * 12 + 6,
      startX: SCREEN_WIDTH / 2 - 60 + Math.random() * 120,
      startY: SCREEN_HEIGHT / 2 + 20 + Math.random() * 40,
    }))
  ).current;

  useEffect(() => {
    // Main animation sequence
    Animated.sequence([
      // Logo entrance with bounce
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          tension: 40,
          friction: 5,
          useNativeDriver: true,
        }),
        Animated.timing(logoRotate, {
          toValue: 1,
          duration: 1000,
          easing: Easing.out(Easing.back(1.5)),
          useNativeDriver: true,
        }),
      ]),
      // Title appears
      Animated.parallel([
        Animated.timing(titleOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
        Animated.spring(titleTranslateY, {
          toValue: 0,
          tension: 50,
          friction: 8,
          useNativeDriver: true,
        }),
      ]),
      // Tagline appears
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
      // Loading indicator appears
      Animated.timing(loadingOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();

    // Continuous logo pulse
    Animated.loop(
      Animated.sequence([
        Animated.timing(logoPulse, {
          toValue: 1.08,
          duration: 1000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(logoPulse, {
          toValue: 1,
          duration: 1000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    ).start();

    // Loading spinner rotation
    Animated.loop(
      Animated.timing(loadingRotate, {
        toValue: 1,
        duration: 1200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();

    // Finish after 2.5 seconds
    const finishTimeout = setTimeout(() => {
      // Fade out transition
      Animated.timing(fadeOut, {
        toValue: 0,
        duration: 400,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start(() => {
        onFinish();
      });
    }, 2500);

    return () => clearTimeout(finishTimeout);
  }, [onFinish]);

  const logoRotation = logoRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['-180deg', '0deg'],
  });

  const loadingRotation = loadingRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.background,
          opacity: fadeOut,
        },
      ]}
    >
      {/* Background particles */}
      {particles.map((particle) => (
        <Particle
          key={particle.id}
          delay={particle.delay}
          size={particle.size}
          startX={particle.startX}
          startY={particle.startY}
          color={theme.colors.primary}
        />
      ))}

      {/* Pulsing rings behind logo */}
      <View style={styles.ringsContainer}>
        <PulsingRing delay={0} color={theme.colors.primary} />
        <PulsingRing delay={700} color={theme.colors.primary} />
        <PulsingRing delay={1400} color={theme.colors.primary} />
      </View>

      {/* Logo container */}
      <View style={styles.centerContent}>
        {/* Animated logo */}
        <Animated.View
          style={[
            styles.logoContainer,
            {
              transform: [
                { scale: Animated.multiply(logoScale, logoPulse) },
                { rotate: logoRotation },
              ],
            },
          ]}
        >
          <View style={[styles.logoCircle, { backgroundColor: theme.colors.primary, shadowColor: theme.colors.primary }]}>
            <Svg width={70} height={70} viewBox="0 0 24 24" fill="white">
              <Path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
              <Path d="M4 8h16v10H4z" fill="rgba(255,255,255,0.25)" />
            </Svg>
          </View>
        </Animated.View>

        {/* App name */}
        <Animated.Text
          style={[
            styles.title,
            {
              color: theme.colors.text,
              opacity: titleOpacity,
              transform: [{ translateY: titleTranslateY }],
            },
          ]}
        >
          FileFlow
        </Animated.Text>

        {/* Tagline */}
        <Animated.Text
          style={[
            styles.tagline,
            {
              color: theme.colors.textSecondary,
              opacity: taglineOpacity,
            },
          ]}
        >
          Your files, anywhere
        </Animated.Text>

        {/* Loading indicator */}
        <Animated.View
          style={[
            styles.loadingContainer,
            {
              opacity: loadingOpacity,
            },
          ]}
        >
          <Animated.View
            style={{
              transform: [{ rotate: loadingRotation }],
            }}
          >
            <Svg width={32} height={32} viewBox="0 0 24 24">
              <Circle
                cx="12"
                cy="12"
                r="10"
                stroke={theme.colors.border}
                strokeWidth="3"
                fill="none"
              />
              <Path
                d="M12 2a10 10 0 0 1 10 10"
                stroke={theme.colors.primary}
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          </Animated.View>
          <Animated.Text
            style={[
              styles.loadingText,
              { color: theme.colors.textTertiary },
            ]}
          >
            Loading...
          </Animated.Text>
        </Animated.View>
      </View>

      {/* Footer */}
      <Animated.Text
        style={[
          styles.footer,
          {
            color: theme.colors.textTertiary,
            opacity: taglineOpacity,
          },
        ]}
      >
        Version 1.0.0
      </Animated.Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  particle: {
    position: 'absolute',
  },
  ringsContainer: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulsingRing: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
  },
  centerContent: {
    alignItems: 'center',
  },
  logoContainer: {
    marginBottom: spacing.xl,
  },
  logoCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    justifyContent: 'center',
    alignItems: 'center',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 15,
  },
  title: {
    fontSize: 42,
    fontWeight: '800',
    letterSpacing: -1,
    marginBottom: spacing.xs,
  },
  tagline: {
    fontSize: 18,
    fontWeight: '500',
    marginBottom: spacing.xxxl,
  },
  loadingContainer: {
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  loadingText: {
    fontSize: 14,
    marginTop: spacing.md,
  },
  footer: {
    position: 'absolute',
    bottom: 40,
    fontSize: 13,
  },
});

export default SplashScreen;
