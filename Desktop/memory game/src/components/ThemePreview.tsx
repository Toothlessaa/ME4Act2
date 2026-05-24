import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ThemeDefinition } from '../game/types';

interface ThemePreviewProps {
  theme: ThemeDefinition;
  active: boolean;
  onPress: () => void;
}

export const ThemePreview = ({ theme, active, onPress }: ThemePreviewProps) => (
  <Pressable onPress={onPress} style={[styles.card, { borderColor: active ? theme.accent : 'rgba(255,255,255,0.12)' }]}>
    <View style={[styles.swatch, { backgroundColor: theme.accent }]} />
    <View style={styles.copy}>
      <Text style={styles.title}>{theme.name}</Text>
      <Text style={styles.description}>{theme.description}</Text>
    </View>
  </Pressable>
);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 2,
  },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 14,
  },
  copy: {
    flex: 1,
  },
  title: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
  description: {
    color: '#c0caeb',
    marginTop: 2,
  },
});
