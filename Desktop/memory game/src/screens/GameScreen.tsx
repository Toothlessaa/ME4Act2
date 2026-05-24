import { useEffect, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CardTile } from '../components/CardTile';
import { HUD } from '../components/HUD';
import { PauseModal } from '../components/PauseModal';
import { useGameLoop } from '../hooks/useGameLoop';
import { useGameStore } from '../state/gameStore';
import { THEMES, MATCH_DELAY_MS, DIFFICULTY_CONFIGS, PREVIEW_DELAY_MS } from '../utils/constants';
import { AppButton } from '../components/AppButton';
import { sharedStyles } from './shared';

interface GameScreenProps {
  onExit: () => void;
}

export const GameScreen = ({ onExit }: GameScreenProps) => {
  const session = useGameStore((state) => state.session);
  const status = useGameStore((state) => state.status);
  const pauseVisible = useGameStore((state) => state.pauseVisible);
  const flipCard = useGameStore((state) => state.flipCard);
  const pauseGame = useGameStore((state) => state.pauseGame);
  const resumeGame = useGameStore((state) => state.resumeGame);
  const resolvePendingMismatch = useGameStore((state) => state.resolvePendingMismatch);
  const previewActive = useGameStore((state) => state.previewActive);
  const finishPreview = useGameStore((state) => state.finishPreview);
  const tick = useGameStore((state) => state.tick);
  const pendingMismatchIds = session?.pendingMismatchIds ?? [];
  const gameOverOpacity = useRef(new Animated.Value(0)).current;

  useGameLoop(status === 'playing', tick);

  useEffect(() => {
    if (!previewActive) {
      return;
    }

    const timer = setTimeout(() => {
      finishPreview();
    }, PREVIEW_DELAY_MS);

    return () => clearTimeout(timer);
  }, [finishPreview, previewActive]);

  useEffect(() => {
    if (pendingMismatchIds.length === 0) {
      return;
    }

    const timer = setTimeout(() => {
      resolvePendingMismatch();
    }, MATCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [pendingMismatchIds, resolvePendingMismatch]);

  useEffect(() => {
    if (status !== 'lost') {
      gameOverOpacity.stopAnimation();
      gameOverOpacity.setValue(0);
      return;
    }

    gameOverOpacity.setValue(0);
    Animated.timing(gameOverOpacity, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start();
  }, [gameOverOpacity, status]);

  if (!session) {
    return (
      <SafeAreaView style={sharedStyles.container}>
        <View style={styles.emptyState}>
          <Text style={sharedStyles.title}>No active game</Text>
          <AppButton label="Back to Menu" onPress={onExit} />
        </View>
      </SafeAreaView>
    );
  }

  const config = DIFFICULTY_CONFIGS[session.difficulty];
  const theme = THEMES[session.theme];

  return (
    <SafeAreaView style={sharedStyles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <HUD
          score={session.score.currentScore}
          timeMs={session.remainingMs}
          moves={session.score.moves}
          combo={session.score.combo}
          livesRemaining={session.livesRemaining}
          round={session.round}
          onPause={pauseGame}
        />

        {session.score.combo > 1 ? (
          <View style={styles.comboBanner}>
            <Text style={styles.comboBannerText}>Hot streak! Combo x{session.score.combo}</Text>
          </View>
        ) : null}

        {previewActive ? (
          <View style={styles.previewBanner}>
            <Text style={styles.previewBannerText}>Memorize the tiles... they will close in a moment.</Text>
          </View>
        ) : null}

        <View style={[sharedStyles.card, styles.boardCard]}>
          <View style={styles.boardHeader}>
            <Text style={styles.boardTitle}>{theme.name} Arena</Text>
            <Text style={styles.boardMeta}>{config.columns} x {config.rows} grid</Text>
          </View>

          <View style={styles.grid}>
            {session.deck.map((card) => (
              <CardTile
                key={card.id}
                card={card}
                columns={config.columns}
                theme={theme}
                disabled={status !== 'playing' || pendingMismatchIds.length > 0}
                onPress={() => void flipCard(card.id)}
              />
            ))}
          </View>
        </View>
      </ScrollView>

      <PauseModal visible={pauseVisible} onResume={resumeGame} onMenu={onExit} />

      {status === 'lost' ? (
        <Animated.View style={[styles.gameOverOverlay, { opacity: gameOverOpacity }]} pointerEvents="none">
          <Text style={styles.gameOverText}>Game Over</Text>
        </Animated.View>
      ) : null}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingVertical: 16,
    gap: 16,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  boardCard: {
    gap: 16,
  },
  comboBanner: {
    alignSelf: 'center',
    backgroundColor: 'rgba(255,214,122,0.16)',
    borderColor: 'rgba(255,214,122,0.42)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  comboBannerText: {
    color: '#ffd67a',
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  previewBanner: {
    alignSelf: 'center',
    backgroundColor: 'rgba(76,182,255,0.16)',
    borderColor: 'rgba(76,182,255,0.42)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  previewBannerText: {
    color: '#8bd0ff',
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  boardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  boardTitle: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '900',
  },
  boardMeta: {
    color: '#c5d5ff',
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  gameOverOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 6, 18, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gameOverText: {
    color: '#ffffff',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
});
