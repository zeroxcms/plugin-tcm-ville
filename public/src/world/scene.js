// Renderer, lighting and the grass the whole town sits on.
//
// The look the concept renders are after is high-key and saturated: a warm sun
// from the north-west, strong bounce from the grass so shadowed faces stay
// colourful rather than grey, and a light bloom so gold, water and pale roofs
// catch the light.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SKY = 0xbde3ce;

/** Soft round falloff, for the glow that sits where the sun is. */
function radialTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.10)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A single shaft: bright at the top, gone by the ground, soft at the edges. */
function shaftTexture() {
  const W = 64, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const v = ctx.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, 'rgba(255,255,255,0)');
  v.addColorStop(0.18, 'rgba(255,255,255,0.95)');
  v.addColorStop(0.72, 'rgba(255,255,255,0.30)');
  v.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  // Feather the vertical edges so the slab has no visible sides.
  const h = ctx.createLinearGradient(0, 0, W, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)');
  h.addColorStop(0.5, 'rgba(0,0,0,0)');
  h.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --------------------------------------------------------------- grass noise
// The original renders don't sit on flat colour — the lawn is mottled, the way
// real turf patches. Value-noise fBm on a wrapping lattice gives that, and
// because every octave wraps, the texture tiles without a seam.

function mulberry(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

function fbm(size, baseGrid, octaves, rand) {
  const out = new Float32Array(size * size);
  let amp = 1;
  let norm = 0;

  for (let o = 0; o < octaves; o += 1) {
    const g = baseGrid << o;
    const lattice = new Float32Array(g * g);
    for (let i = 0; i < lattice.length; i += 1) lattice[i] = rand();

    for (let y = 0; y < size; y += 1) {
      const fy = (y / size) * g;
      const yi = Math.floor(fy);
      const ty = smoothstep(fy - yi);
      const y0 = ((yi % g) + g) % g;
      const y1 = (y0 + 1) % g;

      for (let x = 0; x < size; x += 1) {
        const fx = (x / size) * g;
        const xi = Math.floor(fx);
        const tx = smoothstep(fx - xi);
        const x0 = ((xi % g) + g) % g;
        const x1 = (x0 + 1) % g;

        const top = mix(lattice[y0 * g + x0], lattice[y0 * g + x1], tx);
        const bot = mix(lattice[y1 * g + x0], lattice[y1 * g + x1], tx);
        out[y * size + x] += mix(top, bot, ty) * amp;
      }
    }
    norm += amp;
    amp *= 0.52;
  }

  for (let i = 0; i < out.length; i += 1) out[i] /= norm;
  return out;
}

/**
 * Seamless mottled turf. Two greens for the broad patchwork, plus a sparse
 * warm-olive band at the low end so the odd patch reads as drier ground.
 */
function grassTexture(size = 512, maxAnisotropy = 8) {
  const rand = mulberry(20260728);
  const broad = fbm(size, 3, 4, rand);
  const fine = fbm(size, 12, 3, rand);

  const dark = [0x43, 0x82, 0x3a];
  const light = [0x86, 0xc4, 0x60];
  const dry = [0x93, 0xa5, 0x53];

  // fBm clusters around its mean, so the raw range never spans 0..1. Stretch it
  // to the actual extremes or the patchwork stays invisible under the ambient.
  let lo = Infinity, hi = -Infinity;
  const blend = new Float32Array(size * size);
  for (let i = 0; i < blend.length; i += 1) {
    const n = broad[i] * 0.78 + fine[i] * 0.22;
    blend[i] = n;
    if (n < lo) lo = n;
    if (n > hi) hi = n;
  }
  const span = Math.max(1e-6, hi - lo);

  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);

  for (let i = 0; i < size * size; i += 1) {
    // Soften the ends so patches fade into each other rather than banding.
    const n = smoothstep((blend[i] - lo) / span);

    let r = mix(dark[0], light[0], n);
    let g = mix(dark[1], light[1], n);
    let b = mix(dark[2], light[2], n);

    // A little dry ground where the broad noise bottoms out.
    const dryness = Math.max(0, 0.34 - broad[i]) / 0.34;
    if (dryness > 0) {
      r = mix(r, dry[0], dryness * 0.5);
      g = mix(g, dry[1], dryness * 0.5);
      b = mix(b, dry[2], dryness * 0.5);
    }

    const p = i * 4;
    img.data[p] = r;
    img.data[p + 1] = g;
    img.data[p + 2] = b;
    img.data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStage(canvas, { bloom = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(SKY);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // ACES washes the colour out of a flat-shaded palette; Khronos Neutral rolls
  // off the highlights without draining the greens.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.8;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfe0bd, 48, 104);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 200);

  // --- key light ----------------------------------------------------------
  // Low and behind-right, the way the reference art is lit: shadows run long
  // toward the near-left of frame instead of pooling under everything.
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.5);
  sun.position.set(15, 14, -4.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 50;
  const S = 21;      // wide enough that the long low-sun shadows still land
  Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.025;
  sun.shadow.intensity = 0.58;      // the source renders keep shadows light
  scene.add(sun, sun.target);

  // --- sky + ground bounce -------------------------------------------------
  // Generous and near-neutral. The source renders are evenly lit and calm, so
  // ambient carries most of it and the sun only adds the warm top.
  scene.add(new THREE.HemisphereLight(0xf2f0e2, 0x6b8f4a, 1.55));

  // --- camera-side fill ----------------------------------------------------
  // With the key behind-right, every face turned toward the player would sit
  // in shade. This is the bounce that keeps them readable.
  const fill = new THREE.DirectionalLight(0xf6ecd8, 0.45);
  fill.position.set(-5, 7, 13);
  scene.add(fill);

  // --- soft rim skimming the tops, facing the sun --------------------------
  const rim = new THREE.DirectionalLight(0xffe0b4, 0.3);
  rim.position.set(8, 2.5, -12);
  scene.add(rim);

  // --- ground: a big disc of grass with tone patches -----------------------
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(52, 64).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: grassTexture(512, renderer.capabilities.getMaxAnisotropy()) }),
  );
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  // --- 日光 Sun haze and shafts --------------------------------------------
  // The reference art has light pouring in past the treeline. Two ingredients:
  // a soft warm glow sitting where the sun is, and a handful of additive
  // slabs angled along the sun vector standing in for shafts through leaves.
  const glowTex = radialTexture();
  const haze = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffe6bc, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0.16,
  }));
  haze.position.set(19, 14, -9);
  haze.scale.setScalar(42);
  haze.renderOrder = -1;
  scene.add(haze);

  const shafts = new THREE.Group();
  shafts.name = 'sun_shafts';
  const shaftTex = shaftTexture();
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTex, color: 0xffe3ab, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0.1,
  });
  const sunDir = sun.position.clone().normalize();
  for (let i = 0; i < 8; i += 1) {
    const w = 1.6 + (i % 3) * 1.1;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, 30), shaftMat);
    // Stand the slab up along the sun ray, then fan the set around the sky so
    // at least a couple face the camera from any orbit angle.
    plane.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir);
    plane.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), (i / 8) * Math.PI * 0.7 - 0.35);
    plane.position.set(15 - i * 1.4, 8, -8 + (i % 4) * 3.2);
    plane.renderOrder = 12;
    shafts.add(plane);
  }
  scene.add(shafts);

  // --- bloom ---------------------------------------------------------------
  // Threshold sits high on purpose: only the sunlit tops, the gold finial and
  // the well water should glow. Anything lower and the flat shading goes soapy.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.24, 0.7, 0.92);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  let useBloom = bloom;

  let lastW = 0, lastH = 0;
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (w === lastW && h === lastH) return;
    lastW = w; lastH = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // The canvas is sized by CSS, and on mobile the visual viewport moves around
  // as browser chrome slides in and out — watch the element, not the window.
  new ResizeObserver(resize).observe(canvas);

  // With a composer in play, autoReset would leave renderer.info describing
  // only the final full-screen pass. Reset once per frame instead, so the stats
  // panel reports the whole frame's cost.
  renderer.info.autoReset = false;

  function render() {
    renderer.info.reset();
    if (useBloom) composer.render();
    else renderer.render(scene, camera);
  }

  return {
    renderer, scene, camera, sun, resize, render, composer, bloomPass, shafts, haze,
    get bloom() { return useBloom; },
    set bloom(v) { useBloom = !!v; },
    get exposure() { return renderer.toneMappingExposure; },
    set exposure(v) { renderer.toneMappingExposure = v; },
  };
}
