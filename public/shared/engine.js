// 引擎 — the authoritative simulation. Pure functions over a plain state object.
//
// Two entry points:
//   advance(state, now)          catch the world up to `now` by elapsed time
//   apply(state, action, now)    run one player action
//
// Both mutate the state they are handed and return a description of what
// happened. Neither reads a clock: `now` is always passed in, so the Worker can
// replay a week of absence deterministically and a test can jump through time.
//
// The client imports this too, but only to predict what the server will say —
// the Worker's copy is the one that decides.

import { herb } from './data/herbs.js';
import { FORMULA_BY_ID } from './data/formulas.js';
import {
  PLOT_COUNT, STARTING_PLOTS, STARTING_GOLD, CLEAR_COST,
  WELL_TIERS, MAX_WELL_LEVEL,
  WILD, EMPTY, GROWING, READY,
  AUTO_SELL_MEDICINE_RATE, AUTO_SELL_MEDICINE_LEVEL,
  AUTO_BREW_LEVEL, AUTO_WATER_LEVEL, AUTO_HARVEST_LEVEL, AUTO_SEED_LEVEL,
  levelOf, waterMax, waterRegenSec, wellNext,
  segmentSec, segmentEndsAt, needs,
  brewCapacity, canBrew,
  autoSellMedicineEnabled, autoSellMedicineUnlocked,
  autoBrewUnlocked, autoBrewFormulas,
  autoSeedUnlocked, normaliseSeedPlan,
  isUnlocked,
} from './rules.js';

export const STATE_VERSION = 6;

// A single advance() call will never simulate more than this many discrete
// events. It bounds Worker CPU for someone returning after a very long absence;
// past the cap we jump the clock to now and carry on.
const MAX_STEPS = 400;

// ---------------------------------------------------------------- construction
function freshPlot(i) {
  return {
    i,
    state: i < STARTING_PLOTS ? EMPTY : WILD,
    herbId: null,
    watered: 0,        // waterings given so far
    segStart: 0,       // ms timestamp the current segment began
    segDone: false,    // segment finished, waiting on the next watering
  };
}

export function createState(now) {
  return {
    version: STATE_VERSION,
    gold: STARTING_GOLD,
    xp: 0,
    water: WELL_TIERS[0].max,
    waterAt: now,                 // when the next bucket started accruing
    wellLevel: 1,
    plots: Array.from({ length: PLOT_COUNT }, (_, i) => freshPlot(i)),
    inventory: {},                // herbId -> count
    medicines: {},                // formulaId -> count
    autoSellMedicine: false,
    autoBrewFormulaIds: [],
    autoBrewCursor: 0,
    seedPlan: [],                 // herbIds the farmer sows in order, then loops
    brewing: [],                  // [{ formulaId, endsAt }]
    seen: {},                     // herbId -> true once harvested
    stats: { harvests: 0, brews: 0, sold: 0 },
    tickAt: now,                  // how far the simulation has been advanced
    createdAt: now,
  };
}

/**
 * Repair anything a stored state is missing or has wrong. Runs on every load,
 * so it doubles as the migration path for older saves.
 */
export function migrate(raw, now) {
  const base = createState(now);
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw };

  s.plots = Array.from({ length: PLOT_COUNT }, (_, i) => ({
    ...freshPlot(i), ...(raw.plots?.[i] || {}), i,
  }));

  // v1 stored a single brew object (or null) rather than a list of jobs.
  const brews = Array.isArray(raw.brewing) ? raw.brewing : raw.brewing ? [raw.brewing] : [];
  s.brewing = brews
    .filter((b) => b && FORMULA_BY_ID[b.formulaId] && Number.isFinite(b.endsAt))
    .slice(0, 3);

  // Early auto-brew saves stored one formula; keep it as the first in rotation.
  const autoIds = Array.isArray(raw.autoBrewFormulaIds)
    ? raw.autoBrewFormulaIds
    : raw.autoBrewFormulaId ? [raw.autoBrewFormulaId] : [];
  s.autoBrewFormulaIds = [...new Set(autoIds)].filter((id) => FORMULA_BY_ID[id]);
  s.autoBrewCursor = s.autoBrewFormulaIds.length
    ? Math.max(0, Math.round(raw.autoBrewCursor) || 0) % s.autoBrewFormulaIds.length
    : 0;
  delete s.autoBrewFormulaId;

  s.wellLevel = Math.min(MAX_WELL_LEVEL, Math.max(1, Math.round(raw.wellLevel) || 1));
  s.gold = Math.max(0, Math.round(Number(raw.gold) || 0));
  s.xp = Math.max(0, Math.round(Number(raw.xp) || 0));
  s.water = Math.max(0, Math.min(Number(raw.water) || 0, WELL_TIERS[s.wellLevel - 1].max));

  // Read after xp: a plan entry is only kept while its herb is unlocked.
  s.seedPlan = normaliseSeedPlan(s, raw.seedPlan);

  // A stored clock ahead of the server's would let the simulation run backwards.
  s.tickAt = Number.isFinite(raw.tickAt) ? Math.min(raw.tickAt, now) : now;
  s.waterAt = Number.isFinite(raw.waterAt) ? Math.min(raw.waterAt, now) : now;
  s.inventory = sanitiseCounts(raw.inventory, (id) => !!herb(id));
  s.medicines = sanitiseCounts(raw.medicines, (id) => !!FORMULA_BY_ID[id]);
  s.stats = { harvests: 0, brews: 0, sold: 0, ...(raw.stats || {}) };
  s.version = STATE_VERSION;
  return s;
}

