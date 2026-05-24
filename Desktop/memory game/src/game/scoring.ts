import { DifficultyId, ScoreState } from './types';
import { BASE_SCORE, COMBO_STEP, DIFFICULTY_CONFIGS, MATCH_POINTS, MISMATCH_PENALTY, QUICK_FINISH_BONUS } from '../utils/constants';

export const createScoreState = (): ScoreState => ({
  baseScore: BASE_SCORE,
  currentScore: BASE_SCORE,
  combo: 0,
  moves: 0,
  matchedPairs: 0,
  mismatchCount: 0,
});

export const awardMatch = (score: ScoreState): ScoreState => {
  const nextCombo = score.combo + 1;
  const nextScore = score.currentScore + MATCH_POINTS + Math.max(0, nextCombo - 1) * COMBO_STEP;
  return {
    ...score,
    combo: nextCombo,
    currentScore: nextScore,
    moves: score.moves + 1,
    matchedPairs: score.matchedPairs + 1,
  };
};

export const applyMismatchPenalty = (score: ScoreState): ScoreState => ({
  ...score,
  combo: 0,
  currentScore: Math.max(0, score.currentScore - MISMATCH_PENALTY),
  moves: score.moves + 1,
  mismatchCount: score.mismatchCount + 1,
});

export const calculateTimeBonus = (difficulty: DifficultyId, remainingMs: number): number => {
  const config = DIFFICULTY_CONFIGS[difficulty];
  const ratio = Math.max(0, remainingMs) / config.timeLimitMs;
  return Math.round(ratio * QUICK_FINISH_BONUS);
};

export const finalizeScore = (score: ScoreState, difficulty: DifficultyId, remainingMs: number): number => {
  return Math.max(0, score.currentScore + calculateTimeBonus(difficulty, remainingMs));
};
