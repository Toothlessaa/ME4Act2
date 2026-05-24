import { StyleSheet, Text, View } from 'react-native';
import { HighScoreEntry } from '../game/types';
import { formatTime } from '../utils/formatTime';

interface ScoreRowProps {
  entry: HighScoreEntry;
  rank: number;
}

export const ScoreRow = ({ entry, rank }: ScoreRowProps) => (
  <View style={styles.row}>
    <Text style={styles.rank}>#{rank}</Text>
    <View style={styles.grow}>
      <Text style={styles.score}>{entry.score} pts</Text>
      <Text style={styles.meta}>{entry.difficulty.toUpperCase()} - {entry.theme} - {formatTime(entry.timeMs)}</Text>
    </View>
    <Text style={styles.moves}>{entry.moves} moves</Text>
  </View>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 18,
    padding: 14,
  },
  rank: {
    width: 44,
    color: '#ffd67a',
    fontWeight: '900',
    fontSize: 18,
  },
  grow: {
    flex: 1,
  },
  score: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
  meta: {
    color: '#b5c2ef',
    marginTop: 2,
  },
  moves: {
    color: '#d7e3ff',
    fontWeight: '700',
    fontSize: 12,
  },
});
