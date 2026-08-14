// The engine is the only thing in this project that a player can't see going
// wrong until their money is missing, so it gets the tests.
//
// Everything takes an explicit `now`, which means time travel is just arithmetic
// — no fake timers, no waiting.

import { describe, expect, it } from 'vitest';
import { advance, apply, createState, migrate, settle } from './engine.js';
import {
  EMPTY, GROWING, READY, WILD,
  AUTO_BREW_LEVEL, AUTO_HARVEST_LEVEL, AUTO_SEED_LEVEL, AUTO_SELL_MEDICINE_LEVEL,
  AUTO_SELL_MEDICINE_RATE, AUTO_WATER_LEVEL,
  MAX_LEVEL, MAX_SEED_PLAN, WELL_TIERS,
  brewCapacity, levelFromXp, levelOf, needs, waterMax, xpForLevel,
} from './rules.js';
import { FORMULA_BY_ID } from './data/formulas.js';
import { herb } from './data/herbs.js';

const T0 = 1_800_000_000_000;      // a fixed, arbitrary epoch
const sec = (n) => n * 1000;
const min = (n) => n * 60_000;

const fresh = (over = {}) => Object.assign(createState(T0), over);
const boHe = herb('bo_he');        // 24s over 2 waterings → 12s per segment

/** Sow and fully grow one bed, returning the state at the moment it ripens. */
function growOne(state, plot = 0, herbId = 'bo_he', from = T0) {
  const h = herb(herbId);
  const segMs = sec(h.growSec / h.growWaters);
  let t = from;
  expect(apply(state, { type: 'sow', plot, herbId }, t).ok).toBe(true);
  for (let i = 0; i < h.growWaters; i += 1) {
    expect(apply(state, { type: 'water', plot }, t).ok).toBe(true);
    t += segMs;
    advance(state, t);
  }
  return t;
}

describe('advance — well refill', () => {
  it('adds one bucket per regen interval and no more', () => {
    const s = fresh({ water: 0, waterAt: T0 });
    const regen = WELL_TIERS[0].regenSec;

    advance(s, T0 + sec(regen) - 1);
    expect(s.water).toBe(0);

    advance(s, T0 + sec(regen));
    expect(s.water).toBe(1);

    advance(s, T0 + sec(regen * 5.5));
    expect(s.water).toBe(5);
  });

  it('carries the remainder instead of losing it to frequent polling', () => {
    const regen = WELL_TIERS[0].regenSec;
    const often = fresh({ water: 0, waterAt: T0 });
    const once = fresh({ water: 0, waterAt: T0 });

    // Poll every second for a minute versus a single jump.
    for (let i = 1; i <= 60; i += 1) advance(often, T0 + sec(i));
    advance(once, T0 + sec(60));

    expect(often.water).toBe(Math.floor(60 / regen));
    expect(often.water).toBe(once.water);
  });

  it('caps at the current tier and never overflows while idle', () => {
    const s = fresh({ water: 0, waterAt: T0 });
    advance(s, T0 + min(60));
    expect(s.water).toBe(waterMax(s));
    advance(s, T0 + min(600));
    expect(s.water).toBe(waterMax(s));
  });

  it('clamps water down when a stored save exceeds its tier', () => {
    const s = migrate({ ...createState(T0), wellLevel: 1, water: 9999 }, T0);
    expect(s.water).toBe(WELL_TIERS[0].max);
  });
});

