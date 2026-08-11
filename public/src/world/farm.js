// 藥田 — the 5×5 grid. Owns the plot meshes and keeps them in step with state.

import * as THREE from 'three';
import { instance, tinted, plantStages } from './models.js';
import { createLabel } from './labels.js';
import { GRID, WILD, EMPTY, GROWING, READY } from '../core/state.js';
import { herb } from '../../shared/data/herbs.js';
import { FORM } from '../../shared/data/properties.js';

const SOIL_DRY = { soil_dry: '#5a3418', soil: '#3d2210' };
const SOIL_WET = { soil_dry: '#3a2110', soil: '#241206' };

export function plotPosition(i) {
  const col = i % GRID;
  const row = Math.floor(i / GRID);
  return new THREE.Vector3(col - (GRID - 1) / 2, 0, row - (GRID - 1) / 2);
}

export function buildFarm(scene) {
  const group = new THREE.Group();
  group.name = 'farm';
  const plots = [];

  for (let i = 0; i < GRID * GRID; i += 1) {
    const g = new THREE.Group();
    g.position.copy(plotPosition(i));

    const soil = tinted('soil_bed', SOIL_DRY);
    const locked = instance('plot_locked');
    locked.visible = false;

    const ring = instance('marker');
    ring.position.y = 0.17;
    ring.scale.setScalar(1.5);
    ring.visible = false;
    ring.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.depthTest = false; o.renderOrder = 15; } });

    const plantHost = new THREE.Group();
    plantHost.position.y = 0.155;

    const label = createLabel();
    label.sprite.position.set(0, 1.05, 0);

    g.add(soil, locked, ring, plantHost, label.sprite);
    g.traverse((o) => { o.userData.plotIndex = i; });
    group.add(g);

    plots.push({
      i, group: g, soil, locked, ring, plantHost, label,
      soilMats: collectMats(soil),
      herbId: null, stage: -1, stages: null, wet: 0,
    });
  }

  scene.add(group);
  return { group, plots, pickTargets: [group] };
}

function collectMats(root) {
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m.name === 'soil' || m.name === 'soil_dry') out.push(m);
    }
  });
  return out;
}

const DRY_COLORS = { soil: new THREE.Color(SOIL_DRY.soil), soil_dry: new THREE.Color(SOIL_DRY.soil_dry) };
const WET_COLORS = { soil: new THREE.Color(SOIL_WET.soil), soil_dry: new THREE.Color(SOIL_WET.soil_dry) };

/** Rebuild a plot's plant when the sown herb changes. */
function setHerb(p, herbId) {
  if (p.herbId === herbId) return;
  p.plantHost.clear();
  p.herbId = herbId;
  p.stage = -1;
  p.stages = null;
  if (!herbId) return;

  const h = herb(herbId);
  const stages = plantStages(FORM[h.form].model, h.colors);
  // Three plants per bed, nudged apart, so a ready plot reads as a crop.
  p.stages = stages.map((node, si) => {
    const holder = new THREE.Group();
    for (const [dx, dz, s, ry] of [[-0.24, -0.16, 1.0, 0.4], [0.22, 0.05, 0.92, 2.1], [-0.02, 0.26, 1.06, 4.0]]) {
      const c = node.clone(true);
      c.position.set(dx, 0, dz);
      c.rotation.y = ry;
      c.scale.setScalar(s);
      holder.add(c);
    }
    holder.visible = false;
    holder.traverse((o) => { o.userData.plotIndex = p.i; });
    p.plantHost.add(holder);
    return holder;
  });
}

/**
 * Push game state into the scene. Cheap enough to run every frame — it only
 * touches things that actually changed.
 */
export function syncFarm(farm, game, dt) {
  const t = Date.now();
  const sel = farm.selected;

  for (const p of farm.plots) {
    const s = game.plots[p.i];

    p.locked.visible = s.state === WILD;
    p.soil.visible = s.state !== WILD;

    setHerb(p, s.state === GROWING || s.state === READY ? s.herbId : null);

    if (p.stages) {
      const stage = game.stageOf(s, t);
      if (stage !== p.stage) {
        p.stages.forEach((h, i) => { h.visible = i === stage; });
        p.stage = stage;
        const shown = p.stages[stage];
        if (shown) { shown.scale.setScalar(0.6); shown.userData.pop = 1; }
      }
      const shown = p.stages[p.stage];
      if (shown && shown.userData.pop > 0) {
        shown.userData.pop = Math.max(0, shown.userData.pop - dt * 3.4);
        const k = 1 - shown.userData.pop;
        shown.scale.setScalar(0.6 + 0.4 * (1 - Math.pow(1 - k, 3)));
      }
      // Ready crops breathe very slightly so the eye lands on them.
      if (shown && s.state === READY) {
        shown.rotation.y = Math.sin(t / 900 + p.i) * 0.05;
      }
    }

    // Wet soil right after a watering, drying back over the segment.
    const wantWet = s.state === GROWING && !s.segDone
      ? Math.max(0, 1 - (t - s.segStart) / 1000 / Math.max(4, game.segmentSec(herb(s.herbId) || {}) * 0.5))
      : 0;
    if (Math.abs(wantWet - p.wet) > 0.01) {
      p.wet = wantWet;
      for (const m of p.soilMats) m.color.lerpColors(DRY_COLORS[m.name], WET_COLORS[m.name], p.wet);
    }

    // 開墾 markers would carpet the whole field, so the ＋ only shows on the
    // bed under the pointer (or the selected one, since touch has no hover).
    const need = game.needs(s);
    const muted = need === 'clear' && farm.hovered !== p.i && sel !== p.i;
    p.label.set(need === 'wait' || muted ? null : need);
    if (p.label.sprite.visible) {
      p.label.sprite.position.y = 1.0 + Math.sin(t / 520 + p.i * 1.3) * 0.07;
    }

    const isSel = sel === p.i;
    const isHover = farm.hovered === p.i;
    p.ring.visible = isSel || isHover;
    if (p.ring.visible) {
      p.ring.rotation.y += dt * 1.6;
      p.ring.scale.setScalar(isSel ? 1.5 : 1.3);
    }
  }
}
