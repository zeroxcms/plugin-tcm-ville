// 藥農 — walks to whichever bed you just worked on, and idles by the well otherwise.

import * as THREE from 'three';
import { instance } from './models.js';
import { plotPosition } from './farm.js';

const IDLE = new THREE.Vector3(-3.4, 0, 0.6);
const WANDER_OFFSETS = [
  new THREE.Vector3(-0.5, 0, -0.7),
  new THREE.Vector3(-0.9, 0, 0.15),
  new THREE.Vector3(-0.2, 0, 0.7),
  new THREE.Vector3(0.35, 0, -0.35),
];

const randomDelay = () => 3500 + Math.random() * 6500;

export function createFarmer(scene) {
  const root = instance('farmer');
  root.position.copy(IDLE);
  root.traverse((o) => { o.userData.farmer = true; });
  scene.add(root);

  // The farmer GLB is one unrigged mesh, so animate its visual node while the
  // root remains responsible for world position and facing.
  const figure = root.children[0];
  const figureBase = {
    position: figure.position.clone(),
    rotation: figure.rotation.clone(),
    scale: figure.scale.clone(),
  };

  // A small low-poly thought cloud for the daydreaming state.
  const dream = new THREE.Group();
  const dreamGeometry = new THREE.SphereGeometry(1, 8, 6);
  const dreamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffedbd,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  for (const [x, y, z, sx, sy] of [
    [0.12, 1.16, 0, 0.025, 0.025],
    [0.18, 1.26, 0, 0.04, 0.04],
    [0.25, 1.40, 0, 0.10, 0.075],
    [0.34, 1.42, 0, 0.12, 0.09],
    [0.43, 1.39, 0, 0.09, 0.07],
  ]) {
    const puff = new THREE.Mesh(dreamGeometry, dreamMaterial);
    puff.position.set(x, y, z);
    puff.scale.set(sx, sy, sx);
    puff.userData.farmer = true;
    dream.add(puff);
  }
  dream.visible = false;
  root.add(dream);

  const goal = IDLE.clone();
  let idleAt = 0;
  let bob = 0;
  let idleTime = Math.random() * Math.PI * 2;
  let idleBlend = 1;
  let activity = 'idle'; // idle | wander | return | dance | dream
  let activityStartedAt = 0;
  let activityUntil = 0;
  let nextActivityAt = performance.now() + randomDelay();
  let nextWaypointAt = 0;
  let lastWaypoint = -1;

  function finishActivity(t) {
    activity = 'idle';
    dream.visible = false;
    goal.copy(IDLE);
    nextActivityAt = t + randomDelay();
  }

  function chooseWaypoint(t) {
    let i = Math.floor(Math.random() * WANDER_OFFSETS.length);
    if (i === lastWaypoint) i = (i + 1) % WANDER_OFFSETS.length;
    lastWaypoint = i;
    goal.copy(IDLE).add(WANDER_OFFSETS[i]);
    nextWaypointAt = t + 1400 + Math.random() * 1600;
  }

  function startActivity(t) {
    const roll = Math.random();
    activityStartedAt = t;
    if (roll < 0.45) {
      activity = 'wander';
      activityUntil = t + 5500 + Math.random() * 3000;
      chooseWaypoint(t);
    } else if (roll < 0.72) {
      activity = 'dance';
      activityUntil = t + 4000 + Math.random() * 2200;
      goal.copy(IDLE);
    } else {
      activity = 'dream';
      activityUntil = t + 5200 + Math.random() * 2800;
      goal.copy(IDLE);
      dream.visible = true;
    }
  }

  return {
    root,
    goTo(plotIndex) {
      const p = plotPosition(plotIndex);
      // Stand just outside the bed rather than on the crop.
      const away = p.clone().sub(new THREE.Vector3(0, 0, 0)).normalize().multiplyScalar(0.72);
      goal.set(p.x + away.x, 0, p.z + away.z + 0.15);
      idleAt = performance.now() + 9000;
      activity = 'idle';
      dream.visible = false;
      nextActivityAt = idleAt + randomDelay();
    },
    update(dt) {
      const t = performance.now();
      const atHome = root.position.distanceToSquared(IDLE) < 0.012;

      if (t >= idleAt) {
        if (activity === 'wander') {
          if (t >= activityUntil) {
            activity = 'return';
            goal.copy(IDLE);
          } else if (t >= nextWaypointAt) {
            chooseWaypoint(t);
          }
        } else if (activity === 'dance' || activity === 'dream') {
          if (t >= activityUntil) finishActivity(t);
        } else if (activity === 'return') {
          goal.copy(IDLE);
        } else {
          goal.copy(IDLE);
          if (atHome && t >= nextActivityAt) startActivity(t);
        }
      }

      const to = goal.clone().sub(root.position);
      to.y = 0;
      const d = to.length();
      const moving = d > 0.05;
      if (moving) {
        const step = Math.min(d, dt * 2.6);
        to.normalize();
        root.position.addScaledVector(to, step);
        const want = Math.atan2(to.x, to.z);
        let diff = want - root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        root.rotation.y += diff * Math.min(1, dt * 9);
        bob += dt * 11;
        root.position.y = Math.abs(Math.sin(bob)) * 0.07;
      } else {
        root.position.y += (0 - root.position.y) * Math.min(1, dt * 6);
        if (activity === 'return') finishActivity(t);
      }

      // A quiet breathing cycle, a small shift from foot to foot, and an
      // occasional glance keep the character alive without a skeletal rig.
      idleTime += dt;
      idleBlend += ((moving ? 0 : 1) - idleBlend) * Math.min(1, dt * 4);
      const breath = Math.sin(idleTime * 1.7);
      const sway = Math.sin(idleTime * 0.72);
      const glance = Math.sin(idleTime * 0.34) + Math.sin(idleTime * 0.19) * 0.35;
      const activityTime = (t - activityStartedAt) / 1000;
      const activityLeft = (activityUntil - t) / 1000;
      const activityBlend = Math.max(0, Math.min(1, activityTime * 2, activityLeft * 2));

      let px = figureBase.position.x;
      let py = figureBase.position.y + Math.max(0, breath) * 0.006 * idleBlend;
      let pz = figureBase.position.z;
      let rx = figureBase.rotation.x + breath * 0.008 * idleBlend;
      let ry = figureBase.rotation.y + glance * 0.065 * idleBlend;
      let rz = figureBase.rotation.z + sway * 0.022 * idleBlend;
      let sx = figureBase.scale.x * (1 - breath * 0.003 * idleBlend);
      let sy = figureBase.scale.y * (1 + breath * 0.009 * idleBlend);
      let sz = figureBase.scale.z * (1 - breath * 0.003 * idleBlend);

      if (activity === 'dance') {
        const beat = activityTime * 6;
        px += Math.sin(beat * 0.5) * 0.035 * activityBlend;
        py += Math.abs(Math.sin(beat)) * 0.085 * activityBlend;
        ry += Math.sin(beat * 0.5) * 0.24 * activityBlend;
        rz += Math.sin(beat) * 0.15 * activityBlend;
        sx *= 1 + Math.abs(Math.sin(beat)) * 0.025 * activityBlend;
        sy *= 1 - Math.abs(Math.sin(beat)) * 0.035 * activityBlend;
      } else if (activity === 'dream') {
        rx -= 0.075 * activityBlend;
        ry += Math.sin(activityTime * 0.65) * 0.055 * activityBlend;
        rz += Math.sin(activityTime * 0.4) * 0.018 * activityBlend;
      }

      figure.position.set(px, py, pz);
      figure.rotation.set(rx, ry, rz);
      figure.scale.set(sx, sy, sz);

      dream.visible = activity === 'dream';
      if (dream.visible) {
        dream.position.y = Math.sin(activityTime * 1.5) * 0.018;
        dream.rotation.y += dt * 0.18;
        dream.scale.setScalar(0.92 + Math.sin(activityTime * 1.8) * 0.04);
        dreamMaterial.opacity = 0.78 * activityBlend;
      }
    },
  };
}
