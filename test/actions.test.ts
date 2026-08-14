import { describe, expect, it } from 'vitest';
import { MAX_ACTIONS_PER_BATCH, MAX_SEED_PLAN, parseAction, parseActions } from '../src/actions';

describe('TCM Ville action input', () => {
  it('allow-lists the fields understood by the game engine', () => {
    expect(parseAction({
      type: 'sow', plot: 3, herbId: 'ginseng', admin: true, qty: 2.9,
    })).toEqual({
      action: {
        type: 'sow', plot: 3, herbId: 'ginseng', formulaId: undefined,
        index: undefined, qty: 2, enabled: undefined, plan: undefined,
      },
    });
  });

  it('keeps a seeding plan to strings, and to a hundred of them', () => {
    expect(parseAction({
      type: 'setSeedPlan', plan: ['bo_he', 7, null, 'ju_hua'],
    }).action?.plan).toEqual(['bo_he', 'ju_hua']);

    expect(parseAction({
      type: 'setSeedPlan',
      plan: Array.from({ length: MAX_SEED_PLAN + 25 }, () => 'bo_he'),
    }).action?.plan).toHaveLength(MAX_SEED_PLAN);

    expect(parseAction({ type: 'setSeedPlan', plan: 'bo_he' }).action?.plan).toBeUndefined();
  });

  it('rejects unknown actions and invalid bodies', () => {
    expect(parseAction(null).error).toBeTruthy();
    expect(parseAction({ type: 'mintGold' }).error).toContain('未知動作');
  });

  it('normalises an ordered batch and keeps the single-action form compatible', () => {
    expect(parseActions({
      actions: [
        { type: 'water', plot: 3 },
        { type: 'sellHerb', herbId: 'ginseng', qty: 2.9 },
      ],
    })).toEqual({
      actions: [
        {
          type: 'water', plot: 3, herbId: undefined, formulaId: undefined,
          index: undefined, qty: undefined, enabled: undefined, plan: undefined,
        },
        {
          type: 'sellHerb', plot: undefined, herbId: 'ginseng', formulaId: undefined,
          index: undefined, qty: 2, enabled: undefined, plan: undefined,
        },
      ],
    });

    expect(parseActions({ type: 'water', plot: 3 }).actions).toHaveLength(1);
  });

  it('rejects empty and oversized batches before touching the game state', () => {
    expect(parseActions({ actions: [] }).error).toContain('至少');
    expect(parseActions({
      actions: Array.from({ length: MAX_ACTIONS_PER_BATCH + 1 }, () => ({ type: 'water' })),
    }).error).toContain(`${MAX_ACTIONS_PER_BATCH}`);
  });
});