function sanitiseCounts(map, valid) {
  const out = {};
  for (const [id, n] of Object.entries(map || {})) {
    const count = Math.max(0, Math.floor(Number(n) || 0));
    if (count > 0 && valid(id)) out[id] = count;
  }
  return out;
}

// ---------------------------------------------------------------- delta time
/**
 * Bring `state` forward to `now`.
 *
 * Time is walked event by event rather than in one jump, because auto-brew
 * chains: a job finishing frees a furnace, which starts the next job, which
 * finishes later still. Jumping straight to `now` would collect whatever was
 * mid-brew and stop, quietly losing hours of production.
 *
 * Well refill is a continuous rate, so it integrates over each step instead.
 */
export function advance(state, now) {
  const events = {
    waterGained: 0, goldGained: 0, xpGained: 0,
    plotsReady: [], brewsCollected: [], brewsStarted: [],
    levelBefore: levelOf(state), levelAfter: levelOf(state),
    steps: 0, truncated: false, elapsedMs: 0,
    // Did anything a player could actually see happen? `steps` counts loop
    // iterations, which is not the same thing: merely moving the clock forward
    // costs a step and changes nothing. Callers that redraw on change need this
    // one, or they redraw several times a second for no reason.
    get changed() {
      return this.waterGained > 0 || this.plotsReady.length > 0
        || this.brewsCollected.length > 0 || this.brewsStarted.length > 0;
    },
  };

  if (!Number.isFinite(now) || now <= state.tickAt) {
    // Clock skew, or simply called twice in the same millisecond. Never rewind;
    // just re-clamp the well in case a tier changed under us.
    refillWell(state, state.tickAt, events);
    return events;
  }

  events.elapsedMs = now - state.tickAt;

  while (state.tickAt < now) {
    if (events.steps >= MAX_STEPS) {
      events.truncated = true;
      refillWell(state, now, events);
      state.tickAt = now;
      break;
    }

    const step = Math.min(now, nextEventAt(state, now));
    refillWell(state, step, events);
    ripenPlots(state, step, events);
    mergeEvents(events, settle(state, step));
    state.tickAt = step;
    events.steps += 1;
  }

  events.levelAfter = levelOf(state);
  return events;
}

/**
 * The instantaneous reactions — things that depend on the *state* rather than
 * on time passing. Collect anything already finished, then refill idle furnaces.
 *
 * advance() runs this at each step, and apply() runs it after every action:
 * harvesting changes the inventory, and levelling up can open a third furnace,
 * so auto-brew has to get another look in without the clock having moved.
 */
export function settle(state, now) {
  const events = { goldGained: 0, xpGained: 0, brewsCollected: [], brewsStarted: [] };
  // Without auto-brew, a finished pot sits in the furnace with a Collect button
  // on it — taking it off the fire is the player's move, not ours.
  if (!autoBrewFormulas(state).length) return events;
  settleBrews(state, now, events);
  startAutoBrews(state, now, events);
  return events;
}

function mergeEvents(into, from) {
  into.goldGained += from.goldGained;
  into.xpGained += from.xpGained;
  into.brewsCollected.push(...from.brewsCollected);
  into.brewsStarted.push(...from.brewsStarted);
}

