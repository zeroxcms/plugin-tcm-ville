// Tiny DOM helpers + the shared chrome every screen borrows.

import anime from 'animejs';

// anime.js parks its engine while the document is hidden, which leaves a panel
// stuck on its first keyframe if a screen opens in a backgrounded tab.
anime.suspendWhenDocumentHidden = false;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, className, html) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (html != null) n.innerHTML = html;
  return n;
}

// The CMS renders the game inside its own full-screen stacking context. Mount
// every overlay there; a body-level HUD would otherwise sit behind the canvas.
export function mount(node) {
  const root = document.querySelector('[data-tcm-ville-ui]')
    || document.querySelector('[data-tcm-ville-app]')
    || document.body;
  root.appendChild(node);
  return node;
}

export const fmtGold = (n) => n.toLocaleString('en-US');

/**
 * Write innerHTML only when it actually changed.
 *
 * This matters more than it looks: a button whose label is rewritten every
 * frame destroys the very <span> the pointer went down on, and the browser
 * then has no surviving target to fire `click` at. Pressing the padding works,
 * pressing the text does nothing. Guarding the write fixes it outright.
 */
export function setHTML(node, html) {
  if (node.__html === html) return;
  node.__html = html;
  node.innerHTML = html;
}

/**
 * Rebuild a container only when the thing it is built from actually changed.
 *
 * The screens redraw whenever game state moves, which — with a countdown on
 * screen — is several times a second. Rebuilding a list throws away the button
 * the pointer is currently over: the press lands on a node that no longer
 * exists by the time the release happens, so the click never fires and the
 * whole panel visibly flickers.
 *
 * Pass a signature of everything the markup depends on. Same signature, no
 * rebuild. Volatile values that change every tick (timers, progress bars) must
 * NOT go in the signature — update those in place instead.
 */
export function rebuildIfStale(container, signature, build) {
  if (container.__sig === signature) return false;
  container.__sig = signature;
  container.replaceChildren(...build());
  return true;
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- toasts
let toastHost;

export function toast(msg, tone = 'ok') {
  if (!toastHost) {
    toastHost = el('div', 'pointer-events-none fixed left-1/2 top-24 z-50 flex -translate-x-1/2 flex-col items-center gap-2');
    mount(toastHost);
  }
  const tones = {
    ok: 'border-amber-300/60 bg-stone-900/85 text-amber-100',
    bad: 'border-red-400/50 bg-stone-900/85 text-red-200',
    good: 'border-emerald-300/60 bg-stone-900/85 text-emerald-100',
  };
  const n = el('div', `rounded-full border px-5 py-2 text-sm font-medium shadow-xl backdrop-blur ${tones[tone] || tones.ok}`, msg);
  toastHost.appendChild(n);
  anime({
    targets: n,
    opacity: [0, 1, 1, 0],
    translateY: [14, 0, -4, -22],
    duration: 2100,
    easing: 'easeOutCubic',
    complete: () => n.remove(),
  });
}

// ---------------------------------------------------------------- modal shell
const MODAL_BODY = 'max-h-[min(74vh,760px)] overflow-y-auto overscroll-contain px-5 pb-6 pt-1 sm:px-7 tcm-scroll';

/**
 * Every screen — 種子鋪 / 本草圖鑑 / 藥市 / 炮製小屋 — is the same rice-paper
 * panel with a title block and a scrolling body.
 */
export function createModal(id, { title, en, subtitle }) {
  const backdrop = el('div',
    'fixed inset-0 z-40 hidden items-center justify-center bg-stone-950/55 p-3 backdrop-blur-sm sm:p-6');
  backdrop.id = id;

  const panel = el('div',
    'flex w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-300/35 bg-[#2a2118]/95 text-amber-50 shadow-2xl');

  const head = el('div', 'flex items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-7');
  head.innerHTML = `
    <div>
      <h2 class="font-serif text-2xl tracking-wide text-amber-200 sm:text-3xl">
        ${title} <span class="ml-1 text-lg text-amber-300/70 sm:text-xl">${en}</span>
      </h2>
      <p class="mt-1 text-xs text-amber-100/55 sm:text-sm" data-sub>${subtitle || ''}</p>
    </div>`;

  const close = el('button',
    'grid h-10 w-10 flex-none place-items-center rounded-xl border border-amber-200/25 bg-stone-800/70 text-xl text-amber-100 transition hover:border-amber-200/60 hover:bg-stone-700/70',
    '✕');
  close.setAttribute('aria-label', '關閉');
  head.appendChild(close);

  const body = el('div', MODAL_BODY);
  panel.append(head, body);
  backdrop.appendChild(panel);
  mount(backdrop);

  let onClose = null;

  const api = {
    el: backdrop, body, panel,
    get isOpen() { return !backdrop.classList.contains('hidden'); },
    setSubtitle(text) { $('[data-sub]', head).textContent = text; },
    open(cb) {
      onClose = cb || null;
      backdrop.classList.remove('hidden');
      backdrop.classList.add('flex');
      body.scrollTop = 0;
      anime.remove([backdrop, panel]);
      anime({ targets: backdrop, opacity: [0, 1], duration: 160, easing: 'linear' });
      anime({ targets: panel, scale: [0.94, 1], translateY: [18, 0], duration: 320, easing: 'easeOutBack' });
    },
    close() {
      if (!api.isOpen) return;
      anime.remove(panel);
      anime({
        targets: panel,
        scale: 0.95,
        opacity: [1, 0],
        duration: 140,
        easing: 'easeInQuad',
        complete: () => {
          panel.style.opacity = '';
          panel.style.transform = '';
          backdrop.classList.add('hidden');
          backdrop.classList.remove('flex');
          onClose?.();
          onClose = null;
        },
      });
    },
  };

  close.addEventListener('click', () => api.close());
  backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) api.close(); });
  return api;
}

export function closeAllModals() {
  for (const m of $$('[data-modal]')) m.close?.();
}

// ---------------------------------------------------------------- chips
export function propChip(label, color, extra = '') {
  const n = el('span',
    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] leading-5 sm:text-xs');
  n.style.borderColor = `${color}66`;
  n.style.color = color;
  n.style.background = `${color}18`;
  n.innerHTML = `<span class="inline-block h-2 w-2 rounded-full" style="background:${color}"></span>${label}${extra}`;
  return n;
}

export function bump(node) {
  anime.remove(node);
  anime({ targets: node, scale: [1, 1.16, 1], duration: 340, easing: 'easeOutQuad' });
}
