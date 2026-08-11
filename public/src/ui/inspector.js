// 藥田明細 — the card that appears when a bed is selected.
// On touch this is what makes the two-step safe: first touch selects and shows
// this, second touch (or the button here) actually spends something.
//
// The DOM skeleton is built once and only its contents change. The action
// button in particular is never replaced: the game state ticks several times a
// second, and rebuilding the button under the pointer swallowed the click.

import anime from 'animejs';
import { el, fmtTime, setHTML } from './dom.js';
import { WILD, EMPTY, READY, CLEAR_COST } from '../core/state.js';
import { herb } from '../../shared/data/herbs.js';
import { NATURE, FLAVOUR } from '../../shared/data/properties.js';

const VERB = {
  clear: ['開墾 Clear', 'bg-[#7a5a2e]/90 border-amber-900/40 text-amber-50'],
  sow: ['播種 Sow', 'bg-[#c79a3e]/90 border-amber-200/50 text-stone-900'],
  water: ['澆水 Water', 'bg-[#3f7fa8]/90 border-sky-200/45 text-sky-50'],
  harvest: ['收成 Harvest', 'bg-[#4f8a5c]/90 border-emerald-200/45 text-emerald-50'],
};

const ACT_BASE = 'mt-3 w-full select-none rounded-lg border px-3 py-2.5 text-sm font-semibold transition active:scale-[0.97]';

export function createInspector(game, onAct) {
  const root = el('div',
    'pointer-events-none fixed bottom-56 left-1/2 z-30 hidden w-[min(24rem,92vw)] -translate-x-1/2 sm:bottom-20');
  const card = el('div',
    'pointer-events-auto select-none rounded-2xl border border-amber-200/25 bg-[#2a2118]/93 p-4 text-amber-50 shadow-2xl backdrop-blur');

  const head = el('div', 'flex items-start justify-between gap-3');
  const title = el('div', '');
  const cell = el('span', 'mt-1 flex-none rounded-md bg-stone-900/50 px-2 py-0.5 text-[11px] tabular-nums text-amber-100/45');
  head.append(title, cell);

  const detail = el('div', '');

  const act = el('button', ACT_BASE, '');
  act.addEventListener('click', () => { if (index !== null) onAct(index); });

  card.append(head, detail, act);
  root.appendChild(card);
  document.body.appendChild(root);

  let index = null;

  function render() {
    if (index === null) return;
    const s = game.plots[index];
    const need = game.needs(s);

    cell.textContent = `田 ${Math.floor(index / 5) + 1}-${(index % 5) + 1}`;

    if (s.state === WILD) {
      setHTML(title, '<span class="font-serif text-xl text-amber-100">生地</span> <span class="text-sm text-amber-100/45">Wild plot</span>');
      setHTML(detail, `<p class="mt-1 text-[13px] text-amber-100/60">尚未開墾。清出一塊藥田要 ${CLEAR_COST} 金。</p>`);
    } else if (s.state === EMPTY) {
      setHTML(title, '<span class="font-serif text-xl text-amber-100">空田</span> <span class="text-sm text-amber-100/45">Empty bed</span>');
      setHTML(detail, '<p class="mt-1 text-[13px] text-amber-100/60">已開墾，等一味藥材。</p>');
    } else {
      const h = herb(s.herbId);
      const nat = NATURE[h.nature];
      const flav = h.flavours.map((f) => FLAVOUR[f].zh).join('');
      const frac = game.growthFrac(s);
      const left = game.segmentRemaining(s);

      setHTML(title, `<span class="font-serif text-xl text-amber-100">${h.zh}</span>
        <span class="text-sm text-amber-300/65">${h.py}</span>`);
      setHTML(detail, `
        <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]">
          <span style="color:${nat.color}">性 ${nat.zh}</span>
          <span class="text-amber-100/30">·</span>
          <span class="text-amber-100/70">味 ${flav}</span>
          <span class="text-amber-100/30">·</span>
          <span class="text-amber-100/55">澆水 ${s.watered}/${h.growWaters}</span>
        </div>
        <div class="mt-2 h-2 overflow-hidden rounded-full bg-stone-900/60">
          <div data-bar class="h-full rounded-full bg-gradient-to-r from-lime-500 to-amber-300"></div>
        </div>
        <p data-note class="mt-1.5 text-[12px] text-amber-100/50"></p>`);

      // Volatile values live outside setHTML so the bar animates smoothly.
      detail.querySelector('[data-bar]').style.width = `${(frac * 100).toFixed(1)}%`;
      detail.querySelector('[data-note]').textContent = s.state === READY
        ? `已熟 · 可收 ${h.yield} 份，＋${h.xp} XP`
        : left > 0 ? `這一段還需 ${fmtTime(left)}` : '正等一桶水';
    }

    if (need === 'wait') {
      act.style.display = 'none';
    } else {
      const [label, cls] = VERB[need];
      act.style.display = '';
      act.textContent = label;
      act.className = `${ACT_BASE} ${cls}`;
    }
  }

  return {
    get index() { return index; },
    show(i) {
      const wasHidden = root.classList.contains('hidden');
      index = i;
      render();
      if (wasHidden) {
        root.classList.remove('hidden');
        anime.remove(card);
        anime({ targets: card, opacity: [0, 1], translateY: [16, 0], duration: 260, easing: 'easeOutCubic' });
      }
    },
    hide() {
      index = null;
      root.classList.add('hidden');
    },
    render,
  };
}