/** The earliest moment something could change, capped at `limit`. */
function nextEventAt(state, limit) {
  let next = limit;
  for (const p of state.plots) {
    const at = segmentEndsAt(p);
    if (at > state.tickAt && at < next) next = at;
  }
  // A brew ending only matters if something will act on it; otherwise it just
  // waits for the player and is not an event worth stepping to.
  if (autoBrewFormulas(state).length) {
    for (const b of state.brewing) {
      if (b.endsAt > state.tickAt && b.endsAt < next) next = b.endsAt;
    }
  }
  return next;
}

/** One bucket per regen interval, capped at the current tier's max. */
function refillWell(state, at, events) {
  const max = waterMax(state);
  const regen = waterRegenSec(state);

  if (state.water >= max) {
    state.water = Math.min(state.water, max);
    state.waterAt = at;
    return;
  }

  const gained = Math.floor((at - state.waterAt) / 1000 / regen);
  if (gained <= 0) return;

  const before = state.water;
  state.water = Math.min(max, state.water + gained);
  // Advance the accrual clock by whole buckets so the remainder carries over
  // to the next call — otherwise frequent polling would lose fractions.
  state.waterAt += gained * regen * 1000;
  if (state.water >= max) state.waterAt = at;
  events.waterGained += state.water - before;
}

/** Close out any growth segment whose timer has run out at `at`. */
function ripenPlots(state, at, events) {
  for (const p of state.plots) {
    if (p.state !== GROWING || p.segDone) continue;
    const h = herb(p.herbId);
    if (!h) continue;
    if ((at - p.segStart) / 1000 + 1e-9 >= segmentSec(h)) {
      p.segDone = true;
      if (p.watered >= h.growWaters) {
        p.state = READY;
        events.plotsReady.push(p.i);
      }
    }
  }
}

/** Collect every brew finished by `at`, auto-selling if that service is on. */
function settleBrews(state, at, events) {
  for (let i = state.brewing.length - 1; i >= 0; i -= 1) {
    if (state.brewing[i].endsAt > at) continue;
    const done = collectBrewAt(state, i, at);
    if (done.ok) {
      events.brewsCollected.push(done);
      events.goldGained += done.gain;
      events.xpGained += done.xp;
    }
  }
}

/** Fill idle furnaces from the auto-brew rotation, skipping what we can't make. */
function startAutoBrews(state, at, events) {
  const formulas = autoBrewFormulas(state);
  if (!formulas.length) return;

  while (state.brewing.length < brewCapacity(state)) {
    let started = false;
    const cursor = state.autoBrewCursor % formulas.length;
    for (let offset = 0; offset < formulas.length; offset += 1) {
      const index = (cursor + offset) % formulas.length;
      const f = formulas[index];
      if (!canBrew(state, f)) continue;
      state.autoBrewCursor = (index + 1) % formulas.length;
      if (beginBrew(state, f, at)) {
        events.brewsStarted.push(f.id);
        started = true;
      }
      break;
    }
    if (!started) break;
  }
}

// ---------------------------------------------------------------- primitives
function beginBrew(state, f, at) {
  if (state.brewing.length >= brewCapacity(state)) return false;
  if (!canBrew(state, f)) return false;
  for (const g of f.ingredients) {
    state.inventory[g.id] -= g.qty;
    if (state.inventory[g.id] <= 0) delete state.inventory[g.id];
  }
  state.brewing.push({ formulaId: f.id, endsAt: at + f.brewSec * 1000 });
  return true;
}

function collectBrewAt(state, index, at) {
  const b = state.brewing[index];
  if (!b) return { ok: false, msg: '爐上是空的' };
  if (at < b.endsAt) return { ok: false, msg: '還在煎' };

  const f = FORMULA_BY_ID[b.formulaId];
  const autoSold = autoSellMedicineEnabled(state);
  // Rounded, not fractional: gold is an integer everywhere else, and the
  // client formats it as one.
  const gain = autoSold ? Math.round(f.price * AUTO_SELL_MEDICINE_RATE) : 0;

  if (autoSold) {
    state.gold += gain;
    state.stats.sold += 1;
  } else {
    state.medicines[f.id] = (state.medicines[f.id] || 0) + 1;
  }
  state.stats.brews += 1;
  state.xp += f.xp;
  state.brewing.splice(index, 1);

  return {
    ok: true,
    msg: autoSold
      ? `${f.zh} 出爐並自動售出 ＋${gain} 金 · ＋${f.xp} XP`
      : `${f.zh} 出爐 ＋${f.xp} XP`,
    formulaId: f.id, autoSold, gain, xp: f.xp,
  };
}

