// 抬頭顯示 — purse, level, well, and the row of buttons down the right edge.

import anime from 'animejs';
import { $, el, fmtGold, fmtTime, bump, mount, setHTML } from './dom.js';
import {
  AUTO_HARVEST_LEVEL, AUTO_SEED_LEVEL, AUTO_WATER_LEVEL, EMPTY, GROWING, READY,
} from '../core/state.js';

const BTN = 'pointer-events-auto w-full truncate whitespace-nowrap rounded-xl border px-3.5 py-2.5 text-left text-[13px] font-medium tracking-wide shadow-lg backdrop-blur transition active:scale-[0.97] disabled:opacity-45 disabled:active:scale-100 sm:px-4 sm:text-[15px]';
const BTN_WOOD = `${BTN} border-amber-900/40 bg-[#7a5a2e]/85 text-amber-50 hover:bg-[#8a6836]/90`;
const BTN_GOLD = `${BTN} border-amber-200/50 bg-[#c79a3e]/90 text-stone-900 hover:bg-[#d8ab4a]/90`;
const BTN_JADE = `${BTN} border-emerald-200/40 bg-[#4f8a5c]/85 text-emerald-50 hover:bg-[#5c9c69]/90`;

export function createHud(game, actions) {
  // Sits above the screen backdrops (z-40) so you can jump straight from the
  // manual to the market without closing anything first.
  const root = el('div', 'pointer-events-none fixed inset-0 z-[45] select-none');

  // ---- top-left readouts -------------------------------------------------
  const pill = 'flex items-center gap-2 rounded-full border border-amber-900/40 bg-[#3a2c1c]/80 px-4 py-1.5 text-amber-50 shadow-lg backdrop-blur';
  const top = el('div', 'absolute left-3 top-3 flex flex-wrap items-center gap-2 sm:left-5 sm:top-5 sm:gap-3');
  top.innerHTML = `
    <div class="${pill}">
      <span class="text-amber-300/80 text-xs sm:text-sm">金</span>
      <span data-gold class="font-semibold tabular-nums text-sm sm:text-lg">0</span>
    </div>
    <div class="${pill} min-w-[9.5rem] sm:min-w-[12rem]">
      <span data-lvl class="text-xs font-semibold sm:text-sm">Lv.1</span>
      <span class="relative h-2 flex-1 overflow-hidden rounded-full bg-stone-900/70">
        <span data-xpbar class="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-400 to-amber-200" style="width:0%"></span>
      </span>
    </div>
    <button data-well class="${pill} pointer-events-auto min-w-[10rem] cursor-pointer transition hover:border-sky-300/60 hover:bg-[#46362180] sm:min-w-[12.5rem]">
      <span class="text-sky-300/85 text-xs sm:text-sm">水</span>
      <span data-water class="w-6 text-right font-semibold tabular-nums text-xs sm:text-sm">0</span>
      <span class="relative h-2 flex-1 overflow-hidden rounded-full bg-stone-900/70">
        <span data-waterbar class="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-500 to-sky-300" style="width:0%"></span>
      </span>
      <span data-watertick class="w-8 text-right text-[10px] tabular-nums text-sky-200/60 sm:text-xs"></span>
      <span data-welllv class="rounded-full bg-sky-500/25 px-1.5 text-[10px] font-semibold text-sky-200 sm:text-[11px]">井1</span>
    </button>`;

  // ---- right-hand button stack ------------------------------------------
  // Narrow screens get a two-column tray above the hint bar; from sm up it is
  // the right-hand stack the concept renders show.
  const side = el('div',
    'absolute inset-x-2 bottom-14 grid grid-cols-2 gap-1.5 '
    + 'sm:inset-x-auto sm:bottom-auto sm:right-5 sm:top-5 sm:flex sm:w-52 sm:flex-col sm:gap-2.5');
  const mk = (cls, label, key) => {
    const b = el('button', cls, label);
    b.dataset.key = key;
    b.addEventListener('click', () => actions[key]?.(b));
    side.appendChild(b);
    return b;
  };
  const bMarket = mk(BTN_GOLD, '藥草店 <span class="opacity-70">Market</span>', 'market');
  const bBrew = mk(BTN_JADE, '炮製小屋 <span class="opacity-70">Brew</span>', 'brew');
  const bSeeds = mk(BTN_WOOD, '種子鋪 <span class="opacity-70">Seeds</span>', 'seeds');
  // Hidden until 自動播種 is learned — there is nothing for the plan to drive
  // before that, and the tray is only two columns wide on a phone.
  const bSeedPlan = mk(BTN_WOOD, '播種計劃 <span class="opacity-70">Plan</span>', 'seedPlan');
  const bManual = mk(BTN_WOOD, '本草圖鑑 <span class="opacity-70">Manual</span>', 'manual');
  const bWater = mk(BTN_WOOD, '全部澆水 <span class="opacity-70">Water all</span>', 'waterAll');
  const bHarvest = mk(BTN_WOOD, '全部收成 <span class="opacity-70">Harvest all</span>', 'harvestAll');

  // ---- bottom hint -------------------------------------------------------
  const hint = el('div',
    'absolute bottom-2 left-1/2 max-w-[96vw] -translate-x-1/2 truncate rounded-full border border-amber-900/35 bg-[#3a2c1c]/75 px-4 py-1.5 text-center text-[10px] text-amber-100/70 shadow-lg backdrop-blur sm:bottom-5 sm:px-6 sm:py-2 sm:text-sm');
  root.append(top, side, hint);
  mount(root);

  const gold = $('[data-gold]', top);
  const lvl = $('[data-lvl]', top);
  const xpbar = $('[data-xpbar]', top);
  const water = $('[data-water]', top);
  const waterbar = $('[data-waterbar]', top);
  const watertick = $('[data-watertick]', top);
  const welllv = $('[data-welllv]', top);
  $('[data-well]', top).addEventListener('click', () => actions.well?.());

  let lastGold = null;
  let lastLevel = null;
  let lastWellLevel = null;

  function render() {
    const g = game.gold;
    if (g !== lastGold) {
      gold.textContent = fmtGold(g);
      if (lastGold !== null) bump(gold);
      lastGold = g;
    }

    const p = game.levelProgress();
    if (p.lvl !== lastLevel) {
      lvl.textContent = `Lv.${p.lvl}`;
      if (lastLevel !== null) bump(lvl);
      lastLevel = p.lvl;
    }
    xpbar.style.width = `${(p.frac * 100).toFixed(1)}%`;

    const w = game.water;
    const wellMax = game.waterMax;
    const wellRegen = game.waterRegenSec;
    water.textContent = w;
    waterbar.style.width = `${(w / wellMax) * 100}%`;
    if (w >= wellMax) {
      watertick.textContent = '滿';
    } else {
      const since = (Date.now() - game.data.waterAt) / 1000;
      watertick.textContent = fmtTime(wellRegen - (since % wellRegen));
    }

    const wl = game.data.wellLevel;
    if (wl !== lastWellLevel) {
      welllv.textContent = `井${wl}`;
      if (lastWellLevel !== null) bump(welllv);
      lastWellLevel = wl;
    }

    const thirsty = game.plots.filter((x) => x.state === GROWING && x.segDone).length;
    const ripe = game.plots.filter((x) => x.state === READY).length;
    const autoWater = game.level >= AUTO_WATER_LEVEL;
    const autoHarvest = game.level >= AUTO_HARVEST_LEVEL;
    bWater.disabled = thirsty === 0 || w < 1;
    setHTML(bWater, `全部澆水 <span class="opacity-70">Water all</span>`
      + `${autoWater ? ' <span class="ml-1 rounded-full bg-emerald-500/80 px-1.5 text-[11px] text-white">自動</span>' : ''}`
      + `${thirsty ? ` <span class="ml-1 rounded-full bg-sky-500/80 px-1.5 text-[11px] text-white">${thirsty}</span>` : ''}`);
    bHarvest.disabled = ripe === 0;
    setHTML(bHarvest, `全部收成 <span class="opacity-70">Harvest all</span>`
      + `${autoHarvest ? ' <span class="ml-1 rounded-full bg-emerald-500/80 px-1.5 text-[11px] text-white">自動</span>' : ''}`
      + `${ripe ? ` <span class="ml-1 rounded-full bg-amber-400/90 px-1.5 text-[11px] text-stone-900">${ripe}</span>` : ''}`);

    const autoSeed = game.level >= AUTO_SEED_LEVEL;
    bSeedPlan.style.display = autoSeed ? '' : 'none';
    if (autoSeed) {
      const planned = game.seedPlan.length;
      const idle = game.plots.filter((x) => x.state === EMPTY).length;
      setHTML(bSeedPlan, '播種計劃 <span class="opacity-70">Plan</span>'
        + `${planned
          ? ` <span class="ml-1 rounded-full bg-emerald-500/80 px-1.5 text-[11px] text-white">${planned}</span>`
          : ' <span class="ml-1 rounded-full bg-red-500/80 px-1.5 text-[11px] text-white">未設</span>'}`
        + `${planned && idle ? ` <span class="ml-1 rounded-full bg-amber-400/90 px-1.5 text-[11px] text-stone-900">空${idle}</span>` : ''}`);
    }

    const brews = game.data.brewing;
    const readyBrews = brews.filter((brew) => game.brewRemaining(brew) <= 0).length;
    const nextBrew = brews.length ? Math.min(...brews.map((brew) => game.brewRemaining(brew))) : 0;
    const occupancy = game.brewCapacity() > 1
      ? ` <span class="ml-1 text-[11px] text-emerald-100/55">${brews.length}/${game.brewCapacity()}</span>`
      : '';
    setHTML(bBrew, brews.length
      ? (readyBrews
        ? `炮製小屋 <span class="opacity-70">Brew</span> <span class="ml-1 rounded-full bg-amber-400/90 px-1.5 text-[11px] text-stone-900">出爐${readyBrews > 1 ? ` ×${readyBrews}` : ''}</span>${occupancy}`
        : `炮製小屋 <span class="opacity-70">Brew</span> <span class="ml-1 tabular-nums text-emerald-100/80">${fmtTime(nextBrew)}</span>${occupancy}`)
      : '炮製小屋 <span class="opacity-70">Brew</span>');

    const stock = Object.values(game.data.inventory).reduce((a, n) => a + n, 0)
      + Object.values(game.data.medicines).reduce((a, n) => a + n, 0);
    setHTML(bMarket, `藥草店 <span class="opacity-70">Market</span>${stock ? ` <span class="ml-1 rounded-full bg-stone-900/45 px-1.5 text-[11px]">${stock}</span>` : ''}`);
  }

  return {
    root,
    render,
    setHint(text) { hint.innerHTML = text; },
    showHint(on) { hint.style.display = on ? '' : 'none'; },
    showButtons(on) { side.style.display = on ? '' : 'none'; },
    showStatus(on) { top.style.display = on ? '' : 'none'; },
    flashLevel(n) {
      const card = el('div',
        'pointer-events-none fixed left-1/2 top-1/3 z-50 -translate-x-1/2 rounded-2xl border border-amber-300/60 bg-[#2a2118]/92 px-8 py-5 text-center shadow-2xl');
      card.innerHTML = `<div class="font-serif text-3xl text-amber-200">升級 Lv.${n}</div>
        <div class="mt-1 text-xs tracking-[0.24em] text-amber-100/60">LEVEL UP · 新藥材已解鎖</div>`;
      mount(card);
      anime({
        targets: card,
        opacity: [0, 1, 1, 0],
        scale: [0.85, 1.04, 1, 1],
        translateY: [10, 0, 0, -18],
        duration: 2200,
        easing: 'easeOutCubic',
        complete: () => card.remove(),
      });
    },
    buttons: { bMarket, bBrew, bSeeds, bSeedPlan, bManual, bWater, bHarvest },
  };
}
