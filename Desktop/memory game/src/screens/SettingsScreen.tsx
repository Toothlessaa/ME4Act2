import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { ThemePreview } from '../components/ThemePreview';
import { useSettingsStore } from '../state/settingsStore';
import { DIFFICULTY_CONFIGS, THEMES } from '../utils/constants';
import { sharedStyles } from './shared';

interface SettingsScreenProps {
  onBack: () => void;
}

export const SettingsScreen = ({ onBack }: SettingsScreenProps) => {
  const store = useSettingsStore();

  return (
    <SafeAreaView style={sharedStyles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={sharedStyles.title}>Settings</Text>
        <Text style={sharedStyles.subtitle}>Tweak the demo for your device, mood, and challenge level.</Text>

        <View style={[sharedStyles.card, styles.section]}>
          <SettingRow label="Sound effects" value={store.soundEnabled} onChange={(value) => void store.updateSetting('soundEnabled', value)} />
          <SettingRow label="Background music" value={store.musicEnabled} onChange={(value) => void store.updateSetting('musicEnabled', value)} />
          <SettingRow label="Haptics" value={store.hapticsEnabled} onChange={(value) => void store.updateSetting('hapticsEnabled', value)} />
        </View>

        <View style={[sharedStyles.card, styles.section]}>
          <Text style={styles.sectionTitle}>Theme</Text>
          {Object.values(THEMES).map((theme) => (
            <ThemePreview key={theme.id} theme={theme} active={store.theme === theme.id} onPress={() => void store.setTheme(theme.id)} />
          ))}
        </View>

        <View style={[sharedStyles.card, styles.section]}>
          <Text style={styles.sectionTitle}>Difficulty</Text>
          <View style={styles.difficultyRow}>
            {Object.values(DIFFICULTY_CONFIGS).map((config) => (
              <AppButton
                key={config.id}
                label={`${config.label}\n${config.pairs * 2} tiles`}
                onPress={() => void store.setDifficulty(config.id)}
                variant={store.difficulty === config.id ? 'primary' : 'secondary'}
                style={styles.difficultyButton}
              />
            ))}
          </View>
        </View>

        <AppButton label="Back to Menu" onPress={onBack} variant="ghost" />
      </ScrollView>
    </SafeAreaView>
  );
};

const SettingRow = ({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) => (
  <View style={styles.toggleRow}>
    <Text style={styles.rowLabel}>{label}</Text>
    <Switch value={value} onValueChange={onChange} thumbColor="#ff8c42" trackColor={{ false: '#5a658a', true: '#ffb27a' }} />
  </View>
);

const styles = StyleSheet.create({
  content: {
    paddingVertical: 20,
    gap: 18,
  },
  section: {
    gap: 14,
  },
  sectionTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '800',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLabel: {
    color: '#dce5ff',
    fontSize: 16,
    fontWeight: '700',
  },
  difficultyRow: {
    flexDirection: 'row',
    gap: 10,
  },
  difficultyButton: {
    flex: 1,
    minHeight: 72,
  },
});
