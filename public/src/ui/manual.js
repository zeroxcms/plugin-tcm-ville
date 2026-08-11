// 本草圖鑑 — 可依藥性與藥味兩軸篩選；未解鎖的藥材只給剪影。

import { createModal, el, fmtTime, propChip } from './dom.js';
import { HERBS } from '../../shared/data/herbs.js';
import { NATURE, NATURE_ORDER, FLAVOUR, FLAVOUR_ORDER, MERIDIAN } from '../../shared/data/properties.js';

export function createManual(game, portraits) {
  const modal = createModal('manual', { title: '本草圖鑑', en: 'Herbal Manual', subtitle: '' });

  const filters = el('div', 'sticky top-0 z-10 -mx-5 mb-3 space-y-2 border-b border-amber-200/15 bg-[#2a2118]/95 px-5 pb-3 pt-1 backdrop-blur sm:-mx-7 sm:px-7');
  const list = el('div', 'space-y-2.5');
  modal.body.append(filters, list);

  const active = { nature: new Set(), flavour: new Set() };

  function chipRow(label, keys, table, bucket) {
    const row = el('div', 'flex flex-wrap items-center gap-1.5');
    row.appendChild(el('span', 'mr-1 w-[6.5rem] flex-none text-[11px] text-amber-100/45 sm:text-xs', label));
    for (const k of keys) {
      const info = table[k];
      const b = el('button',
        'rounded-md border px-2.5 py-1 text-[13px] leading-5 transition sm:text-sm');
      b.textContent = info.zh;
      const paint = () => {
        const on = bucket.has(k);
        b.style.borderColor = on ? info.color : `${info.color}55`;
        b.style.color = on ? '#2a2118' : info.color;
        b.style.background = on ? info.color : `${info.color}14`;
      };
      b.addEventListener('click', () => {
        bucket.has(k) ? bucket.delete(k) : bucket.add(k);
        paint();
        render();
      });
      paint();
      row.appendChild(b);
    }
    return row;
  }

  filters.append(
    chipRow('按藥性（四氣）', NATURE_ORDER, NATURE, active.nature),
    chipRow('按藥味（五味）', FLAVOUR_ORDER, FLAVOUR, active.flavour),
  );

  function row(h) {
    const known = game.isUnlocked(h);
    const nat = NATURE[h.nature];

    const r = el('div',
      `flex gap-3 rounded-xl border p-3 sm:gap-4 sm:p-3.5 ${known
        ? 'border-amber-200/15 bg-stone-800/50'
        : 'border-stone-600/30 bg-stone-800/30'}`);

    const cv = el('canvas', 'h-20 w-20 flex-none rounded-lg bg-stone-900/40 sm:h-24 sm:w-24');
    cv.width = 192; cv.height = 192;
    r.appendChild(cv);
    portraits.register(cv, h, { silhouette: !known });

    const info = el('div', 'min-w-0 flex-1');
    if (!known) {
      info.innerHTML = `
        <div class="font-serif text-xl text-stone-400">？？？</div>
        <div class="mt-1 text-xs text-stone-500">未識之藥 · 需 Lv.${h.unlockLevel} 方能得見</div>`;
      r.appendChild(info);
      return r;
    }

    const heading = el('div', '');
    heading.innerHTML = `
      <div class="flex flex-wrap items-baseline gap-x-2">
        <span class="font-serif text-xl text-amber-100 sm:text-2xl">${h.zh}</span>
        <span class="text-sm text-amber-300/70">${h.py}</span>
      </div>
      <div class="mt-0.5 text-[11px] text-amber-100/45 sm:text-xs">${h.en} · <i>${h.latin}</i></div>`;

    const chips = el('div', 'mt-2 flex flex-wrap gap-1.5');
    chips.appendChild(propChip(`性 ${nat.zh}`, nat.color, ` <span class="opacity-60">${nat.en}</span>`));
    for (const f of h.flavours) {
      const fl = FLAVOUR[f];
      chips.appendChild(propChip(`味 ${fl.zh}`, fl.color, ` <span class="opacity-60">${fl.action}</span>`));
    }
    chips.appendChild(propChip(`歸經 ${h.meridians.map((m) => MERIDIAN[m]).join('·')}`, '#c9b98a'));

    const effect = el('p', 'mt-2 text-[13px] leading-relaxed text-amber-50/80 sm:text-sm', h.effect);
    const stats = el('div', 'mt-1.5 text-[11.5px] tabular-nums text-amber-300/60 sm:text-xs',
      `栽培 ${fmtTime(h.growSec)} · ${h.growWaters} 次澆水 · 每株 ${h.yield} 收 · ${h.price} 金/味 · Lv.${h.unlockLevel} 解鎖`);

    info.append(heading, chips, effect, stats);
    r.appendChild(info);
    return r;
  }

  function render() {
    portraits.clear();
    const shown = HERBS.filter((h) => {
      if (active.nature.size && !active.nature.has(h.nature)) return false;
      if (active.flavour.size && !h.flavours.some((f) => active.flavour.has(f))) return false;
      return true;
    });
    list.replaceChildren(...shown.map(row));
    const known = HERBS.filter((h) => game.isUnlocked(h)).length;
    modal.setSubtitle(`已識藥材 ${known} / ${HERBS.length} · 性味歸經出自歷代本草`
      + (shown.length !== HERBS.length ? ` · 篩出 ${shown.length} 味` : ''));
  }

  return {
    modal,
    open() { render(); modal.open(() => portraits.clear()); },
    close: () => modal.close(),
    get isOpen() { return modal.isOpen; },
  };
}
