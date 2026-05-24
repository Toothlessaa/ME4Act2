import { useCallback } from 'react';
import { saveHighScore } from '../services/storage';
import { useGameStore } from '../state/gameStore';
import { useSettingsStore } from '../state/settingsStore';

export const useHighScore = () => {
  const results = useGameStore((state) => state.results);
  const setHighScores = useSettingsStore((state) => state.setHighScores);

  const syncScores = useCallback(async () => {
    if (!results) {
      return;
    }

    const nextScores = await saveHighScore({
      id: `${Date.now()}-${results.finalScore}`,
      score: results.finalScore,
      timeMs: results.timeMs,
      moves: results.moves,
      difficulty: results.difficulty,
      theme: results.theme,
      date: new Date().toISOString(),
      outcome: results.outcome,
    });

    setHighScores(nextScores);
  }, [results, setHighScores]);

  return { syncScores };
};
