// 藥草肖像 — the slowly-turning 3D model beside each entry in the manual.
// One shared offscreen renderer paints every visible portrait, so seventeen
// rotating herbs cost roughly one extra draw pass.

import * as THREE from 'three';
import { plantStages } from '../world/models.js';
import { FORM } from '../../shared/data/properties.js';

const SIZE = 192;

export function createPortraitPool() {
  const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  gl.setPixelRatio(1);
  gl.setSize(SIZE, SIZE, false);
  gl.setClearColor(0x000000, 0);
  gl.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 2.0));
  const key = new THREE.DirectionalLight(0xfff2d8, 1.9);
  key.position.set(2, 3.5, 3);
  scene.add(key);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  const holder = new THREE.Group();
  scene.add(holder);

  const entries = [];
  const seen = new Set();
  const io = new IntersectionObserver((rows) => {
    for (const r of rows) {
      const e = entries.find((x) => x.canvas === r.target);
      if (e) e.visible = r.isIntersecting;
    }
  }, { threshold: 0.05 });

  /** @param canvas a 2D canvas in the DOM; @param herb the herb record. */
  function register(canvas, herb, { silhouette = false } = {}) {
    const stages = plantStages(FORM[herb.form].model, herb.colors);
    const model = stages[2] || stages[0];
    const group = new THREE.Group();
    group.add(model);

    // Frame the plant: centre it and pull the camera back to fit.
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    model.position.sub(centre);
    model.position.y += size.y / 2;
    const radius = Math.max(size.x, size.y, size.z) * 0.62;

    if (silhouette) {
      group.traverse((o) => {
        if (o.isMesh) {
          o.material = new THREE.MeshBasicMaterial({ color: 0x4a4034 });
        }
      });
    }

    const e = {
      canvas, group, radius, cy: size.y / 2,
      ctx: canvas.getContext('2d'),
      spin: Math.random() * Math.PI * 2,
      visible: false,
    };
    entries.push(e);
    io.observe(canvas);
    return e;
  }

  let acc = 0;
  function update(dt) {
    acc += dt;
    if (acc < 1 / 24) return;      // 24fps is plenty for a slow turn
    const step = acc;
    acc = 0;

    for (const e of entries) {
      if (!e.visible || !e.canvas.isConnected) continue;
      holder.clear();
      holder.add(e.group);
      e.spin += step * 0.55;
      e.group.rotation.y = e.spin;

      const d = e.radius / Math.tan((camera.fov * Math.PI) / 360) + e.radius;
      camera.position.set(0, e.cy + e.radius * 0.55, d * 1.18);
      camera.lookAt(0, e.cy, 0);
      camera.updateProjectionMatrix();
      gl.render(scene, camera);

      const w = e.canvas.width, h = e.canvas.height;
      e.ctx.clearRect(0, 0, w, h);
      e.ctx.drawImage(gl.domElement, 0, 0, w, h);
      seen.add(e);
    }
    holder.clear();
  }

  function clear() {
    for (const e of entries) io.unobserve(e.canvas);
    entries.length = 0;
  }

  return { register, update, clear };
}
