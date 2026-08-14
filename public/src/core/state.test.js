import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACTION_BATCH_INTERVAL_MS, AUTO_SEED_LEVEL, RemoteGame, xpForLevel } from './state.js';
import { apply, createState } from '../../shared/engine.js';

const transport = vi.hoisted(() => ({
  fetchState: vi.fn(),
  sendActions: vi.fn(),
  resetFarm: vi.fn(),
}));

vi.mock('./net.js', () => ({
  ...transport,
  serverNow: () => Date.now(),
}));

const T0 = 1_800_000_000_000;
const SECOND = 1000;

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('RemoteGame plot notifications', () => {
  it('announces each transition to watering and harvesting exactly once', () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);

    const state = createState(T0);
    apply(state, { type: 'sow', plot: 0, herbId: 'bo_he' }, T0);
    apply(state, { type: 'water', plot: 0 }, T0);

    const game = new RemoteGame({ state, playerId: 'player' });
    const needsWater = [];
    const ready = [];
    game.bus.on('plot-needs-water', (plot) => needsWater.push(plot.i));
    game.bus.on('plot-ready', (plot) => ready.push(plot.i));

    vi.setSystemTime(T0 + 12 * SECOND);
    game.tick();
    game.tick();
    expect(needsWater).toEqual([0]);
    expect(ready).toEqual([]);

    apply(game.data, { type: 'water', plot: 0 }, T0 + 12 * SECOND);
    vi.setSystemTime(T0 + 24 * SECOND);
    game.lastRefresh = Date.now();
    game.tick();
    game.tick();
    expect(needsWater).toEqual([0]);
    expect(ready).toEqual([0]);
  });
});

describe('RemoteGame action batching', () => {
  it('sends immediately once, then waits 30 seconds before the next batch', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);

    const state = createState(T0);
    const serverState = JSON.parse(JSON.stringify(state));
    const sentAt = [];
    transport.sendActions.mockImplementation(async (actions) => {
      sentAt.push(Date.now());
      const results = actions.map((action) => apply(serverState, action, Date.now()));
      return {
        state: JSON.parse(JSON.stringify(serverState)),
        results,
        serverNow: Date.now(),
      };
    });

    const game = new RemoteGame({ state, playerId: 'player' });
    expect(game.sow(0, 'bo_he').ok).toBe(true);
    await vi.runOnlyPendingTimersAsync();
    expect(sentAt).toEqual([T0]);

    expect(game.waterPlot(0).ok).toBe(true);
    expect(transport.sendActions).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(ACTION_BATCH_INTERVAL_MS - 1);
    expect(transport.sendActions).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(transport.sendActions).toHaveBeenCalledTimes(2);
    expect(sentAt).toEqual([T0, T0 + ACTION_BATCH_INTERVAL_MS]);
    expect(transport.sendActions.mock.calls[1][0]).toEqual([
      { type: 'water', plot: 0 },
    ]);
  });
});

describe('RemoteGame seeding plan', () => {
  it('predicts the plan and the loop, then agrees with the server', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);

    const state = createState(T0);
    state.xp = xpForLevel(AUTO_SEED_LEVEL);
    const serverState = JSON.parse(JSON.stringify(state));
    transport.sendActions.mockImplementation(async (actions) => {
      // Apply first, snapshot second — the reply carries the state the batch
      // produced, not the one it arrived at.
      const results = actions.map((action) => apply(serverState, action, Date.now()));
      return {
        state: JSON.parse(JSON.stringify(serverState)),
        results,
        serverNow: Date.now(),
      };
    });

    const game = new RemoteGame({ state, playerId: 'player' });
    expect(game.setSeedPlan(['bo_he', 'ju_hua']).ok).toBe(true);
    expect(game.seedPlan).toEqual(['bo_he', 'ju_hua']);

    // Sowing takes the head of the queue and sends it to the back.
    expect(game.autoSeedNext().herbId).toBe('bo_he');
    expect(game.seedPlan).toEqual(['ju_hua', 'bo_he']);

    // The prediction is only that until the authoritative reply lands on it.
    await vi.runOnlyPendingTimersAsync();
    expect(serverState.seedPlan).toEqual(['ju_hua', 'bo_he']);
    expect(game.seedPlan).toEqual(['ju_hua', 'bo_he']);
    expect(game.plots[0].herbId).toBe('bo_he');
  });
});
