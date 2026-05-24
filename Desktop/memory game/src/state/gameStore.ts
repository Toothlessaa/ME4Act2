import { create } from 'zustand';
import * as Haptics from 'expo-haptics';
import { buildResults, createSession, hideUnmatchedCards, pauseSession, resolveMismatch, resumeSession, revealAllCards, selectCard, startNextRound, tickSession } from '../game/engine';
import { GameResults, GameSession, GameStatus, LastOutcome } from '../game/types';
import { useSettingsStore } from './settingsStore';

interface GameStore {
  session: GameSession | null;
  status: GameStatus;
  lastOutcome: LastOutcome;
  pauseVisible: boolean;
  previewActive: boolean;
  results: GameResults | null;
  startGame: () => void;
  restartGame: () => void;
  flipCard: (cardId: string) => Promise<void>;
  resolvePendingMismatch: () => void;
  pauseGame: () => void;
  resumeGame: () => void;
  finishPreview: () => void;
  tick: (deltaMs: number) => void;
  showPause: (visible: boolean) => void;
  clearOutcome: () => void;
}

const runHaptic = async (style: Haptics.NotificationFeedbackType) => {
  if (!useSettingsStore.getState().hapticsEnabled) {
    return;
  }

  await Haptics.notificationAsync(style);
};

const createNewSession = () => {
  const settings = useSettingsStore.getState();
  return createSession(settings.difficulty, settings.theme);
};

export const useGameStore = create<GameStore>((set, get) => ({
  session: null,
  status: 'idle',
  lastOutcome: 'idle',
  pauseVisible: false,
  previewActive: false,
  results: null,
  startGame: () => {
    const session = revealAllCards(createNewSession());
    set({ session: { ...session, status: 'paused' }, status: 'paused', lastOutcome: 'idle', pauseVisible: false, previewActive: true, results: null });
  },
  restartGame: () => {
    const session = revealAllCards(createNewSession());
    set({ session: { ...session, status: 'paused' }, status: 'paused', lastOutcome: 'idle', pauseVisible: false, previewActive: true, results: null });
  },
  flipCard: async (cardId) => {
    const current = get().session;
    if (!current) {
      return;
    }

    const result = selectCard(current, cardId);
    const isLoss = result.session.status === 'lost';

    if (result.outcome === 'won') {
      const nextRound = revealAllCards(startNextRound(result.session));
      set({
        session: nextRound,
        status: nextRound.status,
        lastOutcome: 'won',
        pauseVisible: false,
        previewActive: true,
        results: null,
      });
    } else if (isLoss) {
      const revealed = revealAllCards(result.session);
      set({
        session: revealed,
        status: revealed.status,
        lastOutcome: result.outcome,
        results: buildResults(result.session),
      });
    } else {
      set({
        session: result.session,
        status: result.session.status,
        lastOutcome: result.outcome,
        results: null,
      });
    }

    if (result.outcome === 'match') {
      await runHaptic(Haptics.NotificationFeedbackType.Success);
    } else if (result.outcome === 'mismatch') {
      await runHaptic(Haptics.NotificationFeedbackType.Warning);
    } else if (result.outcome === 'won') {
      await runHaptic(Haptics.NotificationFeedbackType.Success);
    }
  },
  resolvePendingMismatch: () => {
    const current = get().session;
    if (!current) {
      return;
    }
    const session = resolveMismatch(current);
    set({ session, status: session.status, lastOutcome: 'idle' });
  },
  pauseGame: () => {
    const current = get().session;
    if (!current || get().previewActive || current.status !== 'playing') {
      return;
    }
    const session = pauseSession(current);
    set({ session, status: session.status, pauseVisible: true });
  },
  resumeGame: () => {
    const current = get().session;
    if (!current || get().previewActive) {
      return;
    }
    const session = resumeSession(current);
    set({ session, status: session.status, pauseVisible: false });
  },
  finishPreview: () => {
    const current = get().session;
    if (!current || !get().previewActive) {
      return;
    }

    const session = hideUnmatchedCards({ ...current, status: 'playing' });
    set({ session, status: 'playing', previewActive: false, pauseVisible: false });
  },
  tick: (deltaMs) => {
    const current = get().session;
    if (!current) {
      return;
    }
    const result = tickSession(current, deltaMs);
    if (result.session.status === 'lost') {
      const revealed = revealAllCards(result.session);
      const results = buildResults(result.session);
      set({ session: revealed, status: revealed.status, lastOutcome: result.outcome, results });
      return;
    }
    set({ session: result.session, status: result.session.status, lastOutcome: result.outcome, results: get().results });
  },
  showPause: (visible) => set({ pauseVisible: visible }),
  clearOutcome: () => set({ lastOutcome: 'idle' }),
}));
