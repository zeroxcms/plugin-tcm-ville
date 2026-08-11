// GLB cache. Every model in assets/models is flat-shaded low poly with no
// textures — just named materials — so re-colouring a herb is a matter of
// swapping three material colours.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DIR = '/admin/plugins/tcm-ville/game/assets/models/';
const loader = new GLTFLoader();
const protos = new Map();

export const PROPS = [
  'soil_bed', 'plot_locked', 'marker', 'fence', 'path_slab',
  'pagoda', 'hut', 'stall', 'well', 'barrel', 'crock_pile',
  'tree', 'shrub', 'rock', 'grass_tuft', 'flower_bush', 'mushroom', 'farmer',
];

export const PLANTS = [
  'plant_leaf', 'plant_flower', 'plant_root', 'plant_berry',
  'plant_vine', 'plant_bark', 'plant_fungus',
];

// Palette matched to the source renders: soft sage-jade tiles, a muted rather
// than fire-engine vermilion, and sun-bleached stone. Deliberately restrained —
// pushing the saturation up reads as plastic, and the originals are calmer than
// that. Overriding by material name keeps every model consistent, since the
// names are shared across the whole set, without touching the source assets.
const PALETTE = {
  roof_jade: '#63a37c',
  roof_jade_lo: '#4d8564',
  roof_ridge: '#427157',
  pillar_red: '#bd4c3c',
  pillar_red_lo: '#933a2e',
  wall_cream: '#ece1cb',
  gold: '#d3a951',
  stone: '#d5d0c2',
  stone_dark: '#aca696',
  bark: '#6b5138',
  foliage: '#529b48',
  foliage_hi: '#6cb45c',
  foliage_lo: '#40803b',
  grass: '#6aa94c',
  grass_dark: '#4f8a3a',
  wood: '#8a6644',
  wood_light: '#a37e58',
  wood_dark: '#604631',
  crock: '#9d5c45',
  crock_lid: '#bd9068',
  soil: '#42260f',
  soil_dry: '#5d3a1c',
  petal_blue: '#6690c9',
  mushroom: '#c05c4d',
  water: '#63a6c4',
  cloth_blue: '#46689c',
  cloth_dark: '#333b52',
  straw: '#d4b878',
  skin: '#eec7a4',
  hair: '#3d2e22',
};

/** GLTFLoader hands back MeshStandardMaterial; the art is meant to read flat
 *  and cartoonish, so swap in Lambert and lift the colour to the concept palette. */
function flatten(root) {
  const swapped = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const conv = (m) => {
      if (swapped.has(m)) return swapped.get(m);
      const lift = PALETTE[m.name];
      const lam = new THREE.MeshLambertMaterial({
        color: lift ? new THREE.Color(lift) : (m.color ? m.color.clone() : new THREE.Color(0xffffff)),
        side: m.side,
        transparent: m.transparent,
        opacity: m.opacity,
      });
      lam.name = m.name;
      swapped.set(m, lam);
      return lam;
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
  return root;
}

export function loadModel(name) {
  if (protos.has(name)) return protos.get(name);
  const p = new Promise((resolve, reject) => {
    loader.load(
      `${DIR}${name}.glb`,
      (gltf) => resolve(flatten(gltf.scene)),
      undefined,
      (err) => reject(new Error(`載入失敗 ${name}.glb: ${err?.message || err}`)),
    );
  });
  protos.set(name, p);
  return p;
}

export async function preloadAll(onProgress) {
  const names = [...PROPS, ...PLANTS];
  let done = 0;
  await Promise.all(names.map(async (n) => {
    await loadModel(n);
    done += 1;
    onProgress?.(done / names.length, n);
  }));
}

const ready = new Map();

/** Synchronous access after preloadAll — everything below builds scenes eagerly. */
export function proto(name) {
  const g = ready.get(name);
  if (!g) throw new Error(`模型尚未載入: ${name}`);
  return g;
}

export async function resolveAll() {
  for (const [name, p] of protos) ready.set(name, await p);
}

/** A clone that shares materials — right for the hundreds of props. */
export function instance(name) {
  return proto(name).clone(true);
}

/** A clone with its own materials, recoloured by material name. */
export function tinted(name, colorByMaterial) {
  const root = proto(name).clone(true);
  const made = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const conv = (m) => {
      const hex = colorByMaterial[m.name];
      if (hex === undefined) return m;
      const key = `${m.name}|${hex}`;
      if (!made.has(key)) {
        const c = m.clone();
        c.color = new THREE.Color(hex);
        made.set(key, c);
      }
      return made.get(key);
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
  return root;
}

/** Pull the three growth stages out of a plant glb as separate groups. */
export function plantStages(modelName, colors) {
  const root = tinted(modelName, colors);
  const stages = [];
  for (let i = 0; i < 3; i += 1) {
    const node = root.getObjectByName(`stage_${i}`);
    if (node) { node.position.set(0, 0, 0); stages.push(node); }
  }
  return stages;
}
