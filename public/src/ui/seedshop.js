// 種子鋪 — 成本、需要幾次澆水、每株收幾份、賣得幾金：播種前該知道的都在卡片上。

import { createModal, el, fmtGold, fmtTime, toast } from './dom.js';
import { HERBS } from '../../shared/data/herbs.js';
import { NATURE, FLAVOUR } from '../../shared/data/properties.js';

export function createSeedShop(game, onSow) {
  const modal = createModal('seed-shop', { title: '種子鋪', en: 'Seed Shop', subtitle: '' });
  let plotIndex = null;

  const grid = el('div', 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3');
  modal.body.appendChild(grid);

  function card(h, fieldFull) {
    const locked = !game.isUnlocked(h);
    const tooPoor = game.gold < h.seed;
    const nat = NATURE[h.nature];
    const inventory = game.data.inventory[h.id] || 0;

    const c = el('div',
      `flex flex-col rounded-xl border p-3.5 transition ${locked
        ? 'border-stone-600/40 bg-stone-800/40 opacity-60'
        : 'border-amber-200/20 bg-stone-800/55 hover:border-amber-200/45'}`);

    const flav = h.flavours.map((f) => FLAVOUR[f].zh).join('');

    c.innerHTML = `
      <div class="flex items-start gap-2">
        <span class="mt-1.5 inline-block h-3 w-3 flex-none rounded-sm" style="background:${nat.color}"></span>
        <div class="min-w-0">
          <div class="font-serif text-lg leading-tight text-amber-100">${h.zh}</div>
          <div class="truncate text-[11px] text-amber-100/45">${h.py} · ${h.en}</div>
        </div>
        <div class="ml-auto text-right text-[11px] leading-tight text-amber-100/50">
          <div>性 <span style="color:${nat.color}">${nat.zh}</span></div>
          <div>味 ${flav}</div>
        </div>
      </div>
      <dl class="mt-3 space-y-1 text-[12.5px] text-amber-100/65">
        <div class="flex justify-between"><dt>庫存 Inventory</dt><dd class="tabular-nums text-emerald-200">${inventory}</dd></div>
        <div class="flex justify-between"><dt>成本 Seed</dt><dd class="tabular-nums text-amber-200">${fmtGold(h.seed)} 金</dd></div>
        <div class="flex justify-between"><dt>生長 Grow</dt><dd class="tabular-nums">${fmtTime(h.growSec)} · ${h.growWaters} 次澆水</dd></div>
        <div class="flex justify-between"><dt>收成 Yield</dt><dd class="tabular-nums">${h.yield} × ${h.price} 金</dd></div>
        <div class="flex justify-between"><dt>經驗 XP</dt><dd class="tabular-nums text-emerald-300/80">+${h.xp}</dd></div>
      </dl>`;

    const BTN = 'select-none whitespace-nowrap rounded-lg border px-2.5 py-2 text-[13px] font-medium transition active:scale-[0.97]';
    const DEAD = 'cursor-not-allowed border-stone-600/40 bg-stone-700/40 text-stone-400';

    const row = el('div', 'mt-3 flex gap-2');

    const btn = el('button',
      `${BTN} flex-1 ${fieldFull || locked || tooPoor ? DEAD : 'border-amber-200/40 bg-[#c79a3e]/90 text-stone-900 hover:bg-[#d8ab4a]'}`,
      fieldFull ? '藥田已滿 <span class="opacity-70">Field full</span>'
        : locked ? `需 Lv.${h.unlockLevel}`
          : tooPoor ? '金不足'
            : '播種 <span class="opacity-70">Plant</span>');
    btn.disabled = fieldFull || locked || tooPoor;
    btn.addEventListener('click', () => {
      if (plotIndex == null) { toast('先選一塊空田', 'bad'); return; }
      const r = game.sow(plotIndex, h.id);
      toast(r.msg, r.ok ? 'good' : 'bad');
      if (r.ok) { onSow?.([plotIndex], h); modal.close(); }
    });
    row.appendChild(btn);

    // 全部播種 — fill every empty bed you can afford, in one go.
    const n = game.sowableCount(h.id);
    const all = el('button',
      `${BTN} flex-none ${locked || n < 2 ? DEAD : 'border-emerald-200/40 bg-[#4f8a5c]/90 text-emerald-50 hover:bg-[#5c9c69]'}`,
      fieldFull ? '田已滿' : n > 1 ? `全部 <span class="opacity-70">×${n}</span>` : '全部');
    all.disabled = locked || n < 2;
    all.title = fieldFull ? '沒有空田可播' : '把所有空田都種上這一味';
    all.addEventListener('click', () => {
      const r = game.sowAll(h.id);
      toast(r.msg, r.ok ? 'good' : 'bad');
      if (r.ok) { onSow?.(r.plots, h); modal.close(); }
    });
    row.appendChild(all);

    c.appendChild(row);
    return c;
  }

  function render() {
    const fieldFull = game.emptyPlotCount() === 0;
    grid.replaceChildren(...HERBS.map((h) => card(h, fieldFull)));
    const n = game.availableHerbs().length;
    modal.setSubtitle(fieldFull
      ? `藥田已滿 · 收成後再來播種 · 金幣 ${fmtGold(game.gold)}`
      : plotIndex == null
      ? `已解鎖 ${n} / ${HERBS.length} 味 · 金幣 ${fmtGold(game.gold)} · 先點一塊空田再來播種`
      : `選一味藥材播種 · 金幣 ${fmtGold(game.gold)}`);
  }

  return {
    modal,
    open(i = null) { plotIndex = i; render(); modal.open(); },
    close: () => modal.close(),
    get isOpen() { return modal.isOpen; },
  };
}
