// 藥市 — 成藥與生藥材分開陳列。一帖菊花茶的價錢，遠高於煎它所耗的三朵菊花。

import { createModal, el, fmtGold, rebuildIfStale, toast } from './dom.js';
import { herb } from '../../shared/data/herbs.js';
import { FORMULA_BY_ID } from '../../shared/data/formulas.js';
import { NATURE } from '../../shared/data/properties.js';
import { AUTO_SELL_MEDICINE_LEVEL, AUTO_SELL_MEDICINE_RATE } from '../core/state.js';

export function createMarket(game, onSold) {
  const modal = createModal('market', { title: '藥市', en: 'Market', subtitle: '' });
  const body = el('div', 'space-y-5');
  modal.body.appendChild(body);

  function line({ zh, en, unit, count, accent, sellOne, sellAll }) {
    const r = el('div', 'flex flex-wrap items-center gap-3 rounded-lg border border-amber-200/12 bg-stone-800/45 p-2.5 pl-0');
    r.innerHTML = `
      <span class="h-10 w-1.5 flex-none rounded-r" style="background:${accent}"></span>
      <div class="min-w-0 flex-1">
        <div class="truncate font-serif text-base text-amber-100">${zh} <span class="text-sm text-amber-300/60">×${count}</span></div>
        <div class="truncate text-[11px] text-amber-100/40">${en} · 單價 ${fmtGold(unit)} 金</div>
      </div>`;

    const one = el('button',
      'flex-none rounded-lg border border-amber-200/25 bg-stone-700/60 px-3 py-2 text-sm text-amber-100 transition hover:bg-stone-600/60 active:scale-[0.97]',
      '賣 1');
    const all = el('button',
      'flex-none rounded-lg border border-emerald-200/40 bg-[#4f8a5c]/85 px-4 py-2 text-sm font-medium text-emerald-50 transition hover:bg-[#5c9c69] active:scale-[0.97]',
      `全賣 ${fmtGold(unit * count)} 金`);
    one.addEventListener('click', sellOne);
    all.addEventListener('click', sellAll);
    r.append(one, all);
    return r;
  }

  function sell(fn, id, qty) {
    const r = fn(id, qty);
    toast(r.msg, r.ok ? 'good' : 'bad');
    if (r.ok) { onSold?.(r.gain); render(); }
  }

  function section(title, en, rows) {
    const s = el('div', '');
    s.appendChild(el('h3', 'mb-2 text-sm font-medium tracking-wide text-amber-300/75',
      `${title} <span class="text-amber-100/35">${en}</span>`));
    if (!rows.length) {
      s.appendChild(el('div', 'rounded-lg border border-dashed border-amber-200/15 px-3 py-4 text-center text-[13px] text-amber-100/35', '暫無存貨'));
    } else {
      s.append(...rows);
    }
    return s;
  }

  function autoSellControl() {
    const unlocked = game.autoSellMedicineUnlocked;
    const enabled = game.autoSellMedicineEnabled;
    const revenuePct = Math.round(AUTO_SELL_MEDICINE_RATE * 100);
    const feePct = 100 - revenuePct;
    const wrap = el('div',
      `rounded-xl border p-4 ${unlocked
        ? 'border-emerald-300/30 bg-emerald-950/25'
        : 'border-stone-600/30 bg-stone-800/30 opacity-70'}`);
    wrap.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 flex-1">
          <div class="font-serif text-base ${unlocked ? 'text-emerald-100' : 'text-stone-300'}">
            成藥自動售賣 <span class="text-sm opacity-55">Auto-sell</span>
          </div>
          <div class="mt-1 text-[11px] ${unlocked ? 'text-emerald-100/50' : 'text-stone-400'}">
            ${unlocked
              ? `新出爐成藥即時售出，收取 ${feePct}% 代售費（收入 ${revenuePct}%）`
              : `Lv.${AUTO_SELL_MEDICINE_LEVEL} 解鎖 · 解鎖後可自動售賣新出爐成藥`}
          </div>
        </div>
      </div>`;

    const toggle = el('button',
      `flex-none rounded-lg border px-4 py-2 text-sm font-medium transition active:scale-[0.97] ${!unlocked
        ? 'cursor-not-allowed border-stone-600/40 bg-stone-700/40 text-stone-400'
        : enabled
          ? 'border-emerald-200/50 bg-[#4f8a5c]/90 text-emerald-50 hover:bg-[#5c9c69]'
          : 'border-amber-200/25 bg-stone-700/60 text-amber-100 hover:bg-stone-600/60'}`,
      unlocked ? (enabled ? '已開啟 On' : '已關閉 Off') : `需 Lv.${AUTO_SELL_MEDICINE_LEVEL}`);
    toggle.disabled = !unlocked;
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', String(enabled));
    toggle.addEventListener('click', () => {
      const r = game.setAutoSellMedicine(!enabled);
      toast(r.msg, r.ok ? 'good' : 'bad');
      if (r.ok) render();
    });
    wrap.firstElementChild.appendChild(toggle);
    return wrap;
  }

  function render() {
    const meds = Object.entries(game.data.medicines)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => {
        const f = FORMULA_BY_ID[id];
        return line({
          zh: f.zh, en: f.en, unit: f.price, count: n, accent: '#c79a3e',
          sellOne: () => sell((a, b) => game.sellMedicine(a, b), id, 1),
          sellAll: () => sell((a, b) => game.sellMedicine(a, b), id, n),
        });
      });

    const raws = Object.entries(game.data.inventory)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => {
        const h = herb(id);
        return line({
          zh: h.zh, en: h.en, unit: h.price, count: n, accent: NATURE[h.nature].color,
          sellOne: () => sell((a, b) => game.sellHerb(a, b), id, 1),
          sellAll: () => sell((a, b) => game.sellHerb(a, b), id, n),
        });
      });

    // Rebuild only when the stock itself changed. Selling fires 'change', and
    // so does every well refill — replacing these rows on each one would take
    // the 賣 button out from under the pointer between press and release.
    const sig = [
      game.level, game.autoSellMedicineEnabled,
      Object.entries(game.data.medicines).sort().flat().join('.'),
      Object.entries(game.data.inventory).sort().flat().join('.'),
    ].join('~');
    rebuildIfStale(body, sig, () => [
      autoSellControl(),
      section('成藥', 'Prepared Medicines', meds),
      section('藥材', 'Raw Herbs', raws),
    ]);

    modal.setSubtitle(`庫存總值 Stock value: ${fmtGold(game.stockValue())} 金 · 金幣 ${fmtGold(game.gold)}`);
  }

  return {
    modal,
    open() { render(); modal.open(); },
    close: () => modal.close(),
    render,
    get isOpen() { return modal.isOpen; },
  };
}
