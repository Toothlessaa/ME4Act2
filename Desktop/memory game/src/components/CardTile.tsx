import { memo, useEffect, useMemo, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GameCard, ThemeDefinition } from '../game/types';

interface CardTileProps {
  card: GameCard;
  columns: number;
  theme: ThemeDefinition;
  disabled: boolean;
  onPress: () => void;
}

export const CardTile = memo(({ card, columns, theme, disabled, onPress }: CardTileProps) => {
  const { width } = useWindowDimensions();
  const boardWidth = Math.min(width - 32, 460);
  const size = useMemo(() => (boardWidth - (columns - 1) * 10) / columns, [boardWidth, columns]);
  const rotate = useRef(new Animated.Value(card.isFaceUp || card.isMatched ? 1 : 0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(rotate, {
      toValue: card.isFaceUp || card.isMatched ? 1 : 0,
      useNativeDriver: true,
      friction: 8,
      tension: 75,
    }).start();
  }, [card.isFaceUp, card.isMatched, rotate]);

  useEffect(() => {
    if (card.isMatched) {
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.06, duration: 120, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 160, useNativeDriver: true }),
      ]).start();
    }
  }, [card.isMatched, pulse]);

  useEffect(() => {
    if (!card.isGlowing || card.isMatched) {
      glow.stopAnimation();
      glow.setValue(0);
      return;
    }

    Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 900, useNativeDriver: false }),
        Animated.timing(glow, { toValue: 0, duration: 900, useNativeDriver: false }),
      ]),
    ).start();
  }, [card.isGlowing, card.isMatched, glow]);

  const frontStyle = {
    transform: [
      { perspective: 900 },
      { rotateY: rotate.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }) },
      { scale: pulse },
    ],
    borderColor: card.isGlowing ? theme.accent : theme.accent,
    shadowOpacity: card.isGlowing ? glow.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.55] }) : 0.18,
    shadowRadius: card.isGlowing ? glow.interpolate({ inputRange: [0, 1], outputRange: [10, 20] }) : 12,
  };

  const backStyle = {
    transform: [
      { perspective: 900 },
      { rotateY: rotate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) },
      { scale: pulse },
    ],
  };

  return (
    <Pressable disabled={disabled} onPress={onPress} style={{ width: size, height: size }}>
      <View style={styles.wrapper}>
        <Animated.View style={[styles.face, styles.back, { backgroundColor: theme.cardBack }, backStyle]}>
          <Text style={styles.backLabel}>?</Text>
        </Animated.View>
        <Animated.View style={[styles.face, styles.front, { backgroundColor: theme.cardFront }, frontStyle]}>
          <Text style={[styles.frontLabel, { color: theme.accent }]}>{card.label}</Text>
        </Animated.View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
  },
  face: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backfaceVisibility: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  back: {
    borderWidth: 0,
  },
  front: {
    borderWidth: 2,
  },
  backLabel: {
    color: '#ffffff',
    fontSize: 26,
    fontWeight: '900',
  },
  frontLabel: {
    fontSize: 20,
    fontWeight: '900',
  },
});