describe('advance — growth by delta time', () => {
  it('ripens a bed that finished while the player was away', () => {
    const s = fresh();
    apply(s, { type: 'sow', plot: 0, herbId: 'bo_he' }, T0);
    apply(s, { type: 'water', plot: 0 }, T0);
    apply(s, { type: 'water', plot: 0 }, T0 + sec(12));   // second and last watering

    expect(s.plots[0].state).toBe(GROWING);
    advance(s, T0 + min(60));                            // come back an hour later
    expect(s.plots[0].state).toBe(READY);
  });

  it('stops at the next watering rather than growing on its own', () => {
    const s = fresh();
    apply(s, { type: 'sow', plot: 0, herbId: 'bo_he' }, T0);
    apply(s, { type: 'water', plot: 0 }, T0);             // 1 of 2

    advance(s, T0 + min(60 * 24));                        // a day away
    expect(s.plots[0].state).toBe(GROWING);
    expect(needs(s.plots[0])).toBe('water');              // still waiting on you
    expect(s.plots[0].watered).toBe(1);
  });

  it('is idempotent — advancing twice to the same instant changes nothing', () => {
    const s = fresh();
    growOne(s);
    advance(s, T0 + min(30));
    const once = structuredClone(s);
    advance(s, T0 + min(30));
    expect(s).toEqual(once);
  });

  it('never rewinds when handed a clock behind the state', () => {
    const s = fresh();
    advance(s, T0 + min(10));
    const before = structuredClone(s);
    advance(s, T0 - min(10));
    expect(s.tickAt).toBe(before.tickAt);
    expect(s.water).toBe(before.water);
  });

  it('reaches the same place in one jump as in many small steps', () => {
    const jump = fresh();
    const steps = fresh();
    growOne(jump);
    growOne(steps);

    advance(jump, T0 + min(45));
    for (let i = 1; i <= 45; i += 1) advance(steps, T0 + min(i));

    expect(steps.water).toBe(jump.water);
    expect(steps.plots.map((p) => p.state)).toEqual(jump.plots.map((p) => p.state));
  });
});

describe('actions', () => {
  it('charges for clearing and refuses when the purse is short', () => {
    const s = fresh({ gold: 30 });
    expect(s.plots[24].state).toBe(WILD);
    expect(apply(s, { type: 'clear', plot: 24 }, T0).ok).toBe(true);
    expect(s.gold).toBe(5);
    expect(s.plots[24].state).toBe(EMPTY);

    const second = apply(s, { type: 'clear', plot: 23 }, T0);
    expect(second.ok).toBe(false);
    expect(s.gold).toBe(5);
  });

  it('will not sow a herb above the player level', () => {
    const s = fresh({ gold: 99999 });
    const r = apply(s, { type: 'sow', plot: 0, herbId: 'ren_shen' }, T0);
    expect(r.ok).toBe(false);
    expect(s.gold).toBe(99999);
  });

  it('sowAll stops when the gold runs out, not when the beds do', () => {
    const s = fresh({ gold: boHe.seed * 3 + 1 });
    const r = apply(s, { type: 'sowAll', herbId: 'bo_he' }, T0);
    expect(r.ok).toBe(true);
    expect(r.plots).toHaveLength(3);
    expect(s.gold).toBe(1);
  });

  it('spends exactly one bucket per watering and refuses a dry well', () => {
    const s = fresh({ water: 1 });
    apply(s, { type: 'sow', plot: 0, herbId: 'bo_he' }, T0);
    apply(s, { type: 'sow', plot: 1, herbId: 'bo_he' }, T0);

    expect(apply(s, { type: 'water', plot: 0 }, T0).ok).toBe(true);
    expect(s.water).toBe(0);
    expect(apply(s, { type: 'water', plot: 1 }, T0).ok).toBe(false);
  });

  it('pays out yield and XP on harvest', () => {
    const s = fresh();
    const t = growOne(s);
    expect(s.plots[0].state).toBe(READY);

    const r = apply(s, { type: 'harvest', plot: 0 }, t);
    expect(r.ok).toBe(true);
    expect(s.inventory.bo_he).toBe(boHe.yield);
    expect(s.xp).toBe(boHe.xp);
    expect(s.plots[0].state).toBe(EMPTY);
    expect(s.seen.bo_he).toBe(true);
  });

  it('rejects an unknown action without touching the state', () => {
    const s = fresh();
    const before = structuredClone(s);
    const r = apply(s, { type: 'giveMeGold', amount: 1e9 }, T0);
    expect(r.ok).toBe(false);
    expect(r.unknownAction).toBe(true);
    expect(s).toEqual(before);
  });

  it('cannot sell stock that is not there', () => {
    const s = fresh();
    expect(apply(s, { type: 'sellHerb', herbId: 'bo_he', qty: 99 }, T0).ok).toBe(false);
    expect(s.gold).toBe(120);
  });

  it('sells no more than what is held, even when asked for more', () => {
    const s = fresh({ inventory: { bo_he: 2 } });
    const r = apply(s, { type: 'sellHerb', herbId: 'bo_he', qty: 99 }, T0);
    expect(r.ok).toBe(true);
    expect(r.gain).toBe(2 * boHe.price);
    expect(s.inventory.bo_he).toBeUndefined();
  });
});