function waterOne(state, i, at) {
  const p = state.plots[i];
  if (!p || p.state !== GROWING || !p.segDone) return { ok: false, msg: '這塊田現在不缺水' };
  if (state.water < 1) return { ok: false, msg: '井水不足，等一會兒' };
  const h = herb(p.herbId);
  state.water -= 1;
  p.watered += 1;
  p.segDone = false;
  p.segStart = at;
  return { ok: true, msg: `澆水 ${p.watered}/${h.growWaters}`, plot: i };
}

function harvestOne(state, i) {
  const p = state.plots[i];
  if (!p || p.state !== READY) return { ok: false, msg: '還沒熟' };
  const h = herb(p.herbId);
  state.inventory[h.id] = (state.inventory[h.id] || 0) + h.yield;
  state.seen[h.id] = true;
  state.stats.harvests += 1;
  state.xp += h.xp;
  p.state = EMPTY;
  p.herbId = null;
  p.watered = 0;
  p.segDone = false;
  return { ok: true, msg: `收成 ${h.zh} ×${h.yield} ＋${h.xp} XP`, herbId: h.id, plot: i };
}

function sowOne(state, i, herbId, at) {
  const p = state.plots[i];
  const h = herb(herbId);
  if (!p || p.state !== EMPTY) return { ok: false, msg: '這塊田不能播種' };
  if (!h) return { ok: false, msg: '沒有這味藥' };
  if (!isUnlocked(state, h)) return { ok: false, msg: `${h.zh} 需 Lv.${h.unlockLevel}` };
  if (state.gold < h.seed) return { ok: false, msg: `種子要 ${h.seed} 金` };
  state.gold -= h.seed;
  p.state = GROWING;
  p.herbId = herbId;
  p.watered = 0;
  p.segDone = true;   // freshly sown: it wants its first watering right away
  p.segStart = at;
  return { ok: true, msg: `播下 ${h.zh} −${h.seed} 金`, plot: i, herbId: h.id };
}

