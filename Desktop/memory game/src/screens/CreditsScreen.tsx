import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { sharedStyles } from './shared';

interface CreditsScreenProps {
  onBack: () => void;
}

export const CreditsScreen = ({ onBack }: CreditsScreenProps) => (
  <SafeAreaView style={sharedStyles.container}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={sharedStyles.title}>Credits</Text>
      <View style={[sharedStyles.card, styles.section]}>
        <CreditBlock title="Built With" body="Expo, React Native, TypeScript, Zustand, AsyncStorage, expo-av, and expo-haptics." />
        <CreditBlock title="Game Design" body="Memory Match Arena balances quick matching, combo pressure, and timer-based replay value." />
        <CreditBlock title="Assets" body="Sound files and app icon placeholders are included. Swap them with your own final branding before shipping." />
      </View>
      <AppButton label="Back to Menu" onPress={onBack} variant="ghost" />
    </ScrollView>
  </SafeAreaView>
);

const CreditBlock = ({ title, body }: { title: string; body: string }) => (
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
