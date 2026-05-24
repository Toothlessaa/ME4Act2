import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatTime } from '../utils/formatTime';
import { MAX_LIVES } from '../utils/constants';

interface HUDProps {
  score: number;
  timeMs: number;
  moves: number;
  combo: number;
  livesRemaining: number;
  round: number;
  onPause: () => void;
}

export const HUD = ({ score, timeMs, moves, combo, livesRemaining, round, onPause }: HUDProps) => (
  <View style={styles.container}>
    <View style={styles.statBox}>
      <Text style={styles.label}>Score</Text>
      <Text style={styles.value}>{score}</Text>
    </View>
    <View style={styles.statBox}>
      <Text style={styles.label}>Time</Text>
      <Text style={styles.value}>{formatTime(timeMs)}</Text>
    </View>
    <View style={styles.statBox}>
      <Text style={styles.label}>Round</Text>
      <Text style={styles.value}>{round}</Text>
    </View>
    <View style={styles.sideColumn}>
      <Text style={styles.combo}>Combo x{Math.max(1, combo)}</Text>
      <Text style={styles.lives}>Lives {livesRemaining}</Text>
      <Text style={styles.moves}>Moves {moves}</Text>
      <Pressable onPress={onPause} style={styles.pauseButton}>
        <Text style={styles.pauseLabel}>Pause</Text>
      </Pressable>
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'stretch',
  },
  statBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 18,
    padding: 12,
  },
  label: {
    color: '#bfd1ff',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  value: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 4,
  },
  sideColumn: {
    width: 84,
    justifyContent: 'space-between',
  },
  combo: {
    color: '#ffd67a',
    fontWeight: '800',
    fontSize: 13,
    textAlign: 'center',
  },
  lives: {
    color: '#ff9b9b',
    fontWeight: '800',
    fontSize: 13,
    textAlign: 'center',
  },
  moves: {
    color: '#bfd1ff',
    fontWeight: '700',
    fontSize: 12,
    textAlign: 'center',
  },
  pauseButton: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  pauseLabel: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
