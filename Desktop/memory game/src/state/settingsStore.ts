import { create } from 'zustand';
import { DifficultyId, HighScoreEntry, SettingsState, ThemeId } from '../game/types';
import { loadSettings, saveSettings } from '../services/storage';

interface SettingsStore extends SettingsState {
  isLoaded: boolean;
  highScores: HighScoreEntry[];
  hydrate: () => Promise<void>;
  updateSetting: <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => Promise<void>;
  setHighScores: (scores: HighScoreEntry[]) => void;
  setTheme: (theme: ThemeId) => Promise<void>;
  setDifficulty: (difficulty: DifficultyId) => Promise<void>;
}

const initialState: SettingsState = {
  soundEnabled: true,
  musicEnabled: true,
  hapticsEnabled: true,
  theme: 'fruits',
  difficulty: 'easy',
  onboardingComplete: false,
};

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...initialState,
  isLoaded: false,
  highScores: [],
  hydrate: async () => {
    const settings = await loadSettings();
    set({ ...settings, isLoaded: true });
  },
  updateSetting: async (key, value) => {
    const nextState = { ...get(), [key]: value } as SettingsStore;
    set({ [key]: value } as Pick<SettingsStore, typeof key>);
    await saveSettings({
      soundEnabled: nextState.soundEnabled,
      musicEnabled: nextState.musicEnabled,
      hapticsEnabled: nextState.hapticsEnabled,
      theme: nextState.theme,
      difficulty: nextState.difficulty,
      onboardingComplete: nextState.onboardingComplete,
    });
  },
  setHighScores: (scores) => set({ highScores: scores }),
  setTheme: async (theme) => {
    await get().updateSetting('theme', theme);
  },
  setDifficulty: async (difficulty) => {
    await get().updateSetting('difficulty', difficulty);
  },
}));
