import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { useSettingsStore } from '../state/settingsStore';
import { sharedStyles } from './shared';

interface HowToPlayScreenProps {
  mode: 'onboarding' | 'menu';
  onBack: () => void;
  onStart: () => void;
}

export const HowToPlayScreen = ({ mode, onBack, onStart }: HowToPlayScreenProps) => {
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  const handleStart = async () => {
    await updateSetting('onboardingComplete', true);
    onStart();
  };

  return (
    <SafeAreaView style={sharedStyles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={sharedStyles.title}>{mode === 'onboarding' ? 'Welcome to the Arena' : 'How to Play'}</Text>
        <Text style={sharedStyles.subtitle}>Find all matching pairs before the timer runs out. Every decision affects your score.</Text>

        <View style={[sharedStyles.card, styles.section]}>
          <Instruction title="Rules" body="Tap two icon tiles to reveal them. Matching pairs stay open. Wrong pairs flip back after a short delay and cost one life." />
          <Instruction title="Scoring" body="You start at 1000 points. Each match gives bonus points, streaks grow your combo, and misses cost a small penalty." />
          <Instruction title="Time Bonus" body="Finish fast to earn extra points based on remaining time. Final score never drops below zero." />
          <Instruction title="Controls" body="Pause any run from the HUD, and the app also pauses automatically when sent to the background." />
        </View>

        {mode === 'onboarding' ? (
          <AppButton label="Start First Game" onPress={() => void handleStart()} />
        ) : (
          <AppButton label="Play Now" onPress={onStart} />
        )}
        <AppButton label="Back to Menu" onPress={onBack} variant="ghost" />
      </ScrollView>
    </SafeAreaView>
  );
};

const Instruction = ({ title, body }: { title: string; body: string }) => (
  <View style={styles.block}>
    <Text style={styles.blockTitle}>{title}</Text>
    <Text style={styles.blockBody}>{body}</Text>
  </View>
);

const styles = StyleSheet.create({
  content: {
    paddingVertical: 20,
    gap: 18,
  },
  section: {
    gap: 16,
  },
  block: {
    gap: 6,
  },
  blockTitle: {
    color: '#ffd67a',
    fontSize: 18,
    fontWeight: '800',
  },
  blockBody: {
    color: '#d5e0ff',
    lineHeight: 22,
  },
});
