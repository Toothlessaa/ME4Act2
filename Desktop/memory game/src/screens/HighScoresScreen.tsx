import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { ScoreRow } from '../components/ScoreRow';
import { useSettingsStore } from '../state/settingsStore';
import { sharedStyles } from './shared';

interface HighScoresScreenProps {
  onBack: () => void;
}

export const HighScoresScreen = ({ onBack }: HighScoresScreenProps) => {
  const scores = useSettingsStore((state) => state.highScores);

  return (
    <SafeAreaView style={sharedStyles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={sharedStyles.title}>High Scores</Text>
        <Text style={sharedStyles.subtitle}>Local runs are saved on this device with score, time, moves, difficulty, theme, and date.</Text>

        <View style={[sharedStyles.card, styles.section]}>
          {scores.length === 0 ? (
            <Text style={styles.empty}>No scores yet. Finish a run to claim the first spot.</Text>
          ) : (
            scores.map((entry, index) => <ScoreRow key={entry.id} entry={entry} rank={index + 1} />)
          )}
        </View>
        <AppButton label="Back to Menu" onPress={onBack} variant="ghost" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingVertical: 20,
    gap: 18,
  },
  section: {
    gap: 12,
  },
  empty: {
    color: '#d5e0ff',
    textAlign: 'center',
  },
});
