import { describe, expect, it } from 'vitest';
import { parseAction } from '../src/actions';

describe('TCM Ville action input', () => {
  it('allow-lists the fields understood by the game engine', () => {
    expect(parseAction({
      type: 'sow', plot: 3, herbId: 'ginseng', admin: true, qty: 2.9,
    })).toEqual({
      action: {
        type: 'sow', plot: 3, herbId: 'ginseng', formulaId: undefined,
        index: undefined, qty: 2, enabled: undefined,
      },
    });
  });

  it('rejects unknown actions and invalid bodies', () => {
    expect(parseAction(null).error).toBeTruthy();
    expect(parseAction({ type: 'mintGold' }).error).toContain('未知動作');
  });
});
