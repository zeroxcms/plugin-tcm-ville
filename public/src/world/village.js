// 本草小鎮 — 藥王亭、炮製小屋、藥草店與水井圍著一片 5×5 的藥田。
// Buildings are clickable: each carries userData.building so the raycaster can
// open the right screen.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { instance } from './models.js';
import { GRID } from '../core/state.js';

const HALF = GRID / 2; // farm spans -2.5..2.5

function place(group, name, x, z, ry = 0, s = 1) {
  const o = instance(name);
  o.position.set(x, 0, z);
  o.rotation.y = ry;
  if (s !== 1) o.scale.setScalar(s);
  group.add(o);
  return o;
}

// Deterministic scatter so the town looks the same every session.
function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Flattens a group of static, share-a-material props into one mesh per
 * material. Scattering ~200 trees and grass tufts costs ~900 draw calls
 * otherwise, which is the single biggest thing between this and a phone
 * holding 60fps. Nothing baked here ever moves or gets picked.
 */
function bake(group) {
  group.updateWorldMatrix(true, true);

  // Each model prototype owns its own material objects, so a tree's "foliage"
  // and a shrub's "foliage" are distinct even when identical. Key on the look,
  // not the instance, and the whole wood collapses into one draw.
  const byMaterial = new Map();
  const canonical = new Map();
  const dedupe = (m) => {
    const key = `${m.name}|${m.color.getHexString()}|${m.side}`;
    if (!canonical.has(key)) canonical.set(key, m);
    return canonical.get(key);
  };

  group.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    // The glTF exporter only writes POSITION and NORMAL; drop anything else so
    // every geometry going into a merge has an identical attribute set.
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
    }
    geo.applyMatrix4(o.matrixWorld);
    const mat = dedupe(o.material);
    const list = byMaterial.get(mat);
    list ? list.push(geo) : byMaterial.set(mat, [geo]);
  });

  group.clear();

  for (const [material, geos] of byMaterial) {
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return byMaterial.size;
}

export function buildVillage(scene) {
  const g = new THREE.Group();
  g.name = 'village';
  const clickable = [];

  // Scenery that never moves and is never picked gets merged at the end.
  const statics = new THREE.Group();
  statics.name = 'scenery';

  const tag = (obj, building) => {
    obj.traverse((o) => { o.userData.building = building; });
    clickable.push(obj);
    return obj;
  };

  // --- 藥王亭 Pagoda: the manual lives here -------------------------------
  tag(place(g, 'pagoda', -6.2, -5.4, Math.PI * 0.12), 'manual');

  // --- 炮製小屋 Brew hut --------------------------------------------------
  tag(place(g, 'hut', -0.6, -7.4, -Math.PI * 0.04), 'brew');
  place(statics, 'crock_pile', 1.9, -6.4, 0.4);

  // --- 藥草店 Herb stall: market -----------------------------------------
  tag(place(g, 'stall', 4.6, -6.2, -Math.PI * 0.06), 'market');

  // --- 水井 Well: the only truly scarce thing in this town ----------------
  const well = tag(place(g, 'well', -5.4, 0.4, Math.PI * 0.18), 'well');
  well.name = 'well';
  const wellAnchor = well.position.clone();

  // Barrels that appear as the well is dug deeper, so an upgrade is visible in
  // the world and not just in the HUD. Index 0 is always out.
  const wellBarrels = [
    place(g, 'barrel', -4.3, 1.7, 0.3),
    place(g, 'barrel', -3.75, 2.35, -0.5),
    place(g, 'barrel', -4.9, 2.5, 1.1),
    place(g, 'barrel', -6.4, 2.0, 0.8),
    place(g, 'barrel', -6.7, 1.0, -0.4),
  ];

  /** Scale the well a touch and reveal a barrel per tier. */
  const setWellLevel = (level) => {
    const n = Math.max(1, Math.min(wellBarrels.length, level));
    well.scale.setScalar(1 + (n - 1) * 0.045);
    wellBarrels.forEach((b, i) => { b.visible = i < n; });
  };
  setWellLevel(1);

  // --- 種子鋪 marker: a small stall-side crock pile ------------------------
  const seedSpot = tag(place(g, 'crock_pile', 3.0, -4.3, -0.5), 'seeds');
  seedSpot.name = 'seed_shop';

  // --- 石板小路 Path from the hut down to the field ------------------------
  const path = [
    [-2.2, -5.6], [-1.7, -4.8], [-1.4, -4.0], [-1.5, -3.2], [-2.0, -2.6],
    [-2.6, -2.1], [-3.2, -1.5], [-3.6, -0.7], [-3.9, 0.2],
    [0.4, -5.2], [1.1, -4.6], [1.8, -4.1], [2.5, -3.7], [3.2, -3.4],
    [-0.8, -4.4], [-0.2, -3.9],
  ];
  const r = rng(7);
  for (const [x, z] of path) place(statics, 'path_slab', x, z, r() * Math.PI, 0.9 + r() * 0.35);

  // --- 圍籬 Fence around the field ----------------------------------------
  for (let i = 0; i < GRID; i += 1) {
    const t = -HALF + 0.5 + i;
    place(statics, 'fence', t, -HALF - 0.08, 0);
    place(statics, 'fence', t, HALF + 0.08, 0);
    place(statics, 'fence', -HALF - 0.08, t, Math.PI / 2);
    place(statics, 'fence', HALF + 0.08, t, Math.PI / 2);
  }

  // --- 林木與雜物 Scatter, kept clear of the field and the buildings -------
  const blocked = (x, z) => {
    if (Math.abs(x) < HALF + 1.6 && Math.abs(z) < HALF + 1.6) return true;      // field
    const near = [[-6.2, -5.4, 3.4], [-0.6, -7.4, 3.2], [4.6, -6.2, 3.4], [-5.4, 0.4, 2.2], [3.0, -4.3, 1.4]];
    return near.some(([bx, bz, rr]) => Math.hypot(x - bx, z - bz) < rr);
  };

  const scatter = (name, count, min, max, scaleLo, scaleHi, seed) => {
    const rr = rng(seed);
    let made = 0;
    for (let guard = 0; guard < count * 40 && made < count; guard += 1) {
      const a = rr() * Math.PI * 2;
      const d = min + rr() * (max - min);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (blocked(x, z)) continue;
      place(statics, name, x, z, rr() * Math.PI * 2, scaleLo + rr() * (scaleHi - scaleLo));
      made += 1;
    }
  };

  scatter('tree', 26, 9, 24, 0.85, 1.45, 11);
  scatter('shrub', 22, 6, 20, 0.7, 1.25, 23);
  scatter('rock', 16, 6, 22, 0.6, 1.3, 37);
  scatter('flower_bush', 18, 6, 19, 0.7, 1.15, 51);
  scatter('mushroom', 14, 6, 18, 0.8, 1.4, 67);
  scatter('grass_tuft', 90, 4.6, 22, 0.7, 1.5, 83);

  const batches = bake(statics);
  g.add(statics);

  scene.add(g);
  return { group: g, clickable, batches, wellAnchor, setWellLevel };
}
