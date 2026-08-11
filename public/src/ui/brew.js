// 炮製小屋 — up to three furnace slots, ten formulas, ratios straight from the source texts.

import { createModal, el, fmtGold, fmtTime, rebuildIfStale, toast } from './dom.js';
import { FORMULAS, FORMULA_BY_ID } from '../../shared/data/formulas.js';
import { herb } from '../../shared/data/herbs.js';
import { AUTO_BREW_LEVEL } from '../core/state.js';

const COLLECT_BTN = 'flex-none select-none rounded-lg border px-4 py-2 text-sm font-medium transition active:scale-[0.97]';

export function createBrewHut(game, onEvent) {
  const modal = createModal('brew-hut', { title: '炮製小屋', en: 'Brew Hut', subtitle: '' });

  const automation = el('div', 'mb-4');
  const furnace = el('div', 'mb-4 space-y-2');
  const list = el('div', 'space-y-2.5');
  modal.body.append(automation, furnace, list);

  function renderAutomation() {
    const unlocked = game.autoBrewUnlocked;
    const formulas = game.autoBrewFormulas;
    automation.className = `mb-4 rounded-xl border p-4 ${unlocked
      ? 'border-emerald-300/30 bg-emerald-950/25'
      : 'border-stone-600/30 bg-stone-800/30 opacity-70'}`;
    automation.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 flex-1">
          <div class="font-serif text-base ${unlocked ? 'text-emerald-100' : 'text-stone-300'}">
            自動炮製 <span class="text-sm opacity-55">Auto-brew</span>
          </div>
          <div class="mt-1 text-[11px] ${unlocked ? 'text-emerald-100/50' : 'text-stone-400'}">
            ${!unlocked
              ? `Lv.${AUTO_BREW_LEVEL} 解鎖 · 自動收藥並輪流炮製多帖方劑`
              : formulas.length
                ? `已選 ${formulas.length} 帖：${formulas.map((f) => f.zh).join('、')} · 缺藥材時跳至下一帖`
                : '從下方選擇一帖或多帖方劑；出爐後自動收藥並繼續炮製'}
          </div>
        </div>
      </div>`;

    if (!unlocked || !formulas.length) return;
    const stop = el('button',
      'flex-none rounded-lg border border-red-300/35 bg-red-950/35 px-4 py-2 text-sm font-medium text-red-100 transition hover:bg-red-900/45 active:scale-[0.97]',
      '全部停止 Stop all');
    stop.addEventListener('click', () => {
      const r = game.setAutoBrew(null);
      toast(r.msg, r.ok ? 'good' : 'bad');
      if (r.ok) render();
    });
    automation.firstElementChild.appendChild(stop);
  }

  const UNLOCK_LEVELS = [1, 3, 5];

  /**
   * The slots themselves. Rebuilt only when the arrangement changes — which pot
   * is in which furnace, how many furnaces there are. The countdown and the
   * progress bar move every tick and are updated in place by tickFurnace(),
   * because rebuilding them would destroy the 取藥 button mid-click.
   */
  function renderFurnace() {
    const capacity = game.brewCapacity();
    const shape = [
      capacity,
      game.autoSellMedicineEnabled,
      ...UNLOCK_LEVELS.map((_, i) => game.data.brewing[i]?.formulaId ?? '-'),
    ].join('|');

    rebuildIfStale(furnace, shape, () => UNLOCK_LEVELS.map((unlockLevel, i) => {
      if (i >= capacity) {
        return el('div',
          'rounded-xl border border-dashed border-stone-600/35 bg-stone-800/25 px-4 py-3 text-stone-400',
          `<div class="text-sm">爐位 ${i + 1} · Lv.${unlockLevel} 解鎖</div>
           <div class="mt-0.5 text-[11px] text-stone-500">提升等級以同時炮製更多方劑</div>`);
      }

      const b = game.data.brewing[i];
      if (!b) {
        return el('div',
          'rounded-xl border border-emerald-300/25 bg-emerald-950/30 px-4 py-3',
          `<div class="text-sm text-emerald-100/60">爐位 ${i + 1} · 爐火正閒</div>
           <div class="mt-0.5 text-[11px] text-emerald-100/35">選一帖方劑入爐</div>`);
      }

      const f = FORMULA_BY_ID[b.formulaId];
      const slot = el('div', 'rounded-xl border border-emerald-300/25 bg-emerald-950/30 p-4');
      slot.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="text-[10px] uppercase tracking-widest text-emerald-200/40">爐位 ${i + 1}</div>
            <div class="font-serif text-lg text-emerald-100">${f.zh} <span class="text-sm text-emerald-300/60">${f.en}</span></div>
            <div data-left class="text-[11px] text-emerald-100/45"></div>
          </div>
        </div>
        <div class="mt-3 h-2 overflow-hidden rounded-full bg-stone-900/60">
          <div data-bar class="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300"></div>
        </div>`;

      // Built once and never replaced, so a press always has a node to land on.
      const btn = el('button', COLLECT_BTN, '');
      btn.dataset.slot = String(i);
      btn.addEventListener('click', () => {
        const r = game.collectBrew(i);
        toast(r.msg, r.ok ? 'good' : 'bad');
        // The engine reports ids, not objects — resolve it here, where the
        // formula table is already to hand.
        if (r.ok) { onEvent?.('collect', FORMULA_BY_ID[r.formulaId]); render(); }
      });
      slot.firstElementChild.appendChild(btn);
      return slot;
    }));

    tickFurnace();
  }

  /** The volatile half: countdown, bar width, and whether Collect is live. */
  function tickFurnace() {
    for (const btn of furnace.querySelectorAll('[data-slot]')) {
      const i = Number(btn.dataset.slot);
      const b = game.data.brewing[i];
      if (!b) continue;
      const f = FORMULA_BY_ID[b.formulaId];
      const left = game.brewRemaining(b);
      const slot = btn.closest('.rounded-xl');

      slot.querySelector('[data-left]').textContent =
        left > 0 ? `尚需 ${fmtTime(left)}` : '已出爐，可取藥';
      slot.querySelector('[data-bar]').style.width =
        `${Math.max(0, Math.min(100, (1 - left / f.brewSec) * 100)).toFixed(1)}%`;

      const done = left <= 0;
      btn.disabled = !done;
      btn.className = `${COLLECT_BTN} ${done
        ? 'border-amber-200/50 bg-[#c79a3e]/90 text-stone-900 hover:bg-[#d8ab4a]'
        : 'cursor-not-allowed border-stone-600/40 bg-stone-700/40 text-stone-400'}`;
      btn.textContent = done
        ? (game.autoSellMedicineEnabled ? '取藥並售出 Collect & sell' : '取藥 Collect')
        : '煎藥中…';
    }
  }

  function card(f) {
    const locked = f.unlockLevel > game.level;
    const full = game.data.brewing.length >= game.brewCapacity();
    const can = game.canBrew(f);

    const c = el('div',
      `rounded-xl border p-3.5 ${locked ? 'border-stone-600/30 bg-stone-800/30 opacity-60' : 'border-amber-200/15 bg-stone-800/50'}`);

    const ing = f.ingredients.map((g) => {
      const h = herb(g.id);
      const have = game.data.inventory[g.id] || 0;
      const ok = have >= g.qty;
      return `<span class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12px] ${ok
        ? 'border-emerald-300/40 bg-emerald-500/10 text-emerald-200'
        : 'border-red-400/35 bg-red-500/10 text-red-300'}">${h.zh} ×${g.qty}<span class="opacity-55">(${have})</span></span>`;
    }).join('');

    c.innerHTML = `
      <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div>
          <span class="font-serif text-lg text-amber-100">${f.zh}</span>
          <span class="ml-1.5 text-sm text-amber-300/65">${f.py}</span>
        </div>
        <div class="text-sm tabular-nums text-amber-200">${fmtGold(f.price)} 金</div>
      </div>
      <div class="text-[11px] text-amber-100/40">${f.en} · ${f.source}</div>
      <p class="mt-1.5 text-[13px] text-amber-50/75">${f.effect}</p>
      <div class="mt-2 flex flex-wrap gap-1.5">${ing}</div>
      <div class="mt-1.5 text-[11px] tabular-nums text-amber-100/40">煎藥 ${fmtTime(f.brewSec)} · ＋${f.xp} XP${locked ? ` · 需 Lv.${f.unlockLevel}` : ''}</div>`;

    const actions = el('div', 'mt-3 flex flex-wrap gap-2');
    const btn = el('button',
      `min-w-36 flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition active:scale-[0.97] ${(!locked && can && !full)
        ? 'border-emerald-200/45 bg-[#4f8a5c]/90 text-emerald-50 hover:bg-[#5c9c69]'
        : 'cursor-not-allowed border-stone-600/40 bg-stone-700/40 text-stone-400'}`,
      locked ? `需 Lv.${f.unlockLevel}` : full ? '爐位已滿' : can ? '入爐 Brew' : '藥材不足');
    btn.disabled = locked || full || !can;
    btn.addEventListener('click', () => {
      const r = game.startBrew(f.id);
      toast(r.msg, r.ok ? 'good' : 'bad');
      if (r.ok) { onEvent?.('start', f); render(); }
    });
    actions.appendChild(btn);

    if (game.autoBrewUnlocked) {
      const selected = game.isAutoBrewFormula(f.id);
      const auto = el('button',
        `min-w-36 flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition active:scale-[0.97] ${selected
          ? 'border-amber-200/50 bg-[#c79a3e]/90 text-stone-900 hover:bg-[#d8ab4a]'
          : 'border-amber-200/25 bg-stone-700/60 text-amber-100 hover:bg-stone-600/60'}`,
        selected ? '已選自動 Selected' : '加入自動 Auto');
      auto.addEventListener('click', () => {
        const r = game.setAutoBrew(f.id, !selected);
        toast(r.msg, r.ok ? 'good' : 'bad');
        if (r.ok) render();
      });
      actions.appendChild(auto);
    }

    c.appendChild(actions);
    return c;
  }

  function render() {
    renderAutomation();
    renderFurnace();

    // Everything a formula card's markup reads. Timers are deliberately absent:
    // they belong to tickFurnace(), not to a rebuild.
    const sig = [
      game.level, game.brewCapacity(), game.data.brewing.length,
      game.autoBrewUnlocked, game.autoBrewFormulas.map((f) => f.id).join('+'),
      FORMULAS.map((f) => f.ingredients.map((g) => game.data.inventory[g.id] || 0).join('.')).join('|'),
    ].join('~');
    rebuildIfStale(list, sig, () => FORMULAS.map(card));

    const ready = FORMULAS.filter((f) => f.unlockLevel <= game.level && game.canBrew(f)).length;
    modal.setSubtitle(`爐位 ${game.data.brewing.length}/${game.brewCapacity()} · 十帖方劑 · 現可煎 ${ready} 帖`);
  }

  return {
    modal,
    /** Called every frame while open, for the countdown only. */
    tick() { if (modal.isOpen) tickFurnace(); },
    open() { render(); modal.open(); },
    close: () => modal.close(),
    render,
    get isOpen() { return modal.isOpen; },
  };
}
