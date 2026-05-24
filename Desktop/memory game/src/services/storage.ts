import AsyncStorage from '@react-native-async-storage/async-storage';
import { HighScoreEntry, SettingsState } from '../game/types';
import { MAX_HIGH_SCORES, STORAGE_KEYS } from '../utils/constants';

const defaultSettings: SettingsState = {
  soundEnabled: true,
  musicEnabled: true,
  hapticsEnabled: true,
  theme: 'fruits',
  difficulty: 'easy',
  onboardingComplete: false,
};

export const loadSettings = async (): Promise<SettingsState> => {
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.settings);
  if (!raw) {
    return defaultSettings;
  }

  try {
    return { ...defaultSettings, ...(JSON.parse(raw) as Partial<SettingsState>) };
  } catch {
    return defaultSettings;
  }
};

export const saveSettings = async (settings: SettingsState): Promise<void> => {
  await AsyncStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
};

export const loadHighScores = async (): Promise<HighScoreEntry[]> => {
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.highScores);
  if (!raw) {
    return [];
  }

  try {
    return JSON.parse(raw) as HighScoreEntry[];
  } catch {
    return [];
  }
};

export const saveHighScore = async (entry: HighScoreEntry): Promise<HighScoreEntry[]> => {
  const existing = await loadHighScores();
  const nextScores = [...existing, entry]
    .sort((left, right) => right.score - left.score || left.timeMs - right.timeMs)
    .slice(0, MAX_HIGH_SCORES);

  await AsyncStorage.setItem(STORAGE_KEYS.highScores, JSON.stringify(nextScores));
  return nextScores;
};
