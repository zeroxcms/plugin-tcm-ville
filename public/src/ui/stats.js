// 效能面板 — development read-out. Toggle with ` (backquote) or F2, or start
// with ?stats in the URL. Hidden by default; costs nothing while hidden.

import { el } from './dom.js';

const HISTORY = 90;

export function createStats(renderer, stage) {
  const root = el('div',
    'pointer-events-none fixed bottom-3 left-3 z-[55] hidden w-56 rounded-xl border border-emerald-300/25 bg-stone-950/85 p-3 font-mono text-[11px] leading-[1.5] text-emerald-100/85 shadow-2xl backdrop-blur');

  const spark = el('canvas', 'mb-2 h-8 w-full rounded bg-stone-900/70');
  spark.width = HISTORY * 2;
  spark.height = 32;
  const sctx = spark.getContext('2d');

  const rows = el('dl', 'grid grid-cols-[auto_1fr] gap-x-3');
  root.append(spark, rows);
  document.body.appendChild(root);

  const fields = ['fps', 'frame', 'cpu', 'gpu-wait', 'draws', 'tris', 'geo', 'tex', 'prog', 'heap', 'bloom', 'exposure'];
  const cells = {};
  for (const f of fields) {
    const dt = el('dt', 'text-emerald-300/45', f);
    const dd = el('dd', 'text-right tabular-nums', '—');
    rows.append(dt, dd);
    cells[f] = dd;
  }

  root.appendChild(el('div', 'mt-2 border-t border-emerald-300/15 pt-1.5 text-[10px] text-emerald-300/35',
    '` toggle · B bloom · [ ] exposure'));

  const times = new Float32Array(HISTORY);
  const cpuTimes = new Float32Array(HISTORY);
  let head = 0;
  let acc = 0;
  let frames = 0;
  let fps = 0;
  let cpuMs = 0;
  let visible = new URLSearchParams(location.search).has('stats');

  function paint() {
    root.classList.toggle('hidden', !visible);
  }
  paint();

  window.addEventListener('keydown', (e) => {
    if (e.key === '`' || e.key === 'F2') { visible = !visible; paint(); return; }
    if (!visible || !stage) return;
    if (e.key === 'b' || e.key === 'B') stage.bloom = !stage.bloom;
    else if (e.key === '[') stage.exposure = Math.max(0.4, stage.exposure - 0.06);
    else if (e.key === ']') stage.exposure = Math.min(2.5, stage.exposure + 0.06);
  });

  function drawSpark() {
    const w = spark.width, h = spark.height;
    sctx.clearRect(0, 0, w, h);
    // 16.7ms budget line
    sctx.strokeStyle = 'rgba(250,204,21,0.35)';
    sctx.beginPath();
    const budgetY = h - (16.7 / 50) * h;
    sctx.moveTo(0, budgetY);
    sctx.lineTo(w, budgetY);
    sctx.stroke();

    sctx.strokeStyle = 'rgba(110,231,183,0.9)';
    sctx.lineWidth = 1.5;
    sctx.beginPath();
    for (let i = 0; i < HISTORY; i += 1) {
      const v = times[(head + i) % HISTORY];
      const x = (i / (HISTORY - 1)) * w;
      const y = h - Math.min(1, v / 50) * h;
      i === 0 ? sctx.moveTo(x, y) : sctx.lineTo(x, y);
    }
    sctx.stroke();

    sctx.strokeStyle = 'rgba(125,211,252,0.55)';
    sctx.lineWidth = 1;
    sctx.beginPath();
    for (let i = 0; i < HISTORY; i += 1) {
      const v = cpuTimes[(head + i) % HISTORY];
      const x = (i / (HISTORY - 1)) * w;
      const y = h - Math.min(1, v / 50) * h;
      i === 0 ? sctx.moveTo(x, y) : sctx.lineTo(x, y);
    }
    sctx.stroke();
  }

  return {
    get visible() { return visible; },
    /** Call right after the work of a frame is submitted. */
    sample(dtMs, cpu) {
      times[head] = dtMs;
      cpuTimes[head] = cpu;
      head = (head + 1) % HISTORY;
      cpuMs = cpuMs * 0.9 + cpu * 0.1;

      frames += 1;
      acc += dtMs;
      if (acc < 500) return;
      fps = (frames * 1000) / acc;
      acc = 0;
      frames = 0;
      if (!visible) return;

      const info = renderer.info;
      cells.fps.textContent = fps.toFixed(0);
      cells.frame.textContent = `${(1000 / Math.max(1, fps)).toFixed(1)} ms`;
      cells.cpu.textContent = `${cpuMs.toFixed(1)} ms`;
      cells['gpu-wait'].textContent = `${Math.max(0, 1000 / Math.max(1, fps) - cpuMs).toFixed(1)} ms`;
      cells.draws.textContent = info.render.calls;
      cells.tris.textContent = info.render.triangles.toLocaleString('en-US');
      cells.geo.textContent = info.memory.geometries;
      cells.tex.textContent = info.memory.textures;
      cells.prog.textContent = info.programs?.length ?? '—';
      const mem = performance.memory;
      cells.heap.textContent = mem ? `${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'n/a';
      if (stage) {
        cells.bloom.textContent = stage.bloom ? 'on' : 'off';
        cells.exposure.textContent = stage.exposure.toFixed(2);
      }

      // Colour the frame time by how close it is to a 60fps budget.
      cells.fps.className = `text-right tabular-nums ${fps >= 55 ? 'text-emerald-300' : fps >= 30 ? 'text-amber-300' : 'text-red-400'}`;
      drawSpark();
    },
  };
}
