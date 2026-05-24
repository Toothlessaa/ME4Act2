import { createDeck, hideCards, isMatch, markMatched, revealCards } from './cards';
import { createScoreState, awardMatch, applyMismatchPenalty, finalizeScore } from './scoring';
import { DifficultyId, EngineResult, GameResults, GameSession, LastOutcome, ThemeId } from './types';
import { DIFFICULTY_CONFIGS, INITIAL_LIVES, MAX_LIVES } from '../utils/constants';

const shouldSpawnGlowing = (round: number): boolean => round % 5 === 0;

const pickGlowingPairIndex = (difficulty: DifficultyId, random: () => number): number => {
  const config = DIFFICULTY_CONFIGS[difficulty];
  return Math.floor(random() * config.pairs);
};

export const createSession = (difficulty: DifficultyId, theme: ThemeId, random = Math.random): GameSession => {
  const config = DIFFICULTY_CONFIGS[difficulty];
  const round = 1;
  const glowingPairIndex = shouldSpawnGlowing(round) ? pickGlowingPairIndex(difficulty, random) : null;
  return {
    deck: createDeck(theme, difficulty, random, glowingPairIndex),
    flippedIds: [],
    matchedPairIds: [],
    pendingMismatchIds: [],
    livesRemaining: INITIAL_LIVES,
    status: 'playing',
    difficulty,
    theme,
    score: createScoreState(),
    elapsedMs: 0,
    remainingMs: config.timeLimitMs,
    round,
  };
};

export const startNextRound = (session: GameSession, random = Math.random): GameSession => {
  const nextRound = session.round + 1;
  const glowingPairIndex = shouldSpawnGlowing(nextRound) ? pickGlowingPairIndex(session.difficulty, random) : null;
  return {
    ...session,
    deck: createDeck(session.theme, session.difficulty, random, glowingPairIndex),
    flippedIds: [],
    matchedPairIds: [],
    pendingMismatchIds: [],
    status: 'paused',
    round: nextRound,
    score: {
      ...session.score,
      combo: 0,
    },
  };
};

export const revealAllCards = (session: GameSession): GameSession => ({
  ...session,
  deck: revealCards(
    session.deck,
    session.deck.filter((card) => !card.isMatched).map((card) => card.id),
  ),
});

export const hideUnmatchedCards = (session: GameSession): GameSession => ({
  ...session,
  deck: hideCards(
    session.deck,
    session.deck.filter((card) => !card.isMatched).map((card) => card.id),
  ),
  flippedIds: [],
  pendingMismatchIds: [],
});

const withOutcome = (session: GameSession, outcome: LastOutcome): EngineResult => ({ session, outcome });

export const selectCard = (session: GameSession, cardId: string): EngineResult => {
  if (session.status !== 'playing' || session.pendingMismatchIds.length > 0 || session.flippedIds.length === 2) {
    return withOutcome(session, 'idle');
  }

  const target = session.deck.find((card) => card.id === cardId);
  if (!target || target.isFaceUp || target.isMatched) {
    return withOutcome(session, 'idle');
  }

  const nextFlippedIds = [...session.flippedIds, cardId];
  const revealedDeck = revealCards(session.deck, [cardId]);

  if (nextFlippedIds.length < 2) {
    return withOutcome({ ...session, deck: revealedDeck, flippedIds: nextFlippedIds }, 'flipped');
  }

  if (isMatch(revealedDeck, nextFlippedIds)) {
    const matchedDeck = markMatched(revealedDeck, nextFlippedIds);
    const matchedPairIds = [...session.matchedPairIds, matchedDeck.find((card) => card.id === cardId)?.pairId ?? ''];
    const score = awardMatch(session.score);
    const hasWon = matchedPairIds.filter(Boolean).length === DIFFICULTY_CONFIGS[session.difficulty].pairs;
    const matchedCards = matchedDeck.filter((card) => nextFlippedIds.includes(card.id));
    const matchedGlowing = matchedCards.length === 2 && matchedCards.every((card) => card.isGlowing);
    const nextLivesRemaining = matchedGlowing ? Math.min(MAX_LIVES, session.livesRemaining + 1) : session.livesRemaining;
    const nextSession: GameSession = {
      ...session,
      deck: matchedDeck,
      flippedIds: [],
      matchedPairIds: matchedPairIds.filter(Boolean),
      score,
      livesRemaining: nextLivesRemaining,
      status: hasWon ? 'won' : session.status,
    };
    return withOutcome(nextSession, hasWon ? 'won' : 'match');
  }

  const nextLivesRemaining = Math.max(0, session.livesRemaining - 1);
  const isOutOfLives = nextLivesRemaining === 0;

  return withOutcome(
    {
      ...session,
      deck: revealedDeck,
      flippedIds: nextFlippedIds,
      pendingMismatchIds: nextFlippedIds,
      livesRemaining: nextLivesRemaining,
      status: isOutOfLives ? 'lost' : session.status,
      score: applyMismatchPenalty(session.score),
    },
    'mismatch',
  );
};

export const resolveMismatch = (session: GameSession): GameSession => {
  if (session.pendingMismatchIds.length === 0) {
    return session;
  }

  return {
    ...session,
    deck: hideCards(session.deck, session.pendingMismatchIds),
    flippedIds: [],
    pendingMismatchIds: [],
  };
};

export const tickSession = (session: GameSession, deltaMs: number): EngineResult => {
  if (session.status !== 'playing') {
    return withOutcome(session, 'idle');
  }

  const remainingMs = Math.max(0, session.remainingMs - deltaMs);
  const elapsedMs = session.elapsedMs + deltaMs;
  if (remainingMs === 0) {
    return withOutcome({ ...session, remainingMs, elapsedMs, status: 'lost' }, 'lost');
  }

  return withOutcome({ ...session, remainingMs, elapsedMs }, 'idle');
};

export const pauseSession = (session: GameSession): GameSession =>
  session.status === 'playing' ? { ...session, status: 'paused' } : session;

export const resumeSession = (session: GameSession): GameSession =>
  session.status === 'paused' ? { ...session, status: 'playing' } : session;

export const buildResults = (session: GameSession): GameResults => ({
  finalScore: finalizeScore(session.score, session.difficulty, session.remainingMs),
  timeMs: session.elapsedMs,
  moves: session.score.moves,
  difficulty: session.difficulty,
  theme: session.theme,
  outcome: 'lost',
});
