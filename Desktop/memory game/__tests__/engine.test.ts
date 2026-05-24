import { buildResults, createSession, resolveMismatch, selectCard, tickSession } from '../src/game/engine';

describe('engine', () => {
  it('consumes one life and keeps playing after a mismatch', () => {
    const session = createSession('easy', 'fruits', () => 0.5);
    const first = selectCard(session, session.deck[0].id).session;
    const differentCard = first.deck.find((card) => card.pairId !== first.deck[0].pairId);
    const mismatch = selectCard(first, differentCard?.id ?? '').session;

    expect(mismatch.status).toBe('playing');
    expect(mismatch.livesRemaining).toBe(2);
    expect(mismatch.pendingMismatchIds).toHaveLength(2);
  });

  it('ends the session after the third mismatch', () => {
    const session = createSession('easy', 'fruits', () => 0.5);

    const firstMismatchFirstFlip = selectCard(session, session.deck[0].id).session;
    const firstMismatchSecondCard = firstMismatchFirstFlip.deck.find((card) => card.pairId !== firstMismatchFirstFlip.deck[0].pairId);
    const afterFirstMismatch = resolveMismatch(selectCard(firstMismatchFirstFlip, firstMismatchSecondCard?.id ?? '').session);

    const secondMismatchFirstFlip = selectCard(afterFirstMismatch, afterFirstMismatch.deck[0].id).session;
    const secondMismatchSecondCard = secondMismatchFirstFlip.deck.find((card) => card.pairId !== secondMismatchFirstFlip.deck[0].pairId);
    const afterSecondMismatch = resolveMismatch(selectCard(secondMismatchFirstFlip, secondMismatchSecondCard?.id ?? '').session);

    const thirdMismatchFirstFlip = selectCard(afterSecondMismatch, afterSecondMismatch.deck[0].id).session;
    const thirdMismatchSecondCard = thirdMismatchFirstFlip.deck.find((card) => card.pairId !== thirdMismatchFirstFlip.deck[0].pairId);
    const afterThirdMismatch = selectCard(thirdMismatchFirstFlip, thirdMismatchSecondCard?.id ?? '').session;

    expect(afterThirdMismatch.status).toBe('lost');
    expect(afterThirdMismatch.livesRemaining).toBe(0);
    expect(buildResults(afterThirdMismatch).outcome).toBe('lost');
  });

  it('marks the session lost when time expires', () => {
    const session = createSession('easy', 'programming', () => 0.5);
    const expired = tickSession(session, session.remainingMs + 1).session;
    expect(expired.status).toBe('lost');
    expect(buildResults(expired).outcome).toBe('lost');
  });
});
