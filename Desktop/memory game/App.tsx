import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MenuScreen } from './src/screens/MenuScreen';
import { GameScreen } from './src/screens/GameScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { GameOverScreen } from './src/screens/GameOverScreen';
import { CreditsScreen } from './src/screens/CreditsScreen';
import { HowToPlayScreen } from './src/screens/HowToPlayScreen';
import { HighScoresScreen } from './src/screens/HighScoresScreen';
import { useSettingsStore } from './src/state/settingsStore';
import { useGameStore } from './src/state/gameStore';
import { AppScreen } from './src/game/types';
import { useAppLifecycle } from './src/hooks/useAppLifecycle';
import { useSound } from './src/hooks/useSound';
import { loadHighScores } from './src/services/storage';
import { useHighScore } from './src/hooks/useHighScore';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('loading');
  const isLoaded = useSettingsStore((state) => state.isLoaded);
  const hydrate = useSettingsStore((state) => state.hydrate);
  const musicEnabled = useSettingsStore((state) => state.musicEnabled);
  const matchOutcome = useGameStore((state) => state.lastOutcome);
  const status = useGameStore((state) => state.status);
  const startGame = useGameStore((state) => state.startGame);
  const restartGame = useGameStore((state) => state.restartGame);
  const results = useGameStore((state) => state.results);
  const setHighScores = useSettingsStore((state) => state.setHighScores);
  const { syncScores } = useHighScore();
  const sound = useSound();
  const lossTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void (async () => {
      await hydrate();
      const scores = await loadHighScores();
      setHighScores(scores);
      const hydratedSettings = useSettingsStore.getState();
      setScreen(hydratedSettings.onboardingComplete ? 'menu' : 'onboarding');
    })();
  }, [hydrate, setHighScores]);

  useEffect(() => {
    if (!isLoaded) {
      return;
    }

    if (status === 'lost') {
      if (lossTimerRef.current) {
        clearTimeout(lossTimerRef.current);
      }
      lossTimerRef.current = setTimeout(() => {
        setScreen('gameOver');
        void syncScores();
      }, 3000);
      return;
    }

    if (lossTimerRef.current) {
      clearTimeout(lossTimerRef.current);
      lossTimerRef.current = null;
    }
  }, [isLoaded, status, syncScores]);

  useEffect(() => {
    return () => {
      if (lossTimerRef.current) {
        clearTimeout(lossTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (matchOutcome === 'flipped') {
      void sound.play('flip');
    } else if (matchOutcome === 'match') {
      void sound.play('match');
    } else if (matchOutcome === 'mismatch') {
      void sound.play('wrong');
    } else if (matchOutcome === 'won') {
      void sound.play('win');
    }
  }, [matchOutcome, sound]);

  useEffect(() => {
    if (musicEnabled && (screen === 'menu' || screen === 'settings' || screen === 'highScores' || screen === 'credits')) {
      void sound.playMusic();
    } else if (screen === 'game') {
      void sound.pauseMusic();
    }
  }, [musicEnabled, screen, sound]);

  useAppLifecycle({
    pauseAudio: sound.pauseAll,
    resumeAudio: async () => {
      if (screen !== 'game') {
        await sound.resumeMusicIfEnabled();
      }
    },
  });

  const goToMenu = useCallback(() => setScreen('menu'), []);

  const startNewGame = useCallback(() => {
    startGame();
    setScreen('game');
  }, [startGame]);

  const retryGame = useCallback(() => {
    restartGame();
    setScreen('game');
  }, [restartGame]);

  const screenNode = useMemo(() => {
    if (!isLoaded || screen === 'loading') {
      return (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#ff8c42" />
        </View>
      );
    }

    switch (screen) {
      case 'menu':
        return <MenuScreen onNavigate={setScreen} onPlay={startNewGame} />;
      case 'game':
        return <GameScreen onExit={goToMenu} />;
      case 'settings':
        return <SettingsScreen onBack={goToMenu} />;
      case 'gameOver':
        return <GameOverScreen results={results} onRetry={retryGame} onMenu={goToMenu} />;
      case 'credits':
        return <CreditsScreen onBack={goToMenu} />;
      case 'howToPlay':
        return <HowToPlayScreen mode="menu" onBack={goToMenu} onStart={startNewGame} />;
      case 'highScores':
        return <HighScoresScreen onBack={goToMenu} />;
      case 'onboarding':
        return <HowToPlayScreen mode="onboarding" onBack={goToMenu} onStart={startNewGame} />;
      default:
        return <MenuScreen onNavigate={setScreen} onPlay={startNewGame} />;
    }
  }, [goToMenu, isLoaded, results, retryGame, screen, startNewGame]);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {screenNode}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#120f27',
  },
});
