// Floating Chinese glyphs over the plots — 每塊田自己會說話.
// Canvas sprites, one texture per glyph+colour, cached.

import * as THREE from 'three';

const cache = new Map();

function glyphTexture(char, fill, stroke) {
  const key = `${char}|${fill}|${stroke}`;
  if (cache.has(key)) return cache.get(key);

  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.font = '700 88px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 12;
  ctx.strokeStyle = stroke;
  ctx.strokeText(char, S / 2, S / 2 + 4);
  ctx.fillStyle = fill;
  ctx.fillText(char, S / 2, S / 2 + 4);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

export const LABELS = {
  clear:   { char: '＋', fill: '#ffe9a8', stroke: '#6b4a12' },
  sow:     { char: '種', fill: '#dff5c9', stroke: '#25501c' },
  water:   { char: '水', fill: '#c6e8ff', stroke: '#124063' },
  harvest: { char: '收', fill: '#ffd75e', stroke: '#5a3b06' },
};

export function createLabel() {
  const mat = new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(0.52);
  sprite.renderOrder = 20;
  sprite.visible = false;
  sprite.raycast = () => {};   // never block plot picking
  return {
    sprite,
    set(kind) {
      if (!kind || !LABELS[kind]) { sprite.visible = false; sprite.userData.kind = null; return; }
      if (sprite.userData.kind === kind && sprite.visible) return;
      const l = LABELS[kind];
      mat.map = glyphTexture(l.char, l.fill, l.stroke);
      mat.needsUpdate = true;
      sprite.visible = true;
      sprite.userData.kind = kind;
    },
  };
}
