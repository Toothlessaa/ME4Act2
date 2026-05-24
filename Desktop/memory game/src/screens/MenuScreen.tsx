import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppScreen } from '../game/types';
import { AppButton } from '../components/AppButton';
import { useSettingsStore } from '../state/settingsStore';
import { THEMES } from '../utils/constants';
import { sharedStyles } from './shared';

interface MenuScreenProps {
  onNavigate: (screen: AppScreen) => void;
  onPlay: () => void;
}

export const MenuScreen = ({ onNavigate, onPlay }: MenuScreenProps) => {
  const theme = useSettingsStore((state) => state.theme);
  const difficulty = useSettingsStore((state) => state.difficulty);
  const highScores = useSettingsStore((state) => state.highScores);

  return (
    <SafeAreaView style={sharedStyles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={sharedStyles.title}>Memory Match Arena</Text>
          <Text style={sharedStyles.subtitle}>
            Flip, streak, and race the clock in a polished pair-matching challenge.
          </Text>
          <View style={styles.pillRow}>
            <Text style={styles.pill}>Theme: {THEMES[theme].name}</Text>
            <Text style={styles.pill}>Difficulty: {difficulty.toUpperCase()}</Text>
          </View>
        </View>

        <View style={[sharedStyles.card, styles.menuCard]}>
          <AppButton label="Play" onPress={onPlay} />
          <AppButton label="Settings" onPress={() => onNavigate('settings')} variant="secondary" />
          <AppButton label="How to Play" onPress={() => onNavigate('howToPlay')} variant="secondary" />
          <AppButton label="High Scores" onPress={() => onNavigate('highScores')} variant="secondary" />
          <AppButton label="Credits" onPress={() => onNavigate('credits')} variant="ghost" />
        </View>

        <View style={[sharedStyles.card, styles.scorePreview]}>
          <Text style={styles.sectionLabel}>Top Score</Text>
          <Text style={styles.topScore}>{highScores[0]?.score ?? 0}</Text>
          <Text style={styles.sectionHint}>Beat your best run with quick matches and big combos.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingVertical: 24,
    justifyContent: 'center',
    gap: 20,
  },
  hero: {
    paddingTop: 12,
    gap: 12,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pill: {
    color: '#ffe0be',
    backgroundColor: 'rgba(255,140,66,0.18)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    fontWeight: '700',
  },
  menuCard: {
    gap: 12,
  },
  scorePreview: {
    gap: 8,
  },
  sectionLabel: {
    color: '#ffd67a',
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  topScore: {
    color: '#ffffff',
    fontSize: 42,
    fontWeight: '900',
  },
  sectionHint: {
    color: '#c7d4ff',
  },
});