describe('水井 well upgrades', () => {
  it('is gated on both level and gold', () => {
    const poor = fresh({ xp: xpForLevel(3) });
    expect(apply(poor, { type: 'upgradeWell' }, T0).ok).toBe(false);

    const low = fresh({ gold: 99999 });
    expect(levelOf(low)).toBe(1);
    expect(apply(low, { type: 'upgradeWell' }, T0).ok).toBe(false);
  });

  it('raises capacity and fills the well when bought', () => {
    const s = fresh({ gold: 1000, xp: xpForLevel(3) });
    const r = apply(s, { type: 'upgradeWell' }, T0);
    expect(r.ok).toBe(true);
    expect(s.wellLevel).toBe(2);
    expect(s.gold).toBe(1000 - WELL_TIERS[1].cost);
    expect(s.water).toBe(WELL_TIERS[1].max);
  });

  it('refills faster at a higher tier', () => {
    const base = fresh({ water: 0, waterAt: T0 });
    const deep = fresh({ water: 0, waterAt: T0, wellLevel: 5 });
    advance(base, T0 + min(5));
    advance(deep, T0 + min(5));
    expect(deep.water).toBeGreaterThan(base.water);
  });
});

describe('炮製 brewing', () => {
  const juHuaCha = FORMULA_BY_ID.ju_hua_cha;

  it('consumes ingredients up front and yields the medicine on collection', () => {
    const s = fresh({ inventory: { ju_hua: 3 } });
    expect(apply(s, { type: 'startBrew', formulaId: 'ju_hua_cha' }, T0).ok).toBe(true);
    expect(s.inventory.ju_hua).toBeUndefined();
    expect(s.brewing).toHaveLength(1);

    expect(apply(s, { type: 'collectBrew', index: 0 }, T0).ok).toBe(false);   // still on the fire

    // Without auto-brew the pot waits on the fire for the player, however long
    // they take — advancing past the finish must not quietly collect it.
    const done = T0 + sec(juHuaCha.brewSec);
    advance(s, done + min(30));
    expect(s.brewing).toHaveLength(1);

    expect(apply(s, { type: 'collectBrew', index: 0 }, done + min(30)).ok).toBe(true);
    expect(s.medicines.ju_hua_cha).toBe(1);
    expect(s.brewing).toHaveLength(0);
  });

  it('honours the furnace capacity for the level', () => {
    const s = fresh({ inventory: { ju_hua: 30 } });
    expect(brewCapacity(s)).toBe(1);
    expect(apply(s, { type: 'startBrew', formulaId: 'ju_hua_cha' }, T0).ok).toBe(true);
    expect(apply(s, { type: 'startBrew', formulaId: 'ju_hua_cha' }, T0).ok).toBe(false);
  });

  it('sells on collection at the posted rate, in whole gold', () => {
    expect(AUTO_SELL_MEDICINE_RATE).toBe(0.92);
    // Auto-sell changes what collecting does; it does not collect for you.
    const s = fresh({
      xp: xpForLevel(AUTO_SELL_MEDICINE_LEVEL),
      autoSellMedicine: true,
      inventory: { ju_hua: 3 },
      gold: 0,
    });
    apply(s, { type: 'startBrew', formulaId: 'ju_hua_cha' }, T0);

    const done = T0 + sec(juHuaCha.brewSec);
    const r = apply(s, { type: 'collectBrew', index: 0 }, done);

    const expected = Math.round(juHuaCha.price * AUTO_SELL_MEDICINE_RATE);
    expect(r.ok).toBe(true);
    expect(r.autoSold).toBe(true);
    expect(s.gold).toBe(expected);
    expect(Number.isInteger(s.gold)).toBe(true);
    expect(s.medicines.ju_hua_cha).toBeUndefined();
  });

  it('leaves the pot on the fire when only auto-sell is on', () => {
    const s = fresh({
      xp: xpForLevel(AUTO_SELL_MEDICINE_LEVEL),
      autoSellMedicine: true,
      inventory: { ju_hua: 3 },
      gold: 0,
    });
    apply(s, { type: 'startBrew', formulaId: 'ju_hua_cha' }, T0);
    advance(s, T0 + min(60));
    expect(s.brewing).toHaveLength(1);
    expect(s.gold).toBe(0);
  });
});

