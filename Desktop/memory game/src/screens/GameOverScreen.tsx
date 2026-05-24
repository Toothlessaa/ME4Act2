import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { GameResults } from '../game/types';
import { formatTime } from '../utils/formatTime';
import { sharedStyles } from './shared';

interface GameOverScreenProps {
  results: GameResults | null;
  onRetry: () => void;
  onMenu: () => void;
}

export const GameOverScreen = ({ results, onRetry, onMenu }: GameOverScreenProps) => {
  if (!results) {
    return (
      <SafeAreaView style={sharedStyles.container}>
        <View style={styles.center}>
          <Text style={sharedStyles.title}>Round finished</Text>
          <AppButton label="Back to Menu" onPress={onMenu} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={sharedStyles.container}>
      <View style={styles.center}>
        <View style={[sharedStyles.card, styles.card]}>
          <Text style={sharedStyles.title}>Game Over</Text>
          <Text style={sharedStyles.subtitle}>You ran out of lives or the timer ended before every pair was matched.</Text>

          <View style={styles.statGrid}>
            <ResultStat label="Final score" value={`${results.finalScore}`} />
            <ResultStat label="Time used" value={formatTime(results.timeMs)} />
            <ResultStat label="Moves used" value={`${results.moves}`} />
            <ResultStat label="Difficulty" value={results.difficulty.toUpperCase()} />
          </View>

          <AppButton label="Retry" onPress={onRetry} />
          <AppButton label="Back to Menu" onPress={onMenu} variant="secondary" />
        </View>
      </View>
    </SafeAreaView>
  );
};

const ResultStat = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.stat}>
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={styles.statValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    gap: 16,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  stat: {
    width: '47%',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 20,
    padding: 14,
  },
  statLabel: {
    color: '#bcd0ff',
    fontSize: 12,
    textTransform: 'uppercase',
  },
  statValue: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '900',
    marginTop: 4,
  },
});
