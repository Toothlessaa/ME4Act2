import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { borderRadius, shadow, spacing, useTheme } from '@/theme';

type ParticleSpec = {
  x: number;
  y: number;
  size: number;
  opacity: number;
  driftX: number;
  driftY: number;
  duration: number;
};

const PARTICLES: ParticleSpec[] = [
  { x: 0.08, y: 0.2, size: 14, opacity: 0.22, driftX: 10, driftY: -8, duration: 5400 },
  { x: 0.18, y: 0.16, size: 12, opacity: 0.16, driftX: -8, driftY: 10, duration: 6200 },
  { x: 0.28, y: 0.26, size: 18, opacity: 0.28, driftX: 12, driftY: -10, duration: 7000 },
  { x: 0.68, y: 0.18, size: 10, opacity: 0.12, driftX: 8, driftY: 8, duration: 7600 },
  { x: 0.74, y: 0.3, size: 14, opacity: 0.16, driftX: -10, driftY: 6, duration: 6400 },
  { x: 0.84, y: 0.16, size: 20, opacity: 0.18, driftX: 10, driftY: -12, duration: 8100 },
];

type AuthSceneProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
};

export const AuthAmbientBackground: React.FC = () => {
  const { width, height } = useWindowDimensions();
  const { theme } = useTheme();
  const isDark = theme.dark;

  // Theme-aware ambient colors
  const baseBg = isDark ? '#0A1A10' : '#D9F6DA';
  const washBg = isDark ? '#0D2216' : '#C9F2D5';
  const glowTopBg = isDark ? '#122E1C' : '#B8F0C9';
  const glowCenterBg = isDark ? '#153622' : '#E6FFF0';
  const orbLeftBg = isDark ? '#163D24' : '#B4EDC4';
  const orbRightBg = isDark ? '#1A4A2C' : '#C8F8D5';
  const softShapeBorder = isDark ? 'rgba(34,197,94,0.18)' : 'rgba(255,255,255,0.42)';
  const softShapeBg = isDark ? 'rgba(34,197,94,0.06)' : 'rgba(255,255,255,0.08)';
  const softShapeRightBorder = isDark ? 'rgba(34,197,94,0.14)' : 'rgba(255,255,255,0.34)';
  const softShapeRightBg = isDark ? 'rgba(34,197,94,0.04)' : 'rgba(255,255,255,0.07)';
  const sparkleBg = isDark ? 'rgba(34,197,94,0.32)' : 'rgba(255,255,255,0.72)';
  const sparkleMidBg = isDark ? 'rgba(34,197,94,0.24)' : 'rgba(255,255,255,0.62)';
  const sparkleBottomBg = isDark ? 'rgba(34,197,94,0.20)' : 'rgba(255,255,255,0.58)';
  const curveStroke = isDark ? 'rgba(34,197,94,0.18)' : 'rgba(255,255,255,0.42)';
  const particleBg = isDark ? 'rgba(34,197,94,0.36)' : 'rgba(255,255,255,0.92)';

  const particles = useRef(
    PARTICLES.map((spec) => ({
      translateX: new Animated.Value(0),
      translateY: new Animated.Value(0),
      opacity: new Animated.Value(spec.opacity),
      scale: new Animated.Value(1),
      spec,
    }))
  ).current;

  useEffect(() => {
    particles.forEach((particle, index) => {
      Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(particle.translateX, {
              toValue: particle.spec.driftX,
              duration: particle.spec.duration,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.translateY, {
              toValue: particle.spec.driftY,
              duration: particle.spec.duration,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.opacity, {
              toValue: Math.max(0.08, particle.spec.opacity - 0.08),
              duration: particle.spec.duration * 0.7,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.scale, {
              toValue: 1.08,
              duration: particle.spec.duration,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(particle.translateX, {
              toValue: -particle.spec.driftX * 0.7,
              duration: particle.spec.duration,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.translateY, {
              toValue: -particle.spec.driftY * 0.7,
              duration: particle.spec.duration,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.opacity, {
              toValue: particle.spec.opacity,
              duration: particle.spec.duration * 0.7,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.scale, {
              toValue: 0.94,
              duration: particle.spec.duration,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(particle.translateX, {
              toValue: 0,
              duration: particle.spec.duration * 0.8,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.translateY, {
              toValue: 0,
              duration: particle.spec.duration * 0.8,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.opacity, {
              toValue: particle.spec.opacity,
              duration: particle.spec.duration * 0.8,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(particle.scale, {
              toValue: 1,
              duration: particle.spec.duration * 0.8,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ]),
        ])
      ).start();

      return index;
    });
  }, [particles]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.base, { backgroundColor: baseBg }]} />
      <View style={[styles.wash, { backgroundColor: washBg }]} />
      <View style={[styles.glowTop, { backgroundColor: glowTopBg }]} />
      <View style={[styles.glowCenter, { backgroundColor: glowCenterBg }]} />
      <View
        style={[
          styles.orb,
          styles.orbLeft,
          { backgroundColor: orbLeftBg },
        ]}
      />
      <View
        style={[
          styles.orb,
          styles.orbRight,
          { backgroundColor: orbRightBg },
        ]}
      />
      <View style={[styles.softShapeLeft, { borderColor: softShapeBorder, backgroundColor: softShapeBg }]} />
      <View style={[styles.softShapeRight, { borderColor: softShapeRightBorder, backgroundColor: softShapeRightBg }]} />
      <View style={[styles.sparkleTop, { backgroundColor: sparkleBg }]} />
      <View style={[styles.sparkleMid, { backgroundColor: sparkleMidBg }]} />
      <View style={[styles.sparkleBottom, { backgroundColor: sparkleBottomBg }]} />
      <Svg style={styles.curveLine} width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Path
          d={`M ${width * 0.78} ${height * 0.2} C ${width * 0.72} ${height * 0.28}, ${width * 0.76} ${height * 0.36}, ${width * 0.7} ${height * 0.44}`}
          stroke={curveStroke}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
        />
      </Svg>
      {particles.map((particle, index) => (
        <Animated.View
          key={index}
          style={[
            styles.particle,
            {
              left: particle.spec.x * width,
              top: particle.spec.y * Math.max(height, 760),
              width: particle.spec.size,
              height: particle.spec.size,
              borderRadius: particle.spec.size / 2,
              backgroundColor: particleBg,
              opacity: particle.opacity,
              transform: [
                { translateX: particle.translateX },
                { translateY: particle.translateY },
                { scale: particle.scale },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
};

export const AuthHeroPanel: React.FC<AuthSceneProps> = ({ eyebrow, title, subtitle }) => {
  const { theme } = useTheme();

  return (
    <View style={styles.heroWrap}>
      <View style={[styles.heroLogoHalo, { backgroundColor: theme.dark ? 'rgba(34,197,94,0.18)' : 'rgba(255,255,255,0.34)' }]}>
        <View style={[styles.heroLogo, { backgroundColor: theme.colors.primary }]}> 
          <Svg width={40} height={40} viewBox="0 0 24 24" fill="white">
            <Path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z" />
            <Path d="M4 8h16v10H4z" fill="rgba(255,255,255,0.24)" />
          </Svg>
        </View>
      </View>

      {eyebrow ? <Text style={[styles.heroEyebrow, { color: theme.colors.primary }]}>{eyebrow}</Text> : null}
      <Text style={[styles.heroTitle, { color: theme.colors.text }]}>FileFlow</Text>
      <Text style={[styles.heroSubtitle, { color: theme.colors.textSecondary }]}>{title}</Text>
      <Text style={[styles.heroDescription, { color: theme.colors.textTertiary }]}>{subtitle}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    position: 'absolute',
    inset: 0,
  },
  wash: {
    position: 'absolute',
    inset: 0,
    opacity: 0.56,
  },
  glowTop: {
    position: 'absolute',
    width: 520,
    height: 220,
    top: -30,
    left: '18%',
    borderRadius: 999,
    opacity: 0.52,
  },
  glowCenter: {
    position: 'absolute',
    width: 420,
    height: 260,
    top: 220,
    left: '28%',
    borderRadius: 999,
    opacity: 0.58,
  },
  orb: {
    position: 'absolute',
    borderRadius: 999,
    opacity: 0.44,
  },
  orbLeft: {
    width: 280,
    height: 280,
    left: -80,
    top: 60,
  },
  orbRight: {
    width: 360,
    height: 360,
    right: -120,
    top: 40,
  },
  softShapeLeft: {
    position: 'absolute',
    width: 120,
    height: 120,
    left: 72,
    bottom: 160,
    borderRadius: 26,
    borderWidth: 1,
    transform: [{ rotate: '35deg' }],
  },
  softShapeRight: {
    position: 'absolute',
    width: 170,
    height: 170,
    right: 44,
    top: 22,
    borderRadius: 36,
    borderWidth: 1,
    transform: [{ rotate: '24deg' }],
  },
  curveLine: {
    position: 'absolute',
    inset: 0,
  },
  sparkleTop: {
    position: 'absolute',
    top: 86,
    left: '54%',
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  sparkleMid: {
    position: 'absolute',
    top: '46%',
    right: '17%',
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  sparkleBottom: {
    position: 'absolute',
    bottom: 104,
    left: '22%',
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  particle: {
    position: 'absolute',
  },
  heroWrap: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  heroLogoHalo: {
    width: 88,
    height: 88,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -58,
    marginBottom: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.34)',
    ...shadow.md,
  },
  heroLogo: {
    width: 72,
    height: 72,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lg,
  },
  heroEyebrow: {
    marginTop: spacing.lg,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  heroTitle: {
    marginTop: spacing.xs,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -1.2,
  },
  heroSubtitle: {
    marginTop: spacing.xs,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  heroDescription: {
    marginTop: spacing.sm,
    maxWidth: 410,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },

});