// ---------------------------------------------------------------- actions
const ACTIONS = {
  clear(state, { plot }) {
    const p = state.plots[plot];
    if (!p || p.state !== WILD) return { ok: false, msg: '這塊田不用開墾' };
    if (state.gold < CLEAR_COST) return { ok: false, msg: `開墾要 ${CLEAR_COST} 金` };
    state.gold -= CLEAR_COST;
    p.state = EMPTY;
    return { ok: true, msg: `開墾一塊藥田 −${CLEAR_COST} 金`, plot };
  },

  sow(state, { plot, herbId }, now) {
    return sowOne(state, plot, herbId, now);
  },

  sowAll(state, { herbId }, now) {
    const h = herb(herbId);
    if (!h) return { ok: false, msg: '沒有這味藥' };
    if (!isUnlocked(state, h)) return { ok: false, msg: `${h.zh} 需 Lv.${h.unlockLevel}` };
    const empty = state.plots.filter((p) => p.state === EMPTY);
    if (!empty.length) return { ok: false, msg: '沒有空田可播' };
    if (state.gold < h.seed) return { ok: false, msg: `種子要 ${h.seed} 金` };

    const sown = [];
    for (const p of empty) {
      if (state.gold < h.seed) break;
      if (sowOne(state, p.i, herbId, now).ok) sown.push(p.i);
    }
    return sown.length
      ? { ok: true, msg: `播下 ${h.zh} ×${sown.length} 畦 −${sown.length * h.seed} 金`, plots: sown, herbId }
      : { ok: false, msg: '播不下去' };
  },

  water(state, { plot }, now) {
    return waterOne(state, plot, now);
  },

  waterAll(state, _args, now) {
    const watered = [];
    for (const p of state.plots) {
      if (state.water < 1) break;
      if (p.state === GROWING && p.segDone && waterOne(state, p.i, now).ok) watered.push(p.i);
    }
    return watered.length
      ? { ok: true, msg: `澆了 ${watered.length} 畦`, plots: watered }
      : { ok: false, msg: '沒有田等水，或井已乾' };
  },

  autoWaterNext(state, _args, now) {
    if (levelOf(state) < AUTO_WATER_LEVEL) {
      return { ok: false, msg: `自動澆水需 Lv.${AUTO_WATER_LEVEL}` };
    }
    const p = state.plots.find((x) => x.state === GROWING && x.segDone);
    if (!p) return { ok: false, msg: '沒有田等水' };
    return waterOne(state, p.i, now);
  },

  harvest(state, { plot }) {
    return harvestOne(state, plot);
  },

  harvestAll(state) {
    const reaped = [];
    for (const p of state.plots) {
      if (p.state !== READY) continue;
      const r = harvestOne(state, p.i);
      if (r.ok) reaped.push({ plot: p.i, herbId: r.herbId });
    }
    return reaped.length
      ? { ok: true, msg: `收成 ${reaped.length} 畦`, reaped }
      : { ok: false, msg: '沒有可收的田' };
  },

  autoHarvestNext(state) {
    if (levelOf(state) < AUTO_HARVEST_LEVEL) {
      return { ok: false, msg: `自動收成需 Lv.${AUTO_HARVEST_LEVEL}` };
    }
    const p = state.plots.find((x) => x.state === READY);
    if (!p) return { ok: false, msg: '沒有可收的田' };
    return harvestOne(state, p.i);
  },

  /**
   * Sow one empty bed from the head of the seeding plan.
   *
   * The plan is a loop: whatever gets sown moves to the back of the queue, so a
   * plan of 甘草、人參、甘草 keeps that ratio going forever without the player
   * touching it again. An entry that can't be sown right now — its seed costs
   * more gold than the purse holds — is skipped rather than allowed to stall the
   * whole field, and stays at the front so it gets the next turn as well. That
   * matches auto-brew, which likewise steps past a formula it can't make.
   */
  autoSeedNext(state, _args, now) {
    if (!autoSeedUnlocked(state)) {
      return { ok: false, msg: `自動播種需 Lv.${AUTO_SEED_LEVEL}` };
    }
    if (!state.seedPlan.length) return { ok: false, msg: '播種計劃是空的' };
    const p = state.plots.find((x) => x.state === EMPTY);
    if (!p) return { ok: false, msg: '沒有空田可播' };

    let last = null;
    for (let i = 0; i < state.seedPlan.length; i += 1) {
      const result = sowOne(state, p.i, state.seedPlan[i], now);
      if (!result.ok) { last = result; continue; }
      const [sown] = state.seedPlan.splice(i, 1);
      state.seedPlan.push(sown);
      return result;
    }
    return last || { ok: false, msg: '播種計劃是空的' };
  },

  /**
   * Replace the whole plan. The panel edits a list and sends the result, so
   * adding, removing, reordering and clearing are all this one action — and an
   * edit that loses its race with a batch already in flight simply loses, rather
   * than merging into a queue the player can no longer see.
   */
  setSeedPlan(state, { plan }) {
    if (!autoSeedUnlocked(state)) {
      return { ok: false, msg: `自動播種需 Lv.${AUTO_SEED_LEVEL}` };
    }
    if (plan != null && !Array.isArray(plan)) return { ok: false, msg: '播種計劃格式不正確' };
    state.seedPlan = normaliseSeedPlan(state, plan);
    return {
      ok: true,
      msg: state.seedPlan.length
        ? `播種計劃已更新 · ${state.seedPlan.length} 味`
        : '播種計劃已清空',
      plan: [...state.seedPlan],
    };
  },

  startBrew(state, { formulaId }, now) {
    const f = FORMULA_BY_ID[formulaId];
    if (!f) return { ok: false, msg: '沒有這帖方' };
    if (state.brewing.length >= brewCapacity(state)) return { ok: false, msg: '爐位已滿' };
    if (f.unlockLevel > levelOf(state)) return { ok: false, msg: `需 Lv.${f.unlockLevel}` };
    if (!canBrew(state, f)) return { ok: false, msg: '藥材不足' };
    beginBrew(state, f, now);
    return { ok: true, msg: `${f.zh} 入爐`, formulaId: f.id };
  },

  collectBrew(state, { index = 0 }, now) {
    return collectBrewAt(state, index, now);
  },

  setAutoBrew(state, { formulaId, enabled = true }) {
    if (!autoBrewUnlocked(state)) {
      return { ok: false, msg: `自動炮製需 Lv.${AUTO_BREW_LEVEL}` };
    }
    if (formulaId === null) {
      state.autoBrewFormulaIds = [];
      state.autoBrewCursor = 0;
      return { ok: true, msg: '自動炮製已全部關閉', enabled: false, formulaIds: [] };
    }
    const f = FORMULA_BY_ID[formulaId];
    if (!f) return { ok: false, msg: '沒有這帖方' };
    if (f.unlockLevel > levelOf(state)) return { ok: false, msg: `需 Lv.${f.unlockLevel}` };

    const selected = new Set(state.autoBrewFormulaIds || []);
    if (enabled) selected.add(f.id); else selected.delete(f.id);
    state.autoBrewFormulaIds = [...selected];
    state.autoBrewCursor = state.autoBrewFormulaIds.length
      ? state.autoBrewCursor % state.autoBrewFormulaIds.length
      : 0;
    return {
      ok: true,
      msg: enabled ? `${f.zh}已加入自動炮製` : `${f.zh}已移出自動炮製`,
      enabled: state.autoBrewFormulaIds.length > 0,
      formulaIds: state.autoBrewFormulaIds,
    };
  },

  setAutoSellMedicine(state, { enabled }) {
    if (!autoSellMedicineUnlocked(state)) {
      return { ok: false, msg: `成藥自動售賣需 Lv.${AUTO_SELL_MEDICINE_LEVEL}` };
    }
    state.autoSellMedicine = Boolean(enabled);
    return {
      ok: true,
      msg: state.autoSellMedicine ? '成藥自動售賣已開啟' : '成藥自動售賣已關閉',
      enabled: state.autoSellMedicine,
    };
  },

  sellHerb(state, { herbId, qty = 1 }) {
    const have = state.inventory[herbId] || 0;
    const n = Math.min(have, Math.max(1, Math.floor(qty)));
    if (n < 1) return { ok: false, msg: '沒貨' };
    const h = herb(herbId);
    if (!h) return { ok: false, msg: '沒有這味藥' };
    const gain = n * h.price;
    state.inventory[herbId] = have - n;
    if (state.inventory[herbId] === 0) delete state.inventory[herbId];
    state.gold += gain;
    state.stats.sold += n;
    return { ok: true, msg: `賣出 ${h.zh} ×${n} ＋${gain} 金`, gain };
  },

  sellMedicine(state, { formulaId, qty = 1 }) {
    const have = state.medicines[formulaId] || 0;
    const n = Math.min(have, Math.max(1, Math.floor(qty)));
    if (n < 1) return { ok: false, msg: '沒貨' };
    const f = FORMULA_BY_ID[formulaId];
    if (!f) return { ok: false, msg: '沒有這帖方' };
    const gain = n * f.price;
    state.medicines[formulaId] = have - n;
    if (state.medicines[formulaId] === 0) delete state.medicines[formulaId];
    state.gold += gain;
    state.stats.sold += n;
    return { ok: true, msg: `賣出 ${f.zh} ×${n} ＋${gain} 金`, gain };
  },

  upgradeWell(state, _args, now) {
    const next = wellNext(state);
    if (!next) return { ok: false, msg: '水井已至頂級' };
    if (levelOf(state) < next.reqLevel) return { ok: false, msg: `需 Lv.${next.reqLevel}` };
    if (state.gold < next.cost) return { ok: false, msg: `修井要 ${next.cost} 金` };
    state.gold -= next.cost;
    state.wellLevel = next.level;
    // A deeper well comes in full — the reward should be felt immediately.
    state.water = next.max;
    state.waterAt = now;
    return { ok: true, msg: `水井升為${next.zh} · 蓄水 ${next.max}`, wellLevel: next.level };
  },
};

export const ACTION_NAMES = Object.keys(ACTIONS);

/**
 * Run one action against the state.
 *
 * Catches the simulation up to `now` first, and that is not a convenience: the
 * client predicts with this function between its own ticks, while the server
 * runs it on receipt. If apply() judged the action against a stale clock, a
 * click landing a moment after a segment ended would be predicted as a failure
 * and accepted by the server — or the reverse. Advancing here makes the verdict
 * depend only on (state, action, now), so both sides always agree.
 */
export function apply(state, action, now) {
  const type = action?.type;
  const fn = ACTIONS[type];
  if (!fn) return { ok: false, msg: `未知動作 ${type}`, unknownAction: true };

  const caught = advance(state, now);
  const levelBefore = levelOf(state);
  const result = fn(state, action, now) || { ok: false, msg: '' };
  const levelAfter = levelOf(state);

  // Harvesting refills the larder and levelling can open another furnace, so
  // give the automations another look before we answer.
  if (result.ok) {
    result.levelUp = levelAfter > levelBefore ? levelAfter : null;
    result.settled = settle(state, now);
  }
  result.caughtUp = caught;
  return result;
}

/** What each plot wants, for callers that don't want to import rules directly. */
export { needs };
