// Camera rig. Two profiles, picked by pointer type:
//   桌機 — 左鍵拖曳平移 · 右鍵旋轉 · 滾輪縮放
//   觸控 — 單指拖曳平移 · 雙指縮放與旋轉
// Taps are reported through onTap so the picker can raycast them.

import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createControls(camera, dom, { isTouch, onTap }) {
  const st = {
    target: new THREE.Vector3(-0.4, 0.2, -1.1),
    theta: -Math.PI * 0.2,
    phi: isTouch ? 0.84 : 0.9,
    dist: isTouch ? 12.5 : 15.5,
  };
  const goal = { ...st, target: st.target.clone() };

  const MIN_D = 5.5, MAX_D = 34;
  const MIN_P = 0.28, MAX_P = 1.32;
  const PAN_LIMIT = 13;

  const pointers = new Map();
  let mode = null;       // 'pan' | 'rotate'
  let last = null;       // {x,y} or pinch snapshot
  let downAt = 0, downPos = null, moved = 0;

  const rel = (e) => {
    const r = dom.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function panBy(dx, dy) {
    // Pan along the ground plane, in screen-relative directions.
    const scale = (goal.dist * 0.0022) * (dom.clientHeight ? 700 / dom.clientHeight : 1);
    const fwd = new THREE.Vector3(-Math.sin(goal.theta), 0, -Math.cos(goal.theta));
    const right = new THREE.Vector3(Math.cos(goal.theta), 0, -Math.sin(goal.theta));
    // Touch is direct manipulation: the town follows the finger vertically.
    // Desktop keeps the reversed, flight-camera style movement.
    const vertical = isTouch ? dy : -dy;
    goal.target.addScaledVector(right, -dx * scale);
    goal.target.addScaledVector(fwd, vertical * scale);
    goal.target.x = clamp(goal.target.x, -PAN_LIMIT, PAN_LIMIT);
    goal.target.z = clamp(goal.target.z, -PAN_LIMIT, PAN_LIMIT);
  }

  function zoomBy(f) { goal.dist = clamp(goal.dist * f, MIN_D, MAX_D); }
  function rotateBy(dt, dp) {
    goal.theta -= dt;
    // Drag up to lift the camera and look down on the town — the way a flying
    // camera reads, rather than the inverted push-the-horizon feel.
    goal.phi = clamp(goal.phi + dp, MIN_P, MAX_P);
  }

  const pinch = () => {
    const [a, b] = [...pointers.values()];
    return {
      d: Math.hypot(a.x - b.x, a.y - b.y),
      a: Math.atan2(b.y - a.y, b.x - a.x),
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
    };
  };

  function onDown(e) {
    // Throws NotFoundError for a pointer the browser isn't tracking; letting it
    // escape would abort the handler and leave the drag dead.
    try { dom.setPointerCapture(e.pointerId); } catch { /* capture is optional */ }
    pointers.set(e.pointerId, rel(e));
    if (pointers.size === 1) {
      mode = e.button === 2 || e.ctrlKey ? 'rotate' : 'pan';
      last = rel(e);
      downAt = performance.now();
      downPos = rel(e);
      moved = 0;
    } else if (pointers.size === 2) {
      mode = 'pinch';
      last = pinch();
    }
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, rel(e));

    if (mode === 'pinch' && pointers.size >= 2) {
      const p = pinch();
      if (last.d > 0) zoomBy(last.d / p.d);
      let da = p.a - last.a;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      goal.theta -= da;
      last = p;
      moved = 999;
      return;
    }

    if (!mode || pointers.size !== 1) return;
    const p = rel(e);
    const dx = p.x - last.x;
    const dy = p.y - last.y;
    moved += Math.hypot(dx, dy);
    if (mode === 'rotate') rotateBy(dx * 0.006, dy * 0.005);
    else panBy(dx, dy);
    last = p;
  }

  function onUp(e) {
    const wasSingle = pointers.size === 1;
    pointers.delete(e.pointerId);
    if (wasSingle && mode !== 'pinch' && moved < 7 && performance.now() - downAt < 600) {
      onTap?.(downPos, e);
    }
    if (pointers.size === 0) { mode = null; last = null; }
    else if (pointers.size === 1) { mode = 'pan'; last = [...pointers.values()][0]; moved = 999; }
  }

  dom.addEventListener('pointerdown', onDown);
  dom.addEventListener('pointermove', onMove);
  dom.addEventListener('pointerup', onUp);
  dom.addEventListener('pointercancel', onUp);
  dom.addEventListener('contextmenu', (e) => e.preventDefault());
  dom.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(1 + clamp(e.deltaY, -120, 120) * 0.0012);
  }, { passive: false });

  // Keyboard nudges, handy on desktop.
  window.addEventListener('keydown', (e) => {
    if (e.target !== document.body) return;
    const step = 42;
    if (e.key === 'ArrowLeft') panBy(step, 0);
    else if (e.key === 'ArrowRight') panBy(-step, 0);
    else if (e.key === 'ArrowUp') panBy(0, step);
    else if (e.key === 'ArrowDown') panBy(0, -step);
    else if (e.key === 'q' || e.key === 'Q') rotateBy(-0.16, 0);
    else if (e.key === 'e' || e.key === 'E') rotateBy(0.16, 0);
    else if (e.key === '+' || e.key === '=') zoomBy(0.9);
    else if (e.key === '-' || e.key === '_') zoomBy(1.1);
  });

  function update(dt) {
    const k = 1 - Math.pow(0.0016, dt);      // frame-rate independent easing
    st.theta += (goal.theta - st.theta) * k;
    st.phi += (goal.phi - st.phi) * k;
    st.dist += (goal.dist - st.dist) * k;
    st.target.lerp(goal.target, k);

    // A portrait phone sees far less of the field at the same distance, so pull
    // back as the viewport narrows — but only so far, or the farm turns into a
    // postage stamp. Distance stays the same number to the player.
    const widen = Math.min(1.5, camera.aspect < 1.4 ? 1.4 / Math.max(0.5, camera.aspect) : 1);
    const d = st.dist * widen;

    const sp = Math.sin(st.phi), cp = Math.cos(st.phi);
    camera.position.set(
      st.target.x + d * sp * Math.sin(st.theta),
      st.target.y + d * cp,
      st.target.z + d * sp * Math.cos(st.theta),
    );
    camera.lookAt(st.target);
  }

  return {
    update,
    frame(pos, dist) {
      goal.target.set(pos.x, 0.2, pos.z);
      if (dist) goal.dist = clamp(dist, MIN_D, MAX_D);
    },
    get distance() { return st.dist; },
  };
}
