// 客戶端狀態 — a local mirror of the farm the server owns.
//
// The Worker is the authority. This class exists so the UI doesn't have to care:
// it keeps the same synchronous surface the old local-only Game had, by
// *predicting* each action with the very same engine the server runs, then
// reconciling when the authoritative reply lands.
//
//   click  →  apply() locally, UI updates instantly
//          →  queue the action for the next server batch
//          →  reply carries the real state; adopt it, replay anything still
//             queued on top
//
// Because both sides execute shared/engine.js, a prediction the server accepts
// produces identical state and the reconcile is invisible. A prediction it
// rejects simply snaps back — which is what you want if someone has been
// editing numbers in the console.

import { createEmitter } from './emitter.js';
import { advance, apply, migrate } from '../../shared/engine.js';
import * as rules from '../../shared/rules.js';
import { fetchState, sendActions, resetFarm, serverNow } from './net.js';

export {
  GRID, PLOT_COUNT,
  WELL_TIERS, MAX_WELL_LEVEL, WATER_MAX, WATER_REGEN_SEC,
  CLEAR_COST, STARTING_PLOTS,
  AUTO_SELL_MEDICINE_LEVEL, AUTO_SELL_MEDICINE_RATE,
  AUTO_BREW_LEVEL, AUTO_WATER_LEVEL, AUTO_HARVEST_LEVEL, AUTO_SEED_LEVEL,
  MAX_SEED_PLAN,
  farmerSkillIntervalSec,
  WILD, EMPTY, GROWING, READY,
  xpForLevel, levelFromXp,
} from '../../shared/rules.js';

const REFRESH_MS = 15000;   // idle reconcile, in case anything drifted
export const ACTION_BATCH_INTERVAL_MS = 30000;
// This mirrors the Worker-side parser limit. At the fastest farmer speed a
// normal 30-second window is only 120 actions, but chunking protects a tab that
// was backgrounded for a long time before its timer was allowed to run.
const MAX_ACTIONS_PER_BATCH = 500;

export class RemoteGame {
  constructor(snapshot) {
    this.bus = createEmitter();
    this.data = migrate(snapshot.state, serverNow());
    this.playerId = snapshot.playerId || null;
    this.offlineHarvests = snapshot.events?.plotsReady?.length || 0;
    this.online = true;
    this.error = null;

    this.pending = [];        // actions waiting behind the current batch
    this.flushing = false;
    this.flushTimer = null;
    this.flushPromise = null;
    this.lastSubmitAt = -Infinity;
    this.lastRefresh = Date.now();
  }

  // ---------------------------------------------------------------- transport
  /**
   * Predict one action, then get in line to have it confirmed. Returns the
   * synchronous prediction, so callers read exactly as they did before.
   */
  #send(action) {
    const beforeNeeds = this.#plotNeeds();
    const result = apply(this.data, action, serverNow());
    this.#announcePlotNeeds(beforeNeeds);
    // A locally-invalid action (no gold, wrong plot state) would be refused by
    // the server too, so don't spend a round trip finding that out.
    if (!result.ok) {
      if (result.caughtUp?.changed) this.bus.emit('change');
      return result;
    }

