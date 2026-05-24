import { Modal, StyleSheet, Text, View } from 'react-native';
import { AppButton } from './AppButton';

interface PauseModalProps {
  visible: boolean;
  onResume: () => void;
  onMenu: () => void;
}

export const PauseModal = ({ visible, onResume, onMenu }: PauseModalProps) => (
  <Modal transparent visible={visible} animationType="fade">
    <View style={styles.overlay}>
      <View style={styles.card}>
        <Text style={styles.title}>Game Paused</Text>
        <Text style={styles.body}>Take a breath, then jump back into the arena.</Text>
        <AppButton label="Resume" onPress={onResume} />
        <AppButton label="Back to Menu" onPress={onMenu} variant="secondary" />
      </View>
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(7,10,20,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    padding: 24,
    gap: 14,
    backgroundColor: '#1a1737',
  },
  title: {
    color: '#ffffff',
    fontSize: 26,
    fontWeight: '900',
  },
  body: {
    color: '#cad5ff',
    marginBottom: 8,
  },
});
