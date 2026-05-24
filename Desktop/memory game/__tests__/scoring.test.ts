import { applyMismatchPenalty, awardMatch, calculateTimeBonus, createScoreState, finalizeScore } from '../src/game/scoring';

describe('scoring', () => {
  it('awards combo points and increments moves', () => {
    const first = awardMatch(createScoreState());
    const second = awardMatch(first);

    expect(first.currentScore).toBeGreaterThan(1000);
    expect(second.currentScore).toBeGreaterThan(first.currentScore);
    expect(second.combo).toBe(2);
    expect(second.moves).toBe(2);
  });

  it('never lets score drop below zero', () => {
    let state = createScoreState();
    for (let index = 0; index < 100; index += 1) {
      state = applyMismatchPenalty(state);
    }
    expect(finalizeScore(state, 'easy', 0)).toBe(0);
  });

  it('grants a larger bonus for more remaining time', () => {
    expect(calculateTimeBonus('medium', 60_000)).toBeGreaterThan(calculateTimeBonus('medium', 10_000));
  });
});
