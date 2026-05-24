import { DifficultyId, GameCard, ThemeId } from './types';
import { DIFFICULTY_CONFIGS, THEMES } from '../utils/constants';
import { shuffleArray } from '../utils/rng';

export const createDeck = (theme: ThemeId, difficulty: DifficultyId, random = Math.random, glowingPairIndex: number | null = null): GameCard[] => {
  const config = DIFFICULTY_CONFIGS[difficulty];
  const themeDefinition = THEMES[theme];
  const selectedSymbols = themeDefinition.symbols.slice(0, config.pairs);
  const cards = selectedSymbols.flatMap((label, index) => {
    const pairId = `${theme}-${label}-${index}`;
    const isGlowing = glowingPairIndex === index;
    return [0, 1].map((copyIndex) => ({
      id: `${pairId}-${copyIndex}`,
      pairId,
      label,
      isFaceUp: false,
      isMatched: false,
      isGlowing,
    }));
  });

  return shuffleArray(cards, random);
};

export const isMatch = (cards: GameCard[], cardIds: string[]): boolean => {
  if (cardIds.length !== 2) {
    return false;
  }

  const selected = cards.filter((card) => cardIds.includes(card.id));
  return selected.length === 2 && selected[0].pairId === selected[1].pairId;
};

export const revealCards = (cards: GameCard[], ids: string[]): GameCard[] =>
  cards.map((card) => (ids.includes(card.id) ? { ...card, isFaceUp: true } : card));

export const hideCards = (cards: GameCard[], ids: string[]): GameCard[] =>
  cards.map((card) =>
    ids.includes(card.id) ? { ...card, isFaceUp: false } : card,
  );

export const markMatched = (cards: GameCard[], ids: string[]): GameCard[] =>
  cards.map((card) =>
    ids.includes(card.id) ? { ...card, isFaceUp: true, isMatched: true } : card,
  );
