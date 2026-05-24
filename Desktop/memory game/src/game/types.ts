export type ThemeId = 'fruits' | 'animals' | 'programming';
export type DifficultyId = 'easy' | 'medium' | 'hard';
export type GameStatus = 'idle' | 'playing' | 'paused' | 'won' | 'lost';
export type AppScreen = 'loading' | 'onboarding' | 'menu' | 'game' | 'settings' | 'howToPlay' | 'credits' | 'highScores' | 'gameOver';
export type SoundEffect = 'flip' | 'match' | 'wrong' | 'win' | 'music';
export type LastOutcome = 'idle' | 'flipped' | 'match' | 'mismatch' | 'won' | 'lost';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  columns: number;
  rows: number;
  pairs: number;
  timeLimitMs: number;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  accent: string;
  cardFront: string;
  cardBack: string;
  boardGradient: [string, string, string];
  symbols: string[];
}

export interface GameCard {
  id: string;
  pairId: string;
  label: string;
  isFaceUp: boolean;
  isMatched: boolean;
  isGlowing: boolean;
}

export interface ScoreState {
  baseScore: number;
  currentScore: number;
  combo: number;
  moves: number;
  matchedPairs: number;
  mismatchCount: number;
}

export interface GameSession {
  deck: GameCard[];
  flippedIds: string[];
  matchedPairIds: string[];
  pendingMismatchIds: string[];
  livesRemaining: number;
  status: GameStatus;
  difficulty: DifficultyId;
  theme: ThemeId;
  score: ScoreState;
  elapsedMs: number;
  remainingMs: number;
  round: number;
}

export interface HighScoreEntry {
  id: string;
  score: number;
  timeMs: number;
  moves: number;
  difficulty: DifficultyId;
  theme: ThemeId;
  date: string;
  outcome: 'won' | 'lost';
}

export interface GameResults {
  finalScore: number;
  timeMs: number;
  moves: number;
  difficulty: DifficultyId;
  theme: ThemeId;
  outcome: 'won' | 'lost';
}

export interface EngineResult {
  session: GameSession;
  outcome: LastOutcome;
}

export interface SettingsState {
  soundEnabled: boolean;
  musicEnabled: boolean;
  hapticsEnabled: boolean;
  theme: ThemeId;
  difficulty: DifficultyId;
  onboardingComplete: boolean;
}
