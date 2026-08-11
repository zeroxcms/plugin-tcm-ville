// 客戶端狀態 — a local mirror of the farm the server owns.
//
// The Worker is the authority. This class exists so the UI doesn't have to care:
// it keeps the same synchronous surface the old local-only Game had, by
// *predicting* each action with the very same engine the server runs, then
// reconciling when the authoritative reply lands.
//
//   click  →  apply() locally, UI updates instantly
//          →  POST /api/action
//          →  reply carries the real state; adopt it, replay anything still
//             in flight on top
//
// Because both sides execute shared/engine.js, a prediction the server accepts
// produces identical state and the reconcile is invisible. A prediction it
// rejects simply snaps back — which is what you want if someone has been
// editing numbers in the console.

import { createEmitter } from './emitter.js';
import { advance, apply, migrate } from '../../shared/engine.js';
import * as rules from '../../shared/rules.js';
import { fetchState, sendAction, resetFarm, serverNow } from './net.js';

export {
  GRID, PLOT_COUNT,
  WELL_TIERS, MAX_WELL_LEVEL, WATER_MAX, WATER_REGEN_SEC,
  CLEAR_COST, STARTING_PLOTS,
  AUTO_SELL_MEDICINE_LEVEL, AUTO_SELL_MEDICINE_RATE,
  AUTO_BREW_LEVEL, AUTO_WATER_LEVEL, AUTO_HARVEST_LEVEL,
  WILD, EMPTY, GROWING, READY,
  xpForLevel, levelFromXp,
} from '../../shared/rules.js';

const REFRESH_MS = 15000;   // idle reconcile, in case anything drifted

export class RemoteGame {
  constructor(snapshot) {
    this.bus = createEmitter();
    this.data = migrate(snapshot.state, serverNow());
    this.playerId = snapshot.playerId || null;
    this.offlineHarvests = snapshot.events?.plotsReady?.length || 0;
    this.online = true;
    this.error = null;

    this.pending = [];        // actions sent or queued, not yet acknowledged
    this.flushing = false;
    this.lastRefresh = Date.now();
  }

  // ---------------------------------------------------------------- transport
  /**
   * Predict one action, then get in line to have it confirmed. Returns the
   * synchronous prediction, so callers read exactly as they did before.
   */
  #send(action) {
    const result = apply(this.data, action, serverNow());
    // A locally-invalid action (no gold, wrong plot state) would be refused by
    // the server too, so don't spend a round trip finding that out.
    if (!result.ok) return result;

    this.pending.push(action);
    this.#flush();
    this.#after(action.type, result);
    if (result.levelUp) this.bus.emit('level-up', result.levelUp);
    return result;
  }

  /**
   * One request in flight at a time. Ordering matters — two actions that each
   * spend gold must reach the server in the order the player took them.
   */
  async #flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      while (this.pending.length) {
        const action = this.pending[0];
        const reply = await sendAction(action);
        this.pending.shift();
        this.#adopt(reply);
        if (reply.result && !reply.result.ok) {
          // The server saw the world differently. The snap-back is already
          // applied; say why rather than reverting in silence.
          this.bus.emit('rejected', reply.result);
        }
      }
      this.#setOnline(true);
    } catch (err) {
      // Keep the queue: the next flush picks up where this one stopped.
      this.#setOnline(false, err);
    } finally {
      this.flushing = false;
    }
  }

  /** Adopt the authoritative state, then replay whatever is still unacked. */
  #adopt(reply) {
    const now = serverNow();
    this.data = migrate(reply.state, now);
    for (const queued of this.pending) apply(this.data, queued, now);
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
    this.pending.length = 0;
    try {
      this.#adopt(await resetFarm());
      this.bus.emit('reset');
    } catch (err) {
      this.#setOnline(false, err);
    }
  }

  /** No-op: the server persists now. Kept so old call sites stay valid. */
  save() {}

  // ---------------------------------------------------------------- ticking
  /** Predict forward locally, and reconcile with the server now and then. */
  tick() {
    const events = advance(this.data, serverNow());

    for (const i of events.plotsReady) this.bus.emit('plot-ready', this.data.plots[i]);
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