    this.pending.push(action);
    this.#after(action.type, result);
    if (result.levelUp) this.bus.emit('level-up', result.levelUp);
    this.#scheduleFlush();
    return result;
  }

  /**
   * Submit at most one ordered batch per cooldown window. Ordering still
   * matters — two actions that each spend gold must reach the server in the
   * order the player took them.
   */
  #scheduleFlush() {
    if (!this.pending.length || this.flushing || this.flushTimer !== null) return;

    const wait = Math.max(0, this.lastSubmitAt + ACTION_BATCH_INTERVAL_MS - Date.now());
    const run = () => {
      this.flushTimer = null;
      this.flushPromise = this.#flush();
      void this.flushPromise;
    };

    if (wait > 0) this.flushTimer = setTimeout(run, wait);
    else run();
  }

  async #flush() {
    if (this.flushing || !this.pending.length) return;
    this.flushing = true;
    const batch = this.pending.splice(0, MAX_ACTIONS_PER_BATCH);
    this.lastSubmitAt = Date.now();
    try {
      const reply = await sendActions(batch);
      this.#adopt(reply);
      const results = Array.isArray(reply.results)
        ? reply.results
        : reply.result ? [reply.result] : [];
      for (const result of results) {
        if (!result?.ok) {
          // The server saw the world differently. The snap-back is already
          // applied; say why rather than reverting in silence.
          this.bus.emit('rejected', result);
        }
      }
      this.#setOnline(true);
    } catch (err) {
      // Keep the batch at the front: the next flush picks up where this one
      // stopped without changing the order of later actions.
      this.pending.unshift(...batch);
      this.#setOnline(false, err);
    } finally {
      this.flushing = false;
      this.flushPromise = null;
      this.#scheduleFlush();
    }
  }

  /** Adopt the authoritative state, then replay whatever is still unacked. */
  #adopt(reply) {
    const now = serverNow();
    const beforeNeeds = this.#plotNeeds();
    this.data = migrate(reply.state, now);
    for (const queued of this.pending) apply(this.data, queued, now);
    this.#announcePlotNeeds(beforeNeeds);
    this.lastRefresh = Date.now();
    this.bus.emit('change');
  }

  #setOnline(online, err = null) {
    const was = this.online;
    this.online = online;
    this.error = online ? null : (err?.message || String(err));
    if (was !== online) this.bus.emit('connection', { online, error: this.error });
  }

  async refresh() {
    if (this.pending.length || this.flushing) return;
    try {
      this.#adopt(await fetchState());
      this.#setOnline(true);
    } catch (err) {
      this.#setOnline(false, err);
    }
  }

  async reset() {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.pending.length = 0;
    // A reset must not race a batch already being written. Its result is
    // authoritative, then the reset can safely replace it.
    if (this.flushPromise) await this.flushPromise;
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.pending.length = 0;
    try {
      const reply = await resetFarm();
      this.lastSubmitAt = -Infinity;
      this.#adopt(reply);
      this.bus.emit('reset');
    } catch (err) {
      this.#setOnline(false, err);
    }
  }

  /** Keep the existing call site valid and make a due batch eligible to run. */
  save() { this.#scheduleFlush(); }

  // ---------------------------------------------------------------- ticking
  /** Predict forward locally, and reconcile with the server now and then. */
  tick() {
    const beforeNeeds = this.#plotNeeds();
    const events = advance(this.data, serverNow());

    this.#announcePlotNeeds(beforeNeeds);
    // Only when something actually happened. This runs four times a second, and
    // every listener on 'change' redraws — announcing a change on every tick
    // rebuilt the open screen continuously and ate clicks on its buttons.
    if (events.changed) this.bus.emit('change');

    if (Date.now() - this.lastRefresh > REFRESH_MS) {
      this.lastRefresh = Date.now();
      this.refresh();
    }
    return events.changed;
  }

  #plotNeeds() {
    return this.data.plots.map((plot) => this.needs(plot));
  }

  /** Announce only transitions, so a waiting bed never chimes every tick. */
  #announcePlotNeeds(beforeNeeds) {
    for (const plot of this.data.plots) {
      const before = beforeNeeds[plot.i];
      const after = this.needs(plot);
      if (after === before) continue;
      if (after === 'water') this.bus.emit('plot-needs-water', plot);
      if (after === 'harvest') this.bus.emit('plot-ready', plot);
    }
  }

  #after(kind, result) {
    this.bus.emit(kind, result);
    this.bus.emit('change');
  }

  // ---------------------------------------------------------------- derived
  get gold() { return this.data.gold; }
  get xp() { return this.data.xp; }
  get level() { return rules.levelOf(this.data); }
  get water() { return Math.floor(this.data.water); }
  get plots() { return this.data.plots; }

  levelProgress() { return rules.levelProgress(this.data); }
  availableHerbs() { return rules.availableHerbs(this.data); }
  isUnlocked(h) { return rules.isUnlocked(this.data, h); }
  emptyPlotCount() { return rules.emptyPlotCount(this.data); }
  sowableCount(herbId) { return rules.sowableCount(this.data, herbId); }
  stockValue() { return rules.stockValue(this.data); }

  segmentSec(h) { return rules.segmentSec(h); }
  segmentRemaining(plot, t = serverNow()) { return rules.segmentRemaining(plot, t); }
  growthFrac(plot, t = serverNow()) { return rules.growthFrac(plot, t); }
  stageOf(plot, t = serverNow()) { return rules.stageOf(plot, t); }
  needs(plot) { return rules.needs(plot); }

  get wellTier() { return rules.wellTier(this.data); }
  get waterMax() { return rules.waterMax(this.data); }
  get waterRegenSec() { return rules.waterRegenSec(this.data); }
  wellNext() { return rules.wellNext(this.data); }
  wellBlocker() { return rules.wellBlocker(this.data); }

  brewCapacity() { return rules.brewCapacity(this.data); }
  canBrew(f) { return rules.canBrew(this.data, f); }
  brewRemaining(brewOrIndex = 0) {
    const b = typeof brewOrIndex === 'number' ? this.data.brewing[brewOrIndex] : brewOrIndex;
    return rules.brewRemaining(b, serverNow());
  }

  get autoSellMedicineUnlocked() { return rules.autoSellMedicineUnlocked(this.data); }
  get autoSellMedicineEnabled() { return rules.autoSellMedicineEnabled(this.data); }
  get autoBrewUnlocked() { return rules.autoBrewUnlocked(this.data); }
  get autoBrewFormulas() { return rules.autoBrewFormulas(this.data); }
  isAutoBrewFormula(formulaId) {
    return this.autoBrewFormulas.some((f) => f.id === formulaId);
  }

  get autoSeedUnlocked() { return rules.autoSeedUnlocked(this.data); }
  get seedPlan() { return this.data.seedPlan; }
  get seedPlanHerbs() { return rules.seedPlanHerbs(this.data); }

  // ---------------------------------------------------------------- actions
  clear(plot) { return this.#send({ type: 'clear', plot }); }
  sow(plot, herbId) { return this.#send({ type: 'sow', plot, herbId }); }
  sowAll(herbId) { return this.#send({ type: 'sowAll', herbId }); }
  waterPlot(plot) { return this.#send({ type: 'water', plot }); }
  waterAll() { return this.#send({ type: 'waterAll' }); }
  autoWaterNext() { return this.#send({ type: 'autoWaterNext' }); }
  harvest(plot) { return this.#send({ type: 'harvest', plot }); }
  harvestAll() { return this.#send({ type: 'harvestAll' }); }
  autoHarvestNext() { return this.#send({ type: 'autoHarvestNext' }); }
  autoSeedNext() { return this.#send({ type: 'autoSeedNext' }); }
  setSeedPlan(plan) { return this.#send({ type: 'setSeedPlan', plan: [...plan] }); }
  startBrew(formulaId) { return this.#send({ type: 'startBrew', formulaId }); }
  collectBrew(index = 0) { return this.#send({ type: 'collectBrew', index }); }
  setAutoBrew(formulaId, enabled = true) {
    return this.#send({ type: 'setAutoBrew', formulaId, enabled });
  }
  setAutoSellMedicine(enabled) { return this.#send({ type: 'setAutoSellMedicine', enabled }); }
  sellHerb(herbId, qty = 1) { return this.#send({ type: 'sellHerb', herbId, qty }); }
  sellMedicine(formulaId, qty = 1) { return this.#send({ type: 'sellMedicine', formulaId, qty }); }
  upgradeWell() { return this.#send({ type: 'upgradeWell' }); }

  /** One click does the one right thing for that bed. */
  act(plot, opts = {}) {
    const p = this.data.plots[plot];
    if (!p) return { ok: false, msg: '' };
    switch (this.needs(p)) {
      case 'clear': return this.clear(plot);
      case 'sow': return opts.herbId
        ? this.sow(plot, opts.herbId)
        : { ok: false, msg: 'open-seed-shop', open: 'seeds', plot };
      case 'water': return this.waterPlot(plot);
      case 'harvest': return this.harvest(plot);
      default: return { ok: false, msg: '這株還在長' };
    }
  }
}

/** Fetch the farm from the server and hand back a ready-to-play mirror. */
export async function createGame() {
  return new RemoteGame(await fetchState());
}

// The old name, so nothing that imported `Game` has to change.
export { RemoteGame as Game };