describe('auto-brew across an absence', () => {
  const autoState = () => fresh({
    xp: xpForLevel(AUTO_BREW_LEVEL),
    autoBrewFormulaIds: ['ju_hua_cha'],
    autoSellMedicine: true,
    inventory: { ju_hua: 30 },
    gold: 0,
  });

  it('chains job after job while the tab is closed', () => {
    const s = autoState();
    const brewSec = FORMULA_BY_ID.ju_hua_cha.brewSec;

    settle(s, T0);                       // first job goes on straight away
    expect(s.brewing).toHaveLength(brewCapacity(s));

    // Ten brew-lengths away. A naive "jump to now" would collect one job and
    // stop; stepping the timeline should run the queue dry of ingredients.
    advance(s, T0 + sec(brewSec * 10));

    expect(s.stats.brews).toBeGreaterThan(1);
    expect(s.gold).toBeGreaterThan(0);
    // 30 菊花 at 3 per pot is 10 pots, and no more.
    expect(s.stats.brews).toBeLessThanOrEqual(10);
  });

  it('stops cleanly when it runs out of ingredients', () => {
    const s = autoState();
    settle(s, T0);
    advance(s, T0 + min(60 * 24));
    expect(s.brewing).toHaveLength(0);
    expect(s.inventory.ju_hua ?? 0).toBeLessThan(3);
  });

  it('does nothing at all below the unlock level', () => {
    const s = fresh({ autoBrewFormulaIds: ['ju_hua_cha'], inventory: { ju_hua: 30 } });
    settle(s, T0);
    advance(s, T0 + min(60));
    expect(s.brewing).toHaveLength(0);
    expect(s.stats.brews).toBe(0);
  });
});

describe('auto-brew unlock', () => {
  it('starts at level 10', () => {
    expect(AUTO_BREW_LEVEL).toBe(10);

    const level9 = fresh({ xp: xpForLevel(9) });
    const locked = apply(level9, {
      type: 'setAutoBrew', formulaId: 'ju_hua_cha', enabled: true,
    }, T0);
    expect(locked.ok).toBe(false);
    expect(locked.msg).toContain('Lv.10');

    const level10 = fresh({ xp: xpForLevel(10) });
    const unlocked = apply(level10, {
      type: 'setAutoBrew', formulaId: 'ju_hua_cha', enabled: true,
    }, T0);
    expect(unlocked.ok).toBe(true);
    expect(level10.autoBrewFormulaIds).toEqual(['ju_hua_cha']);
  });
});

