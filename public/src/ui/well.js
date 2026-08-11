// 水井 — the one building you level up. Water is the game's real currency, so
// this screen is mostly about showing what a deeper well actually buys you.

import { createModal, el, fmtGold, rebuildIfStale, setHTML, toast } from './dom.js';
import { WELL_TIERS, MAX_WELL_LEVEL } from '../core/state.js';

const ACT_BASE = 'mt-3 w-full select-none rounded-lg border px-3 py-2.5 text-sm font-semibold transition active:scale-[0.97]';

export function createWell(game, onUpgrade) {
  const modal = createModal('well', { title: '水井', en: 'The Well', subtitle: '' });

  const summary = el('div', 'mb-4 rounded-xl border border-sky-300/25 bg-sky-950/30 p-4');
  const readout = el('div', '');
  // Built once and never replaced. The well refills on a timer, so 'change'
  // fires every few seconds — rebuilding this would eat the click.
  const act = el('button', ACT_BASE, '');
  act.addEventListener('click', () => {
    const r = game.upgradeWell();
    toast(r.msg, r.ok ? 'good' : 'bad');
    // r carries the new wellLevel; hand the caller the tier it now names.
    if (r.ok) { onUpgrade?.(game.wellTier); render(); }
  });
  summary.append(readout, act);

  const ladder = el('div', 'space-y-2');
  modal.body.append(summary, ladder);

  function renderSummary() {
    const tier = game.wellTier;
    const next = game.wellNext();
    const blocker = game.wellBlocker();
    const perMin = (60 / tier.regenSec).toFixed(1);

    setHTML(readout, `
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div class="font-serif text-2xl text-sky-100">${tier.zh}
            <span class="text-base text-sky-300/60">${tier.en}</span></div>
          <div class="mt-0.5 text-[11px] tracking-widest text-sky-200/40">
            LV.${tier.level} / ${MAX_WELL_LEVEL}
          </div>
        </div>
        <dl class="grid grid-cols-3 gap-x-5 text-right text-[12px] text-sky-100/60">
          <div><dt>蓄水</dt><dd class="tabular-nums text-lg text-sky-100">${tier.max}</dd></div>
          <div><dt>回水</dt><dd class="tabular-nums text-lg text-sky-100">${tier.regenSec}s</dd></div>
          <div><dt>每分</dt><dd class="tabular-nums text-lg text-sky-100">${perMin}</dd></div>
        </dl>
      </div>
      <div class="mt-3 h-2 overflow-hidden rounded-full bg-stone-900/60">
        <div class="h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-300"
             style="width:${((game.water / tier.max) * 100).toFixed(1)}%"></div>
      </div>
      <div class="mt-1 text-[11px] tabular-nums text-sky-200/45">目前 ${game.water} / ${tier.max} 桶</div>`);

    if (!next) {
      act.textContent = '井已鑿到底了，再深便是石';
      act.disabled = true;
      act.className = `${ACT_BASE} cursor-default border-sky-300/20 bg-sky-950/40 text-sky-100/45`;
      return;
    }

    act.textContent = blocker === 'level' ? `需 Lv.${next.reqLevel} 方能修井`
      : blocker === 'gold' ? `尚缺 ${fmtGold(next.cost - game.gold)} 金`
        : `修井為${next.zh} · ${fmtGold(next.cost)} 金`;
    act.disabled = !!blocker;
    act.className = `${ACT_BASE} ${blocker
      ? 'cursor-not-allowed border-stone-600/40 bg-stone-700/40 text-stone-400'
      : 'border-sky-200/50 bg-[#3f7fa8]/90 text-sky-50 hover:bg-[#4a91bd]'}`;
  }

  function tierRow(t) {
    const cur = t.level === game.wellTier.level;
    const done = t.level < game.wellTier.level;

    const r = el('div',
      `flex items-center gap-3 rounded-lg border px-3 py-2.5 ${cur
        ? 'border-sky-300/50 bg-sky-500/10'
        : done ? 'border-emerald-300/20 bg-stone-800/40' : 'border-stone-600/30 bg-stone-800/25'}`);

    r.innerHTML = `
      <span class="grid h-7 w-7 flex-none place-items-center rounded-full text-[11px] font-semibold ${cur
        ? 'bg-sky-400 text-stone-900' : done ? 'bg-emerald-500/70 text-stone-900' : 'bg-stone-700 text-stone-400'}">
        ${done ? '✓' : t.level}
      </span>
      <div class="min-w-0 flex-1">
        <div class="truncate text-sm ${cur ? 'text-sky-100' : 'text-amber-100/70'}">
          ${t.zh} <span class="text-[11px] opacity-50">${t.en}</span>
        </div>
        <div class="text-[11px] tabular-nums text-amber-100/40">
          蓄水 ${t.max} · 每 ${t.regenSec}s 回一桶${t.cost ? ` · ${fmtGold(t.cost)} 金 · 需 Lv.${t.reqLevel}` : ' · 起始'}
        </div>
      </div>`;
    return r;
  }

  function render() {
    renderSummary();
    // Only the current tier changes what these rows look like; the water level
    // ticking up must not rebuild them.
    rebuildIfStale(ladder, String(game.wellTier.level), () => [
      el('h3', 'mb-1 text-sm font-medium tracking-wide text-sky-300/70', '井之階 <span class="text-amber-100/35">Tiers</span>'),
      ...WELL_TIERS.map(tierRow),
    ]);
    modal.setSubtitle(`水是這座小鎮唯一真正稀缺的東西 · 金幣 ${fmtGold(game.gold)}`);
  }

  return {
    modal,
    open() { render(); modal.open(); },
    close: () => modal.close(),
    render,
    get isOpen() { return modal.isOpen; },
  };
}
