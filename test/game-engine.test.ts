import { describe, expect, it } from 'vitest';
import { applyGameActions, createGameState } from '../src/game-engine';

const T0 = 1_800_000_000_000;

describe('TCM Ville action batches', () => {
  it('executes actions in order against one farm state', () => {
    const state = createGameState(T0);
    const { results } = applyGameActions(state, [
      { type: 'sow', plot: 0, herbId: 'bo_he' },
      { type: 'water', plot: 0 },
    ], T0);

    expect(results.map((result) => result.ok)).toEqual([true, true]);
    expect(results[1].plot).toBe(0);
  });
});
