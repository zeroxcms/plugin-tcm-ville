// 本草小鎮 TCM Ville — bootstrap.

import * as THREE from 'three';
import {
  AUTO_HARVEST_LEVEL, AUTO_SEED_LEVEL, AUTO_WATER_LEVEL, createGame,
  farmerSkillIntervalSec, GRID, WILD, EMPTY, READY,
} from './core/state.js';
import { preloadAll, resolveAll } from './world/models.js';
import { createStage } from './world/scene.js';
import { buildVillage } from './world/village.js';
import { buildFarm, syncFarm, plotPosition } from './world/farm.js';
import { createFarmer } from './world/farmer.js';
import { createControls } from './world/controls.js';
import { createFx } from './world/fx.js';
import { createHud } from './ui/hud.js';
import { createSeedShop } from './ui/seedshop.js';
import { createSeedPlan } from './ui/seedplan.js';
import { createManual } from './ui/manual.js';
import { createBrewHut } from './ui/brew.js';
import { createMarket } from './ui/market.js';
import { createWell } from './ui/well.js';
import { createInspector } from './ui/inspector.js';
import { createPortraitPool } from './ui/portraits.js';
import { createStats } from './ui/stats.js';
import { toast, $ } from './ui/dom.js';
import { herb } from '../shared/data/herbs.js';
import { createSoundEffects } from './core/sound.js';

const isTouch = matchMedia('(hover: none), (pointer: coarse)').matches;

const HINT_DESKTOP = '點擊藥田：開墾 → 播種 → 澆水 → 收成　·　左鍵拖曳平移　·　右鍵旋轉　·　滾輪縮放';
const HINT_TOUCH = '輕觸藥田選取，再觸一次執行　·　單指拖曳平移　·　雙指縮放與旋轉';

