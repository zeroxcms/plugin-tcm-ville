// Cheap particle bursts — water droplets when you pour, petals when you reap.

import * as THREE from 'three';

const GEO = new THREE.BoxGeometry(0.07, 0.07, 0.07);

export function createFx(scene) {
  const live = [];

  function burst(pos, color, count, opts = {}) {
    // One material per burst so the whole puff fades together; ref-counted so
    // it gets disposed once its last particle dies.
    const mat = new THREE.MeshLambertMaterial({ color, transparent: true });
    mat.userData.refs = count;
    const up = opts.up ?? 2.4;
    const spread = opts.spread ?? 1.6;
    for (let i = 0; i < count; i += 1) {
      const m = new THREE.Mesh(GEO, mat);
      m.position.copy(pos);
      m.position.x += (Math.random() - 0.5) * 0.4;
      m.position.z += (Math.random() - 0.5) * 0.4;
      m.scale.setScalar(0.6 + Math.random() * 0.9);
      scene.add(m);
      live.push({
        m,
        v: new THREE.Vector3((Math.random() - 0.5) * spread, up * (0.6 + Math.random() * 0.7), (Math.random() - 0.5) * spread),
        life: 0,
        max: opts.life ?? 0.9,
        spin: (Math.random() - 0.5) * 9,
      });
    }
  }

  return {
    water(pos) { burst(pos, 0x6fc3ef, 14, { up: 2.0, spread: 1.3, life: 0.75 }); },
    harvest(pos, color) { burst(pos, color, 16, { up: 2.8, spread: 2.0, life: 1.0 }); },
    coins(pos) { burst(pos, 0xf2c53d, 12, { up: 3.0, spread: 1.4, life: 0.9 }); },
    sparkle(pos) { burst(pos, 0xfff0a8, 20, { up: 3.4, spread: 2.4, life: 1.2 }); },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i -= 1) {
        const p = live[i];
        p.life += dt;
        if (p.life >= p.max) {
          scene.remove(p.m);
          if ((p.m.material.userData.refs -= 1) <= 0) p.m.material.dispose();
          live.splice(i, 1);
          continue;
        }
        p.v.y -= 9.2 * dt;
        p.m.position.addScaledVector(p.v, dt);
        p.m.rotation.x += p.spin * dt;
        p.m.rotation.z += p.spin * dt * 0.7;
        const k = 1 - p.life / p.max;
        p.m.material.opacity = Math.min(1, k * 1.8);
      }
    },
  };
}
