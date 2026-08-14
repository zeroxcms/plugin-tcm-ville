// 規則 — every constant and every pure derivation, in one place.
//
// This module runs unchanged on the Cloudflare Worker (where it is the
// authority) and in the browser (where it only predicts what the server will
// say next). Keeping one copy is the whole point: if the client computed growth
// with even slightly different maths, plants would visibly snap on every poll.
//
// Nothing here mutates state or reads a clock of its own — callers pass `now`.
// That makes the whole rule set replayable and testable at any timestamp.

import { HERBS, HERB_BY_ID, herb } from './data/herbs.js';
import { FORMULA_BY_ID } from './data/formulas.js';

export const GRID = 5;
export const PLOT_COUNT = GRID * GRID;

// 水井等級 — the well is the one building you level up, and it is deliberately
// the slowest thing in the game to improve. Water stays scarce at every tier:
// a full 25-bed field of five-watering herbs still wants 125 buckets, which
// even a 通泉井 can't cover in one sitting.
export const WELL_TIERS = [
  { level: 1, zh: '土井', en: 'Earth Well', max: 20, regenSec: 9.0, cost: 0, reqLevel: 1 },
  { level: 2, zh: '石井', en: 'Stone Well', max: 28, regenSec: 7.5, cost: 400, reqLevel: 3 },
  { level: 3, zh: '轆轤井', en: 'Windlass Well', max: 38, regenSec: 6.2, cost: 1200, reqLevel: 5 },
  { level: 4, zh: '甘泉井', en: 'Sweet Spring', max: 50, regenSec: 5.0, cost: 3200, reqLevel: 7 },
  { level: 5, zh: '通泉井', en: 'Deep Spring', max: 65, regenSec: 4.0, cost: 8000, reqLevel: 9 },
];
export const MAX_WELL_LEVEL = WELL_TIERS.length;

export const WATER_MAX = WELL_TIERS[0].max;
export const WATER_REGEN_SEC = WELL_TIERS[0].regenSec;
export const CLEAR_COST = 25;          // 開墾一塊生地
export const STARTING_PLOTS = 6;       // 已開墾的起手田數
export const STARTING_GOLD = 120;

export const AUTO_SELL_MEDICINE_LEVEL = 5;
export const AUTO_SELL_MEDICINE_RATE = 0.92;
export const AUTO_BREW_LEVEL = 10;
export const AUTO_WATER_LEVEL = 15;
export const AUTO_HARVEST_LEVEL = 20;
export const AUTO_SEED_LEVEL = 40;

// 播種計劃 — the seeding plan is a queue, not a set: the same herb may appear
// many times, and the order is what the farmer follows. One hundred entries is
// enough to keep a full 25-bed field rotating through four passes.
export const MAX_SEED_PLAN = 100;

/** Seconds between automatic farmer jobs at each speed milestone. */
export function farmerSkillIntervalSec(level) {
  if (level >= 35) return 0.25;
  if (level >= 30) return 0.5;
  return 3;
}

export const MAX_LEVEL = 1000;

// 60 · (n−1)^1.55. Unchanged from the 40-level curve, so the pacing of every
// unlock — all of which sit at Lv.10 or below — is exactly as it was.
const XP_COEFF = 60;
const XP_EXPONENT = 1.55;

// Plot states
export const WILD = 'wild';        // 未開墾
export const EMPTY = 'empty';      // 已開墾，可播種
export const GROWING = 'growing';  // 生長中
export const READY = 'ready';      // 可採收

// ---------------------------------------------------------------- levelling
export const xpForLevel = (lvl) =>
  (lvl <= 1 ? 0 : Math.round(XP_COEFF * Math.pow(lvl - 1, XP_EXPONENT)));

/**
 * Invert the curve directly rather than counting upwards.
 *
 * The old version walked one level at a time, which was fine when the ceiling
 * was 40 and unbearable at 1000: levelOf() is called from needs(), canBrew(),
 * isUnlocked() and half a dozen others, several hundred times a frame across
 * 25 plots. That is potentially hundreds of thousands of Math.pow calls a
 * second. Solving for the level is O(1).
 *
 * xp = c·(n−1)^p  ⇒  n = 1 + (xp/c)^(1/p)
 *
 * xpForLevel rounds, so the analytic answer can land a hair either side of a
 * boundary; the two guards correct it and run at most once each.
 */
export function levelFromXp(xp) {
  if (!(xp > 0)) return 1;

  let lvl = Math.floor(1 + Math.pow(xp / XP_COEFF, 1 / XP_EXPONENT));
  lvl = Math.max(1, Math.min(MAX_LEVEL, lvl));

  while (lvl < MAX_LEVEL && xp >= xpForLevel(lvl + 1)) lvl += 1;
  while (lvl > 1 && xp < xpForLevel(lvl)) lvl -= 1;
  return lvl;
}

// levelOf runs on the hot path, and the answer only moves when XP does.
let lastXp = -1;
let lastLevel = 1;

export function levelOf(state) {
  if (state.xp !== lastXp) {
    lastXp = state.xp;
    lastLevel = levelFromXp(state.xp);
  }
  return lastLevel;
}

export function levelProgress(state) {
  const lvl = levelOf(state);
  const from = xpForLevel(lvl);
  const to = xpForLevel(lvl + 1);
  return { lvl, from, to, frac: Math.max(0, Math.min(1, (state.xp - from) / (to - from))) };
}