async function boot() {
  const loaderEl = $('#loader');
  const barEl = $('#loader-bar');
  const noteEl = $('#loader-note');

  const canvas = $('#stage');
  // Bloom is the first thing to go on a phone — an extra full-screen pass at
  // dpr 2 is not worth it there. ?bloom=1 forces it back on for a look.
  const params = new URLSearchParams(location.search);
  const wantBloom = params.has('bloom') ? params.get('bloom') !== '0' : !isTouch;
  const stage = createStage(canvas, { bloom: wantBloom });
  const { renderer, scene, camera, resize } = stage;

  try {
    await preloadAll((frac, name) => {
      barEl.style.width = `${(frac * 100).toFixed(0)}%`;
      noteEl.textContent = `載入 ${name}.glb`;
    });
    await resolveAll();
  } catch (err) {
    noteEl.textContent = String(err.message || err);
    noteEl.classList.add('text-red-300');
    return;
  }

  // The farm lives on the server now; nothing can be drawn until it answers.
  let game;
  try {
    noteEl.textContent = '連線藥圃…';
    game = await createGame();
  } catch (err) {
    noteEl.textContent = `連不上伺服器：${err.message || err}`;
    noteEl.classList.add('text-red-300');
    return;
  }

  const village = buildVillage(scene);
  const farm = buildFarm(scene);
  const farmer = createFarmer(scene);
  const fx = createFx(scene);
  const sounds = createSoundEffects();
  const portraits = createPortraitPool();

  // ---------------------------------------------------------------- screens
  const seedShop = createSeedShop(game, (plots) => {
    farmer.goTo(plots[0]);
    inspector.show(plots[plots.length - 1]);
    for (const i of plots) fx.harvest(plotPosition(i).setY(0.4), new THREE.Color(0x9ad46a));
  });
  const seedPlan = createSeedPlan(game);
  const manual = createManual(game, portraits);
  const brewHut = createBrewHut(game, (kind) => {
    if (kind === 'collect') fx.sparkle(new THREE.Vector3(-0.6, 2.2, -7.4));
  });
  const market = createMarket(game, () => fx.coins(new THREE.Vector3(4.6, 2.4, -6.2)));
  const well = createWell(game, () => {
    village.setWellLevel(game.data.wellLevel);
    fx.water(village.wellAnchor.clone().setY(1.9));
    fx.sparkle(village.wellAnchor.clone().setY(2.1));
  });

  const screens = [seedShop, seedPlan, manual, brewHut, market, well];
  const anyOpen = () => screens.some((s) => s.isOpen);
  const closeAll = () => screens.forEach((s) => s.close());

  const hud = createHud(game, {
    market: () => { closeAll(); market.open(); },
    brew: () => { closeAll(); brewHut.open(); },
    seeds: () => { closeAll(); seedShop.open(firstSowable()); },
    seedPlan: () => { closeAll(); seedPlan.open(); },
    manual: () => { closeAll(); manual.open(); },
    well: () => { closeAll(); well.open(); },
    waterAll: () => {
      const r = game.waterAll();
      toast(r.msg, r.ok ? 'good' : 'bad');
      if (r.ok) for (const plot of r.plots) fx.water(plotPosition(plot).setY(0.4));
    },
    harvestAll: () => {
      const ripe = game.plots.filter((p) => p.state === READY).map((p) => ({ i: p.i, id: p.herbId }));
      const r = game.harvestAll();
      toast(r.msg, r.ok ? 'good' : 'bad');
      for (const { i, id } of ripe) fx.harvest(plotPosition(i).setY(0.5), new THREE.Color(herb(id).colors.accent));
    },
  });
  hud.setHint(isTouch ? HINT_TOUCH : HINT_DESKTOP);

  const inspector = createInspector(game, (i) => runAction(i));
  const stats = createStats(renderer, stage);
  village.setWellLevel(game.data.wellLevel);

  function firstSowable() {
    return game.plots.find((p) => p.state === EMPTY)?.i ?? null;
  }

  // ---------------------------------------------------------------- actions
  /**
   * Send the farmer to a bed and play the effect for the work done there.
   *
   * Both the click path and the automation path go through here. They used to
   * each do it themselves, which is how they drifted: the engine reports a plot
   * as an index and a herb as an id, and only one of the two call sites was
   * updated when the game moved to the server.
   */
  function workedOn(plotIndex, kind, herbId) {
    if (!Number.isInteger(plotIndex)) return;
    farmer.goTo(plotIndex);
    const at = plotPosition(plotIndex);
    if (kind === 'water') fx.water(at.clone().setY(0.45));
    else if (kind === 'harvest') {
      const accent = herb(herbId)?.colors.accent ?? 0x9ad46a;
      fx.harvest(at.clone().setY(0.5), new THREE.Color(accent));
    } else if (kind === 'clear') fx.harvest(at.clone().setY(0.35), new THREE.Color(0x8a6a3a));
    else if (kind === 'sow') fx.harvest(at.clone().setY(0.4), new THREE.Color(0x9ad46a));
  }

  function runAction(i) {
    const before = game.needs(game.plots[i]);
    const wasHerb = game.plots[i].herbId;
    const r = game.act(i);

    if (r.open === 'seeds') { seedShop.open(i); return; }

    toast(r.msg, r.ok ? (before === 'harvest' ? 'good' : 'ok') : 'bad');
    if (!r.ok) {
      // A click can still be useful when no action is available: keep the
      // selected field's name, watering state, and growth progress visible.
      inspector.show(i);
      return;
    }

    workedOn(i, before, wasHerb);
    inspector.show(i);
  }

  // ---------------------------------------------------------------- picking
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function aim(pt) {
    const rect = canvas.getBoundingClientRect();
    ndc.set((pt.x / rect.width) * 2 - 1, -(pt.y / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }

  function pick(pt) {
    aim(pt);
    const hits = raycaster.intersectObjects(scene.children, true);
    for (const h of hits) {
      let o = h.object;
      while (o) {
        if (o.userData.plotIndex !== undefined) return { plot: o.userData.plotIndex };
        if (o.userData.building) return { building: o.userData.building };
        o = o.parent;
      }
    }
    return null;
  }

  const openBuilding = {
    manual: () => manual.open(),
    brew: () => brewHut.open(),
    market: () => market.open(),
    seeds: () => seedShop.open(firstSowable()),
    well: () => well.open(),
  };

  function onTap(pt) {
    if (anyOpen()) return;
    const hit = pick(pt);
    if (!hit) { farm.selected = undefined; inspector.hide(); return; }

    if (hit.building) { closeAll(); openBuilding[hit.building]?.(); return; }

    const i = hit.plot;
    // Touch: first tap selects, second acts. Desktop acts straight away, but
    // still selects so the detail card follows the pointer around.
    if (isTouch && farm.selected !== i) {
      farm.selected = i;
      inspector.show(i);
      return;
    }
    farm.selected = i;
    runAction(i);
  }

  const controls = createControls(camera, canvas, { isTouch, onTap });

  // Hover: only the farm group is tested, so this is cheap enough to run with
  // the frame. Touch pointers never set it — there is nothing to hover with.
  let hoverPt = null;
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') { hoverPt = null; return; }
    const rect = canvas.getBoundingClientRect();
    hoverPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  });
  canvas.addEventListener('pointerleave', () => { hoverPt = null; });

  function updateHover() {
    if (!hoverPt || anyOpen()) { farm.hovered = undefined; return; }
    aim(hoverPt);
    const hits = raycaster.intersectObject(farm.group, true);
    let found;
    for (const h of hits) {
      let o = h.object;
      while (o) {
        if (o.userData.plotIndex !== undefined) { found = o.userData.plotIndex; break; }
        o = o.parent;
      }
      if (found !== undefined) break;
    }
    farm.hovered = found;
    canvas.style.cursor = found === undefined ? '' : 'pointer';
  }

  // ---------------------------------------------------------------- reactions
  game.bus.on('level-up', (n) => {
    hud.flashLevel(n);
    fx.sparkle(new THREE.Vector3(farmer.root.position.x, 1.4, farmer.root.position.z));
    if (n === AUTO_WATER_LEVEL) toast('藥農領悟新技能：自動澆水', 'good');
    if (n === AUTO_HARVEST_LEVEL) toast('藥農領悟新技能：自動收成', 'good');
    if (n === AUTO_SEED_LEVEL) toast('藥農領悟新技能：自動播種 · 先排好播種計劃', 'good');
  });
  game.bus.on('plot-needs-water', () => sounds.needsWater());
  game.bus.on('plot-ready', () => sounds.readyToHarvest());
  game.bus.on('change', () => {
    if (market.isOpen) market.render();
    if (brewHut.isOpen) brewHut.render();
    if (well.isOpen) well.render();
    if (seedPlan.isOpen) seedPlan.render();
    if (inspector.index !== null) inspector.render();
  });

  window.addEventListener('resize', resize);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeAll(); inspector.hide(); farm.selected = undefined; } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) game.tick(); });
  addEventListener('beforeunload', () => game.save());

  // ---------------------------------------------------------------- loop
  resize();
  controls.update(1);
  loaderEl.classList.add('opacity-0');
  setTimeout(() => loaderEl.remove(), 500);

  if (game.offlineHarvests > 0) {
    setTimeout(() => toast(`回來了 — 有 ${game.offlineHarvests} 畦在你離開時熟了`, 'good'), 400);
  }

  const clock = new THREE.Clock();
  let tickAcc = 0;
  let farmerSkillAcc = 0;

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    resize();

    tickAcc += dt;
    if (tickAcc > 0.25) { tickAcc = 0; game.tick(); }

    if (game.level >= AUTO_WATER_LEVEL) {
      farmerSkillAcc += dt;
      const farmerSkillInterval = farmerSkillIntervalSec(game.level);
      if (farmerSkillAcc >= farmerSkillInterval) {
        farmerSkillAcc -= farmerSkillInterval;

        // The engine reports `plot` as an index and `herbId` as a string, the
        // same shape it sends over the wire.
        //
        // One job per turn, in the order that keeps the field moving: clear the
        // ripe beds first, then water what is waiting, and only sow when the
        // well has nothing left to give. Auto-seeding is held while the plan
        // panel is open — it rotates the queue several times a second, and a
        // chip that moves under the pointer is a chip you cannot delete.
        const harvest = game.level >= AUTO_HARVEST_LEVEL ? game.autoHarvestNext() : { ok: false };
        if (harvest.ok) {
          workedOn(harvest.plot, 'harvest', harvest.herbId);
        } else {
          const water = game.autoWaterNext();
          if (water.ok) workedOn(water.plot, 'water');
          else if (game.level >= AUTO_SEED_LEVEL && !seedPlan.isOpen) {
            const sown = game.autoSeedNext();
            if (sown.ok) workedOn(sown.plot, 'sow', sown.herbId);
          }
        }
      }
    } else {
      farmerSkillAcc = 0;
    }

    // The hint bar lives in the HUD layer, which now sits above the screens.
    const screenOpen = anyOpen();
    hud.showHint(!screenOpen);
    hud.showButtons(!screenOpen);
    hud.showStatus(!screenOpen);

    const t0 = performance.now();

    controls.update(dt);
    updateHover();
    syncFarm(farm, game, dt);
    farmer.update(dt);
    fx.update(dt);
    hud.render();
    // Countdowns move every frame, but 'change' now only fires when something
    // actually happened — so the two things with a running timer refresh from
    // here instead. Both write into existing nodes rather than rebuilding, so
    // this is cheap and never disturbs a button under the pointer.
    brewHut.tick();
    if (inspector.index !== null) inspector.render();
    if (manual.isOpen) portraits.update(dt);

    stage.render();
    stats.sample(dt * 1000, performance.now() - t0);
  }
  frame();

  // Handy from the console while prototyping.
  window.tcm = {
    game, farm, controls, camera, scene, renderer, stage, stats,
    screens: { seedShop, seedPlan, manual, brewHut, market, well, inspector, hud },
    farmer, fx, sounds, workedOn,
    reset: async () => { await game.reset(); location.reload(); },
    refresh: () => game.refresh(),
  };
}

boot();
