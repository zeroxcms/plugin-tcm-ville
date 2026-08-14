// 播種計劃 — the queue the farmer sows from once 自動播種 is learned.
//
// The plan is an ordered list of up to a hundred seeds. The farmer takes the
// one at the front, puts it in the first empty bed, and moves that entry to the
// back — so a finished plan repeats forever in the ratio it was written in.
//
// Every edit here sends the whole list as one setSeedPlan action rather than a
// stream of add/remove ops. The engine normalises what it is given, so the
// panel never has to reason about what the server made of a half-applied edit.

import { createModal, el, fmtGold, fmtTime, rebuildIfStale, setHTML, toast } from './dom.js';
import { NATURE } from '../../shared/data/properties.js';
import { AUTO_SEED_LEVEL, MAX_SEED_PLAN, EMPTY } from '../core/state.js';

const ADD_BTN = 'flex-none select-none rounded-lg border px-2.5 py-1.5 text-[12.5px] font-medium transition active:scale-[0.97]';
const DEAD = 'cursor-not-allowed border-stone-600/40 bg-stone-700/40 text-stone-400';

export function createSeedPlan(game) {
  const modal = createModal('seed-plan', { title: '播種計劃', en: 'Seeding Plan', subtitle: '' });

  const automation = el('div', 'mb-4');
  const queue = el('div', 'mb-5');
  const picker = el('div', 'space-y-2.5');
  modal.body.append(automation, queue, picker);

  const plan = () => game.seedPlan;
  const room = () => MAX_SEED_PLAN - plan().length;

  /** Send a whole new plan, and say so only when the engine refuses it. */
  function commit(next, msg) {
    const r = game.setSeedPlan(next);
    if (!r.ok) { toast(r.msg, 'bad'); return; }
    if (msg) toast(msg, 'ok');
    render();
  }

  /**
   * The status box. Its shape — locked or not, has a plan or not — is rebuilt
   * only when it changes, because 清空計劃 lives inside it and the panel
   * redraws on every harvest the farmer makes elsewhere. The line of numbers is
   * volatile, so that one is written in place instead.
   */
  function renderAutomation() {
    const unlocked = game.autoSeedUnlocked;
    const entries = plan();

    automation.className = `mb-4 rounded-xl border p-4 ${unlocked
      ? 'border-emerald-300/30 bg-emerald-950/25'
      : 'border-stone-600/30 bg-stone-800/30 opacity-70'}`;

    rebuildIfStale(automation, `${unlocked}|${entries.length > 0}`, () => {
      const row = el('div', 'flex flex-wrap items-center justify-between gap-3');
      row.innerHTML = `
        <div class="min-w-0 flex-1">
          <div class="font-serif text-base ${unlocked ? 'text-emerald-100' : 'text-stone-300'}">
            自動播種 <span class="text-sm opacity-55">Auto-seed</span>
          </div>
          <div data-note class="mt-1 text-[11px] ${unlocked ? 'text-emerald-100/50' : 'text-stone-400'}"></div>
        </div>`;

      if (unlocked && entries.length) {
        const clear = el('button',
          'flex-none rounded-lg border border-red-300/35 bg-red-950/35 px-4 py-2 text-sm font-medium text-red-100 transition hover:bg-red-900/45 active:scale-[0.97]',
          '清空計劃 Clear');
        clear.addEventListener('click', () => commit([], '播種計劃已清空'));
        row.appendChild(clear);
      }
      return [row];
    });

    const nextHerb = game.seedPlanHerbs[0];
    const empties = game.plots.filter((p) => p.state === EMPTY).length;
    setHTML(automation.querySelector('[data-note]'), !unlocked
      ? `Lv.${AUTO_SEED_LEVEL} 解鎖 · 解鎖後藥農依計劃自動播種，播完循環`
      : entries.length
        ? `下一味 ${nextHerb ? nextHerb.zh : '—'} · 空田 ${empties} 畦 · 播下後移至隊尾，計劃自動循環`
        : '從下方藥材挑選，排成一列；藥農會照順序播種，播完循環');
  }

  /**
   * The queue itself, one chip per seed in sowing order.
   *
   * Chips are rebuilt only when the list changes. That matters here more than
   * elsewhere: auto-seeding rotates this array several times a second, which is
   * exactly why main.js holds the automation while this panel is open — a chip
   * that moves under the pointer is a chip whose ✕ never fires.
   */
  function renderQueue() {
    rebuildIfStale(queue, plan().join('+'), buildQueue);
  }

  function buildQueue() {
    const entries = plan();
    const head = el('div', 'mb-2 flex flex-wrap items-baseline justify-between gap-2');
    head.innerHTML = `
      <h3 class="text-sm font-medium tracking-wide text-amber-300/75">
        計劃佇列 <span class="text-amber-100/35">Queue</span>
      </h3>
      <span class="text-[11px] tabular-nums text-amber-100/45">${entries.length} / ${MAX_SEED_PLAN}</span>`;

    const list = el('div', 'flex flex-wrap gap-1.5');
    if (!entries.length) {
      list.appendChild(el('div',
        'w-full rounded-lg border border-dashed border-amber-200/15 px-3 py-5 text-center text-[13px] text-amber-100/35',
        '計劃是空的 · 藥農會等你排好再下田'));
    } else {
      game.seedPlanHerbs.forEach((h, i) => {
        const first = i === 0;
        const chip = el('span',
          `inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-2 pr-1 text-[12px] ${first
            ? 'border-emerald-300/55 bg-emerald-500/15 text-emerald-100'
            : 'border-amber-200/25 bg-stone-800/60 text-amber-100/85'}`);
        chip.innerHTML = `
          <span class="tabular-nums opacity-45">${i + 1}</span>
          <span class="inline-block h-2 w-2 rounded-full" style="background:${NATURE[h.nature].color}"></span>
          <span>${h.zh}</span>`;

        const drop = el('button',
          'grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] text-amber-100/45 transition hover:bg-red-500/25 hover:text-red-200',
          '✕');
        drop.setAttribute('aria-label', `移除 ${h.zh}`);
        drop.addEventListener('click', () => {
          const next = [...plan()];
          next.splice(i, 1);
          commit(next);
        });
        chip.appendChild(drop);
        list.appendChild(chip);
      });
    }

    return [head, list];
  }

  function pickerCard(h) {
    const left = room();
    const c = el('div', 'rounded-xl border border-amber-200/15 bg-stone-800/50 p-3');
    const count = plan().filter((id) => id === h.id).length;

    c.innerHTML = `
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div class="flex items-center gap-2">
          <span class="inline-block h-2.5 w-2.5 rounded-sm" style="background:${NATURE[h.nature].color}"></span>
          <span class="font-serif text-lg text-amber-100">${h.zh}</span>
          <span class="text-[11px] text-amber-100/40">${h.en}</span>
          ${count ? `<span class="rounded-full bg-emerald-500/20 px-1.5 text-[11px] text-emerald-200">計劃內 ×${count}</span>` : ''}
        </div>
        <div class="text-[11px] tabular-nums text-amber-100/50">
          種子 ${fmtGold(h.seed)} 金 · ${fmtTime(h.growSec)} · ${h.growWaters} 次澆水 · 收 ${h.yield} × ${h.price} 金
        </div>
      </div>`;

    const row = el('div', 'mt-2.5 flex flex-wrap gap-2');
    const add = (n, label) => {
      const b = el('button',
        `${ADD_BTN} ${left >= 1
          ? 'border-emerald-200/40 bg-[#4f8a5c]/90 text-emerald-50 hover:bg-[#5c9c69]'
          : DEAD}`,
        label);
      b.disabled = left < 1;
      b.addEventListener('click', () => {
        const take = Math.min(n, room());
        if (take < 1) { toast(`計劃最多 ${MAX_SEED_PLAN} 味`, 'bad'); return; }
        commit([...plan(), ...Array.from({ length: take }, () => h.id)]);
      });
      row.appendChild(b);
    };
    add(1, '＋1');
    add(5, '＋5');
    add(MAX_SEED_PLAN, `填滿 <span class="opacity-70">Fill</span>`);

    c.appendChild(row);
    return c;
  }

  function renderPicker() {
    // Gold is deliberately absent from the signature: it moves whenever a brew
    // sells itself, and rebuilding the cards under the pointer would eat the
    // very clicks this panel exists for. Nothing here is priced on affordability.
    const sig = [game.level, plan().join('+')].join('~');
    rebuildIfStale(picker, sig, () => {
      const head = el('h3', 'mb-2 text-sm font-medium tracking-wide text-amber-300/75',
        '可選藥材 <span class="text-amber-100/35">Seeds</span>');
      return [head, ...game.availableHerbs().map(pickerCard)];
    });
  }

  function render() {
    renderAutomation();
    renderQueue();
    renderPicker();

    const unlocked = game.autoSeedUnlocked;
    const n = plan().length;
    modal.setSubtitle(!unlocked
      ? `Lv.${AUTO_SEED_LEVEL} 解鎖自動播種 · 現為 Lv.${game.level}`
      : n
        ? `已排 ${n} / ${MAX_SEED_PLAN} 味 · 依序播種，播下的一味移至隊尾循環`
        : `最多可排 ${MAX_SEED_PLAN} 味 · 依序播種，播下的一味移至隊尾循環`);
  }

  return {
    modal,
    open() { render(); modal.open(); },
    close: () => modal.close(),
    render,
    get isOpen() { return modal.isOpen; },
  };
}