// ---------------------------------------------------------------- 水井 well
export const wellTier = (state) => WELL_TIERS[state.wellLevel - 1] || WELL_TIERS[0];
export const waterMax = (state) => wellTier(state).max;
export const waterRegenSec = (state) => wellTier(state).regenSec;

export const wellNext = (state) =>
  (state.wellLevel >= MAX_WELL_LEVEL ? null : WELL_TIERS[state.wellLevel]);

/** Why the next tier isn't available yet — null if it is. */
export function wellBlocker(state) {
  const next = wellNext(state);
  if (!next) return 'max';
  if (levelOf(state) < next.reqLevel) return 'level';
  if (state.gold < next.cost) return 'gold';
  return null;
}

// ---------------------------------------------------------------- 藥田 plots
export const segmentSec = (h) => h.growSec / h.growWaters;

/** Seconds left on this plot's current growth segment, or 0. */
export function segmentRemaining(plot, now) {
  if (plot.state !== GROWING || plot.segDone) return 0;
  const h = herb(plot.herbId);
  if (!h) return 0;
  return Math.max(0, segmentSec(h) - (now - plot.segStart) / 1000);
}

/** 0..1 across the whole life of the plant, for the growth stage meshes. */
export function growthFrac(plot, now) {
  if (plot.state === READY) return 1;
  if (plot.state !== GROWING) return 0;
  const h = herb(plot.herbId);
  if (!h) return 0;
  const seg = segmentSec(h);
  const elapsed = plot.segDone ? seg : Math.min(seg, (now - plot.segStart) / 1000);
  return Math.min(1, ((plot.watered - 1) * seg + elapsed) / h.growSec);
}

/** Stage index 0..2 for the three meshes inside each plant glb. */
export function stageOf(plot, now) {
  const f = growthFrac(plot, now);
  return f >= 0.999 ? 2 : f >= 0.45 ? 1 : 0;
}

/** The one thing this bed wants next. */
export function needs(plot) {
  if (plot.state === WILD) return 'clear';
  if (plot.state === EMPTY) return 'sow';
  if (plot.state === READY) return 'harvest';
  if (plot.state === GROWING && plot.segDone) return 'water';
  return 'wait';
}

/** When this plot's current segment finishes, or Infinity if it isn't running. */
export function segmentEndsAt(plot) {
  if (plot.state !== GROWING || plot.segDone) return Infinity;
  const h = herb(plot.herbId);
  if (!h) return Infinity;
  return plot.segStart + segmentSec(h) * 1000;
}

// ---------------------------------------------------------------- 炮製 brew
export function brewCapacity(state) {
  const lvl = levelOf(state);
  if (lvl >= 5) return 3;
  if (lvl >= 3) return 2;
  return 1;
}

export function canBrew(state, f) {
  if (!f || f.unlockLevel > levelOf(state)) return false;
  return f.ingredients.every((g) => (state.inventory[g.id] || 0) >= g.qty);
}

export const brewRemaining = (brew, now) =>
  (brew ? Math.max(0, (brew.endsAt - now) / 1000) : 0);

// ---------------------------------------------------------------- automation
export const autoSellMedicineUnlocked = (state) => levelOf(state) >= AUTO_SELL_MEDICINE_LEVEL;

export const autoSellMedicineEnabled = (state) =>
  autoSellMedicineUnlocked(state) && state.autoSellMedicine === true;

export const autoBrewUnlocked = (state) => levelOf(state) >= AUTO_BREW_LEVEL;

export function autoBrewFormulas(state) {
  if (!autoBrewUnlocked(state)) return [];
  const lvl = levelOf(state);
  return (state.autoBrewFormulaIds || [])
    .map((id) => FORMULA_BY_ID[id])
    .filter((f) => f && f.unlockLevel <= lvl);
}

export const autoSeedUnlocked = (state) => levelOf(state) >= AUTO_SEED_LEVEL;

/** The plan as herb records, in queue order. */
export const seedPlanHerbs = (state) =>
  (state.seedPlan || []).map((id) => HERB_BY_ID[id]).filter(Boolean);

/**
 * Keep only ids the player can actually sow, in the order given, capped.
 *
 * Both sides run this on the same input, so a client that filters a locked herb
 * out of the plan and a server that does the same never disagree — the plan is
 * stored already-clean rather than being re-judged on every sowing.
 */
export function normaliseSeedPlan(state, plan) {
  const lvl = levelOf(state);
  return (Array.isArray(plan) ? plan : [])
    .filter((id) => typeof id === 'string' && HERB_BY_ID[id]?.unlockLevel <= lvl)
    .slice(0, MAX_SEED_PLAN);
}

// ---------------------------------------------------------------- shop maths
export const isUnlocked = (state, h) => h.unlockLevel <= levelOf(state);

export const availableHerbs = (state) => HERBS.filter((h) => isUnlocked(state, h));

export const emptyPlotCount = (state) =>
  state.plots.filter((p) => p.state === EMPTY).length;

export function sowableCount(state, herbId) {
  const h = herb(herbId);
  if (!h || !isUnlocked(state, h)) return 0;
  return Math.min(emptyPlotCount(state), Math.floor(state.gold / h.seed));
}

export function stockValue(state) {
  let v = 0;
  for (const [id, n] of Object.entries(state.inventory)) v += (herb(id)?.price || 0) * n;
  for (const [id, n] of Object.entries(state.medicines)) v += (FORMULA_BY_ID[id]?.price || 0) * n;
  return v;
}