describe('auto-watering unlock', () => {
  it('starts at level 15', () => {
    expect(AUTO_WATER_LEVEL).toBe(15);

    const level14 = fresh({ xp: xpForLevel(14) });
    expect(apply(level14, { type: 'sow', plot: 0, herbId: 'bo_he' }, T0).ok).toBe(true);
    const locked = apply(level14, { type: 'autoWaterNext' }, T0);
    expect(locked.ok).toBe(false);
    expect(locked.msg).toContain('Lv.15');

    const level15 = fresh({ xp: xpForLevel(15) });
    expect(apply(level15, { type: 'sow', plot: 0, herbId: 'bo_he' }, T0).ok).toBe(true);
    const waterBefore = level15.water;
    const unlocked = apply(level15, { type: 'autoWaterNext' }, T0);
    expect(unlocked.ok).toBe(true);
    expect(unlocked.plot).toBe(0);
    expect(level15.water).toBe(waterBefore - 1);
  });

  it('reports only the plots reached before the well runs dry', () => {
    const state = fresh({ water: 2 });
    for (let i = 0; i < 10; i += 1) {
      Object.assign(state.plots[i], {
        state: GROWING, herbId: 'bo_he', watered: 0, segDone: true, segStart: T0,
      });
    }

    const result = apply(state, { type: 'waterAll' }, T0);
    expect(result.ok).toBe(true);
    expect(result.plots).toEqual([0, 1]);
    expect(state.water).toBe(0);
    expect(state.plots[0].segDone).toBe(false);
    expect(state.plots[1].segDone).toBe(false);
    expect(state.plots[2].segDone).toBe(true);
  });
});

describe('auto-harvest unlock', () => {
  const readyState = (level) => {
    const state = fresh({ xp: xpForLevel(level) });
    Object.assign(state.plots[0], {
      state: READY, herbId: 'bo_he', watered: herb('bo_he').growWaters,
      segDone: true, segStart: T0,
    });
    return state;
  };

  it('starts at level 20', () => {
    expect(AUTO_HARVEST_LEVEL).toBe(20);

    const level19 = readyState(19);
    const locked = apply(level19, { type: 'autoHarvestNext' }, T0);
    expect(locked.ok).toBe(false);
    expect(locked.msg).toContain('Lv.20');
    expect(level19.plots[0].state).toBe(READY);

    const level20 = readyState(20);
    const unlocked = apply(level20, { type: 'autoHarvestNext' }, T0);
    expect(unlocked.ok).toBe(true);
    expect(unlocked.plot).toBe(0);
    expect(unlocked.herbId).toBe('bo_he');
    expect(level20.plots[0].state).toBe(EMPTY);
  });
});

