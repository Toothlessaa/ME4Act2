import { DifficultyConfig, ThemeDefinition } from '../game/types';

export const STORAGE_KEYS = {
  settings: 'memory-match-arena/settings',
  highScores: 'memory-match-arena/high-scores',
} as const;

export const DIFFICULTY_CONFIGS: Record<string, DifficultyConfig> = {
  easy: { id: 'easy', label: 'Easy', columns: 4, rows: 3, pairs: 6, timeLimitMs: 90_000 },
  medium: { id: 'medium', label: 'Medium', columns: 4, rows: 4, pairs: 8, timeLimitMs: 120_000 },
  hard: { id: 'hard', label: 'Hard', columns: 5, rows: 4, pairs: 10, timeLimitMs: 150_000 },
};

export const THEMES: Record<string, ThemeDefinition> = {
  fruits: {
    id: 'fruits',
    name: 'Fruits',
    description: 'Fresh colors with fruit icon tiles.',
    accent: '#ff8c42',
    cardFront: '#fff8ed',
    cardBack: '#ff8c42',
    boardGradient: ['#1a103d', '#341d74', '#ff8c42'],
    symbols: ['🍎', '🍌', '🍒', '🍇', '🥝', '🍋', '🥭', '🍑', '🍐', '🍓'],
  },
  animals: {
    id: 'animals',
    name: 'Animals',
    description: 'Playful deck with animal icon tiles.',
    accent: '#56c271',
    cardFront: '#eefbf0',
    cardBack: '#2f8f4e',
    boardGradient: ['#10281f', '#214d39', '#56c271'],
    symbols: ['🦁', '🐯', '🐼', '🐨', '🦦', '🦊', '🐳', '🦅', '🐸', '🐺'],
  },
  programming: {
    id: 'programming',
    name: 'Programming',
    description: 'Code-themed icon tiles for dev mode.',
    accent: '#4cb6ff',
    cardFront: '#eef7ff',
    cardBack: '#2075d6',
    boardGradient: ['#0a1428', '#143766', '#4cb6ff'],
    symbols: ['💻', '🖥️', '⌨️', '🧠', '🔧', '🗃️', '🔐', '🌐', '🐞', '⚙️'],
  },
};

export const MATCH_DELAY_MS = 900;
export const PREVIEW_DELAY_MS = 3200;
export const INITIAL_LIVES = 5;
export const MAX_LIVES = 5;
export const MAX_HIGH_SCORES = 10;
export const BASE_SCORE = 1000;
export const MATCH_POINTS = 120;
export const MISMATCH_PENALTY = 25;
export const COMBO_STEP = 35;
export const QUICK_FINISH_BONUS = 250;
