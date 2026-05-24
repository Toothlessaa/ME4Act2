import { createDeck, isMatch } from '../src/game/cards';
import { DIFFICULTY_CONFIGS, THEMES } from '../src/utils/constants';

describe('cards', () => {
  it('creates exactly two cards per pair', () => {
    const deck = createDeck('fruits', 'easy', () => 0.5);
    const pairCounts = deck.reduce<Record<string, number>>((accumulator, card) => {
      accumulator[card.pairId] = (accumulator[card.pairId] ?? 0) + 1;
      return accumulator;
    }, {});

    expect(deck).toHaveLength(12);
    expect(Object.values(pairCounts).every((count) => count === 2)).toBe(true);
  });

  it('uses configured tile counts for each difficulty', () => {
    const easyDeck = createDeck('fruits', 'easy', () => 0.5);
    const mediumDeck = createDeck('animals', 'medium', () => 0.5);
    const hardDeck = createDeck('programming', 'hard', () => 0.5);

    expect(easyDeck).toHaveLength(DIFFICULTY_CONFIGS.easy.pairs * 2);
    expect(mediumDeck).toHaveLength(DIFFICULTY_CONFIGS.medium.pairs * 2);
    expect(hardDeck).toHaveLength(DIFFICULTY_CONFIGS.hard.pairs * 2);
  });

  it('builds decks from theme icon symbols', () => {
    const deck = createDeck('fruits', 'easy', () => 0.5);
    const symbolSet = new Set(THEMES.fruits.symbols);

    expect(deck.every((card) => symbolSet.has(card.label))).toBe(true);
  });

  it('correctly checks for matches', () => {
    const deck = createDeck('animals', 'easy', () => 0.5);
    const firstPair = deck.find((card) => card.pairId === deck[0].pairId);
    const pairCards = deck.filter((card) => card.pairId === firstPair?.pairId);
    expect(isMatch(deck, pairCards.map((card) => card.id))).toBe(true);
    expect(isMatch(deck, [deck[0].id, deck.find((card) => card.pairId !== deck[0].pairId)?.id ?? ''])).toBe(false);
  });
});