describe('auto-seeding unlock', () => {
  // Lv.40 unlocks every herb, so a plan may name anything in the book.
  const planned = (over = {}) => fresh({ xp: xpForLevel(AUTO_SEED_LEVEL), ...over });

  it('starts at level 40', () => {
    expect(AUTO_SEED_LEVEL).toBe(40);

    const level39 = fresh({ xp: xpForLevel(39), gold: 5000 });
    const locked = apply(level39, { type: 'setSeedPlan', plan: ['bo_he'] }, T0);
    expect(locked.ok).toBe(false);
    expect(locked.msg).toContain('Lv.40');
    expect(level39.seedPlan).toEqual([]);
    expect(apply(level39, { type: 'autoSeedNext' }, T0).msg).toContain('Lv.40');

    const state = planned({ gold: 5000 });
    expect(apply(state, { type: 'setSeedPlan', plan: ['bo_he'] }, T0).ok).toBe(true);
    const sown = apply(state, { type: 'autoSeedNext' }, T0);
    expect(sown.ok).toBe(true);
    expect(sown.plot).toBe(0);
    expect(sown.herbId).toBe('bo_he');
    expect(state.plots[0].state).toBe(GROWING);
  });

  it('moves the seed it sowed to the back, so the plan loops', () => {
    const state = planned({ gold: 5000, seedPlan: ['bo_he', 'ju_hua', 'gan_jiang'] });

    expect(apply(state, { type: 'autoSeedNext' }, T0).herbId).toBe('bo_he');
    expect(state.seedPlan).toEqual(['ju_hua', 'gan_jiang', 'bo_he']);

    expect(apply(state, { type: 'autoSeedNext' }, T0).herbId).toBe('ju_hua');
    expect(apply(state, { type: 'autoSeedNext' }, T0).herbId).toBe('gan_jiang');
    // Round the loop and back to where it started, in the original order.
    expect(state.seedPlan).toEqual(['bo_he', 'ju_hua', 'gan_jiang']);
    expect(apply(state, { type: 'autoSeedNext' }, T0).herbId).toBe('bo_he');
  });

  it('keeps the same entry many times over, in the ratio it was written', () => {
    const state = planned({ gold: 5000, seedPlan: ['bo_he', 'bo_he', 'ju_hua'] });
    const sown = [];
    for (let i = 0; i < 6; i += 1) sown.push(apply(state, { type: 'autoSeedNext' }, T0).herbId);
    expect(sown).toEqual(['bo_he', 'bo_he', 'ju_hua', 'bo_he', 'bo_he', 'ju_hua']);
  });

  it('steps past a seed it cannot afford rather than stalling the field', () => {
    // 人參 costs 480; 薄荷 costs 8. A purse this thin can only manage the mint.
    const state = planned({ gold: 20, seedPlan: ['ren_shen', 'bo_he'] });
    const sown = apply(state, { type: 'autoSeedNext' }, T0);
    expect(sown.ok).toBe(true);
    expect(sown.herbId).toBe('bo_he');
    // The skipped seed stays at the front and gets the next turn too.
    expect(state.seedPlan).toEqual(['ren_shen', 'bo_he']);
  });

  it('reports why nothing was sown', () => {
    const empty = planned({ gold: 5000 });
    expect(apply(empty, { type: 'autoSeedNext' }, T0).msg).toContain('播種計劃');

    const broke = planned({ gold: 0, seedPlan: ['ren_shen'] });
    expect(apply(broke, { type: 'autoSeedNext' }, T0).ok).toBe(false);

    const full = planned({ gold: 5000, seedPlan: ['bo_he'] });
    for (const p of full.plots) p.state = WILD;
    expect(apply(full, { type: 'autoSeedNext' }, T0).msg).toContain('沒有空田');
  });

  it('normalises whatever the plan is set to', () => {
    const state = planned({ gold: 5000 });

    const junk = apply(state, {
      type: 'setSeedPlan', plan: ['bo_he', 'not_a_herb', 7, null, 'ju_hua'],
    }, T0);
    expect(junk.ok).toBe(true);
    expect(state.seedPlan).toEqual(['bo_he', 'ju_hua']);

    apply(state, {
      type: 'setSeedPlan',
      plan: Array.from({ length: MAX_SEED_PLAN + 40 }, () => 'bo_he'),
    }, T0);
    expect(state.seedPlan).toHaveLength(MAX_SEED_PLAN);

    expect(apply(state, { type: 'setSeedPlan', plan: [] }, T0).ok).toBe(true);
    expect(state.seedPlan).toEqual([]);
    expect(apply(state, { type: 'setSeedPlan', plan: 'bo_he' }, T0).ok).toBe(false);
  });

  it('refuses a herb the player has not unlocked yet', () => {
    // A tampered client could ask for 人參 (Lv.10) at Lv.40 — that one is fine —
    // so check the rule where it bites: the plan is filtered against the level.
    const state = fresh({ xp: xpForLevel(AUTO_SEED_LEVEL) });
    apply(state, { type: 'setSeedPlan', plan: ['bo_he', 'ren_shen'] }, T0);
    expect(state.seedPlan).toEqual(['bo_he', 'ren_shen']);

    // …and a save that somehow carries a locked entry loses it on load.
    const low = migrate({ xp: xpForLevel(AUTO_SEED_LEVEL), seedPlan: ['bo_he'] }, T0);
    expect(low.seedPlan).toEqual(['bo_he']);
    const older = migrate({ xp: 0, seedPlan: ['bo_he', 'ren_shen'] }, T0);
    expect(older.seedPlan).toEqual(['bo_he']);
  });

  it('gives an older save an empty plan', () => {
    expect(migrate({ version: 5, gold: 10 }, T0).seedPlan).toEqual([]);
    expect(migrate({ seedPlan: 'nonsense' }, T0).seedPlan).toEqual([]);
  });
});

describe('levelling to 1000', () => {
  it('is exact at every boundary across the whole range', () => {
    // The analytic inverse must agree with the curve it inverts, everywhere.
    for (let lvl = 2; lvl <= MAX_LEVEL; lvl += 1) {
      const need = xpForLevel(lvl);
      expect(levelFromXp(need)).toBe(lvl);            // exactly enough
      expect(levelFromXp(need - 1)).toBe(lvl - 1);    // one short
    }
  });

  it('agrees with a naive upward count', () => {
    const naive = (xp) => {
      let lvl = 1;
      while (lvl < MAX_LEVEL && xp >= xpForLevel(lvl + 1)) lvl += 1;
      return lvl;
    };
    for (const xp of [0, 1, 59, 60, 1807, 1808, 17545, 250000, 2_670_000, 9e9]) {
      expect(levelFromXp(xp)).toBe(naive(xp));
    }
  });

  it('rises monotonically and never stalls', () => {
    for (let lvl = 2; lvl <= MAX_LEVEL; lvl += 1) {
      expect(xpForLevel(lvl)).toBeGreaterThan(xpForLevel(lvl - 1));
    }
  });

  it('caps at MAX_LEVEL however much XP is thrown at it', () => {
    expect(levelFromXp(Number.MAX_SAFE_INTEGER)).toBe(MAX_LEVEL);
    expect(levelFromXp(xpForLevel(MAX_LEVEL) * 100)).toBe(MAX_LEVEL);
  });

  it('handles nothing, zero and nonsense', () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(-5)).toBe(1);
    expect(levelFromXp(NaN)).toBe(1);
    expect(xpForLevel(1)).toBe(0);
  });

  it('leaves the pacing of the early game untouched', () => {
    // Every unlock in the game sits at Lv.10 or below; those must not move.
    expect(xpForLevel(2)).toBe(60);
    expect(xpForLevel(5)).toBe(Math.round(60 * 4 ** 1.55));
    expect(xpForLevel(10)).toBe(Math.round(60 * 9 ** 1.55));
    expect(xpForLevel(40)).toBe(Math.round(60 * 39 ** 1.55));
  });

  it('stays on the hot path cheaply', () => {
    // levelOf is called hundreds of times a frame; the old linear scan would
    // have done ~1000 Math.pow per call at high level.
    const state = { xp: xpForLevel(950) };
    const t0 = performance.now();
    for (let i = 0; i < 200_000; i += 1) levelOf(state);
    expect(performance.now() - t0).toBeLessThan(250);
  });
});

describe('migrate', () => {
  it('accepts a v1 save with a single brew object', () => {
    const legacy = {
      version: 1,
      gold: 500,
      brewing: { formulaId: 'ju_hua_cha', endsAt: T0 + 1000 },
      autoBrewFormulaId: 'ju_hua_cha',
    };
    const s = migrate(legacy, T0);
    expect(s.brewing).toHaveLength(1);
    expect(s.autoBrewFormulaIds).toEqual(['ju_hua_cha']);
    expect(s.gold).toBe(500);
    expect(s.plots).toHaveLength(25);
  });

  it('drops junk rather than trusting it', () => {
    const s = migrate({
      gold: -50,
      xp: 'lots',
      inventory: { bo_he: -3, not_a_herb: 10, ju_hua: 2.7 },
      medicines: { nope: 5 },
      brewing: [{ formulaId: 'fake', endsAt: 1 }],
    }, T0);

    expect(s.gold).toBe(0);
    expect(s.xp).toBe(0);
    expect(s.inventory).toEqual({ ju_hua: 2 });
    expect(s.medicines).toEqual({});
    expect(s.brewing).toEqual([]);
  });

  it('pulls a clock from the future back to now', () => {
    const s = migrate({ tickAt: T0 + min(600), waterAt: T0 + min(600) }, T0);
    expect(s.tickAt).toBe(T0);
    expect(s.waterAt).toBe(T0);
  });

  it('survives being handed nothing', () => {
    expect(migrate(null, T0).plots).toHaveLength(25);
    expect(migrate(undefined, T0).gold).toBe(120);
  });
});
