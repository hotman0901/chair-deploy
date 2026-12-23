import * as T from 'three';
import { trackFrame } from './world.js';

export const ITEMS = {
  slipper: { id: 'slipper', icon: '🩴', name: '藍白拖飛彈', hint: '追蹤前方對手' },
  boba: { id: 'boba', icon: '⚫', name: '巨型珍珠三連射', hint: '連發三顆彈跳珍珠' },
  banana: { id: 'banana', icon: '🍌', name: '香蕉皮地雷', hint: '往後丟陷阱' },
  'stinky-tofu': { id: 'stinky-tofu', icon: '🦨', name: '臭豆腐煙霧彈', hint: '身後爆出毒氣雲' },
  'milk-tea': { id: 'milk-tea', icon: '🧋', name: '大冰奶暴衝', hint: '無敵狂飆 + 補氣' },
  shield: { id: 'shield', icon: '🛡️', name: '早安圖金鐘罩', hint: '免疫並彈飛對手' },
};

const _v1 = new T.Vector3();
const _v2 = new T.Vector3();

function makeBoxTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f0b84b';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#fff3d1';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = '#1d2d24';
  ctx.font = '900 76px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 68);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makeSlipperMesh() {
  const g = new T.Group();
  const white = new T.MeshStandardMaterial({ color: '#f3f1e8', roughness: 0.45 });
  const blue = new T.MeshStandardMaterial({ color: '#2766b0', roughness: 0.4 });
  const sole = new T.Mesh(new T.BoxGeometry(0.32, 0.08, 0.68), white);
  g.add(sole);
  const footpad = new T.Mesh(new T.BoxGeometry(0.28, 0.03, 0.62), blue);
  footpad.position.y = 0.05;
  g.add(footpad);
  const strap = new T.Mesh(new T.TorusGeometry(0.14, 0.032, 6, 12, Math.PI), blue);
  strap.position.set(0, 0.06, 0.06);
  strap.rotation.y = Math.PI / 2;
  g.add(strap);
  g.scale.setScalar(1.35);
  return g;
}

function makeBananaMesh() {
  const g = new T.Group();
  const yellow = new T.MeshStandardMaterial({ color: '#f4ce3b', roughness: 0.45 });
  const tip = new T.MeshStandardMaterial({ color: '#4a3a1e', roughness: 0.8 });
  const peelGeo = new T.BoxGeometry(0.14, 0.06, 0.42);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const p = new T.Mesh(peelGeo, yellow);
    p.position.set(Math.sin(a) * 0.16, 0.07, Math.cos(a) * 0.16);
    p.rotation.y = a;
    p.rotation.x = 0.32;
    g.add(p);
  }
  const stem = new T.Mesh(new T.CylinderGeometry(0.04, 0.06, 0.16, 6), tip);
  stem.position.y = 0.18;
  g.add(stem);
  g.scale.setScalar(1.25);
  return g;
}

function makeBobaMesh() {
  const m = new T.Mesh(
    new T.SphereGeometry(0.32, 12, 10),
    new T.MeshPhysicalMaterial({ color: '#1b120e', roughness: 0.14, metalness: 0.08, clearcoat: 0.9 }),
  );
  return m;
}

function makeStinkyCloudMesh() {
  const g = new T.Group();
  const mat1 = new T.MeshStandardMaterial({ color: '#7ea832', emissive: '#3e5e12', emissiveIntensity: 0.4, transparent: true, opacity: 0.62, roughness: 0.9, depthWrite: false });
  const mat2 = new T.MeshStandardMaterial({ color: '#a8cf45', emissive: '#4f7318', emissiveIntensity: 0.3, transparent: true, opacity: 0.45, roughness: 0.9, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const puff = new T.Mesh(new T.SphereGeometry(0.62 + (i % 2) * 0.2, 10, 8), i % 2 ? mat1 : mat2);
    puff.position.set(Math.cos(a) * 0.65, 0.55 + (i % 3) * 0.28, Math.sin(a) * 0.65);
    g.add(puff);
  }
  const core = new T.Mesh(new T.SphereGeometry(0.85, 10, 8), mat1);
  core.position.y = 0.72;
  g.add(core);
  return g;
}

export function makeShieldMesh() {
  const geo = new T.SphereGeometry(0.95, 18, 14);
  const mat = new T.MeshBasicMaterial({
    color: '#ffd978',
    transparent: true,
    opacity: 0.28,
    wireframe: false,
    depthWrite: false,
  });
  const sphere = new T.Mesh(geo, mat);
  const ring = new T.Mesh(
    new T.TorusGeometry(0.96, 0.035, 8, 28),
    new T.MeshBasicMaterial({ color: '#ffe8a3', transparent: true, opacity: 0.72, depthWrite: false }),
  );
  ring.rotation.x = Math.PI / 2;
  sphere.add(ring);
  sphere.position.y = 0.72;
  sphere.visible = false;
  return sphere;
}

export function rollItem(rank, total = 5) {
  const r = Math.random();
  if (rank === 1) {
    if (r < 0.30) return ITEMS.banana;
    if (r < 0.58) return ITEMS['stinky-tofu'];
    if (r < 0.82) return ITEMS.shield;
    if (r < 0.92) return ITEMS.boba;
    return ITEMS.slipper;
  }
  if (rank >= total - 1) {
    if (r < 0.36) return ITEMS['milk-tea'];
    if (r < 0.64) return ITEMS.slipper;
    if (r < 0.86) return ITEMS.boba;
    return ITEMS.shield;
  }
  if (r < 0.24) return ITEMS.slipper;
  if (r < 0.46) return ITEMS.boba;
  if (r < 0.66) return ITEMS['milk-tea'];
  if (r < 0.80) return ITEMS['stinky-tofu'];
  if (r < 0.90) return ITEMS.banana;
  return ITEMS.shield;
}

export class ItemSystem {
  constructor(scene) {
    this.scene = scene;
    this.boxes = [];
    this.projectiles = [];
    this.hazards = [];
    this.sparks = [];
    this.sparkIndex = 0;

    const boxTex = makeBoxTexture();
    const boxGeo = new T.BoxGeometry(0.86, 0.86, 0.86);
    const boxMat = new T.MeshStandardMaterial({
      map: boxTex,
      emissive: '#946218',
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.15,
    });
    const ringGeo = new T.RingGeometry(0.45, 0.62, 16);
    const ringMat = new T.MeshBasicMaterial({
      color: '#ffdf8c',
      transparent: true,
      opacity: 0.55,
      side: T.DoubleSide,
      depthWrite: false,
    });

    const placements = [
      [0.06, -1.7], [0.06, 1.7],
      [0.19, 0.0],
      [0.34, -1.8], [0.34, 1.8],
      [0.52, 0.0],
      [0.67, -1.7], [0.67, 1.7],
      [0.81, 0.0],
      [0.94, -1.5], [0.94, 1.5],
    ];
    for (const [t, lane] of placements) {
      const { p } = trackFrame(t, lane);
      const group = new T.Group();
      group.position.set(p.x, 0, p.z);
      const cube = new T.Mesh(boxGeo, boxMat);
      cube.position.y = 0.85;
      cube.castShadow = true;
      group.add(cube);
      const pad = new T.Mesh(ringGeo, ringMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.03;
      group.add(pad);
      scene.add(group);
      this.boxes.push({ pos: p.clone(), group, cube, cooldown: 0 });
    }

    const sparkGeo = new T.BoxGeometry(0.11, 0.11, 0.11);
    for (let i = 0; i < 64; i++) {
      const mat = new T.MeshBasicMaterial({ color: '#ffcf6e', transparent: true, opacity: 0, depthWrite: false });
      const m = new T.Mesh(sparkGeo, mat);
      m.visible = false;
      scene.add(m);
      this.sparks.push({ m, life: 0, maxLife: 0.5, v: new T.Vector3() });
    }
  }

  reset() {
    for (const box of this.boxes) {
      box.cooldown = 0;
      box.group.visible = true;
    }
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles.length = 0;
    for (const h of this.hazards) this.scene.remove(h.mesh);
    this.hazards.length = 0;
    for (const s of this.sparks) {
      s.life = 0;
      s.m.visible = false;
    }
  }

  burst(pos, color = '#ffcf6e', count = 12) {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.sparkIndex++ % this.sparks.length];
      s.m.position.set(pos.x, pos.y + 0.5, pos.z);
      s.m.material.color.set(color);
      s.m.material.opacity = 1;
      s.m.scale.setScalar(1);
      s.m.visible = true;
      s.life = s.maxLife = 0.35 + Math.random() * 0.3;
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.5;
      s.v.set(Math.cos(a) * spd, 2.5 + Math.random() * 4.5, Math.sin(a) * spd);
    }
  }

  spawnSlipper(pos, yaw, ownerSlot, speed = 27) {
    const mesh = makeSlipperMesh();
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    mesh.position.set(pos.x + sin * 1.1, 0.52, pos.z + cos * 1.1);
    this.scene.add(mesh);
    this.projectiles.push({
      kind: 'slipper',
      mesh,
      pos: mesh.position,
      vel: new T.Vector3(sin * speed, 0, cos * speed),
      ownerSlot,
      homing: true,
      life: 3.4,
    });
  }

  spawnBobaVolley(pos, yaw, ownerSlot, speed = 29) {
    for (const spread of [-0.14, 0, 0.14]) {
      const a = yaw + spread;
      const sin = Math.sin(a);
      const cos = Math.cos(a);
      const mesh = makeBobaMesh();
      mesh.position.set(pos.x + sin * 1.15, 0.48, pos.z + cos * 1.15);
      this.scene.add(mesh);
      this.projectiles.push({
        kind: 'boba',
        mesh,
        pos: mesh.position,
        vel: new T.Vector3(sin * speed, 0, cos * speed),
        ownerSlot,
        homing: false,
        life: 2.8,
      });
    }
  }

  spawnBanana(pos, yaw, ownerSlot) {
    const mesh = makeBananaMesh();
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    mesh.position.set(pos.x - sin * 1.25, 0.02, pos.z - cos * 1.25);
    this.scene.add(mesh);
    if (this.hazards.length >= 16) {
      const oldest = this.hazards.shift();
      this.scene.remove(oldest.mesh);
    }
    this.hazards.push({
      kind: 'banana',
      mesh,
      pos: mesh.position,
      ownerSlot,
      radius: 0.95,
      consume: true,
      grace: 0.45,
      life: 28,
    });
  }

  spawnStinkyCloud(pos, yaw, ownerSlot) {
    const mesh = makeStinkyCloudMesh();
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    mesh.position.set(pos.x - sin * 1.9, 0.02, pos.z - cos * 1.9);
    this.scene.add(mesh);
    if (this.hazards.length >= 16) {
      const oldest = this.hazards.shift();
      this.scene.remove(oldest.mesh);
    }
    this.hazards.push({
      kind: 'stinky-tofu',
      mesh,
      pos: mesh.position,
      ownerSlot,
      radius: 2.1,
      consume: false,
      hitCooldowns: new Map(),
      grace: 0.75,
      life: 9.5,
    });
  }

  update(dt, time, racers, hooks, finalLap = false) {
    // Animate & check item boxes
    const respawnTime = finalLap ? 4 : 8;
    for (const box of this.boxes) {
      if (box.cooldown > 0) {
        box.cooldown -= dt;
        if (box.cooldown <= 0) box.group.visible = true;
        continue;
      }
      box.cube.rotation.y = time * 2.1;
      box.cube.rotation.x = Math.sin(time * 1.7) * 0.25;
      box.cube.position.y = 0.85 + Math.sin(time * 3.2 + box.pos.x) * 0.14;

      for (const r of racers) {
        if (!r.active || r.finished) continue;
        const dx = r.pos.x - box.pos.x;
        const dz = r.pos.z - box.pos.z;
        if (dx * dx + dz * dz < 1.35 * 1.35) {
          if (hooks.onPickup(r)) {
            box.cooldown = respawnTime;
            box.group.visible = false;
            this.burst(box.pos, '#ffe082', 10);
            break;
          }
        }
      }
    }

    // Update projectiles (藍白拖飛彈 / 巨型珍珠三連射)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.homing) {
        let bestTarget = null;
        let bestDistSq = 24 * 24;
        const curSpd = p.vel.length();
        _v2.copy(p.vel).divideScalar(Math.max(curSpd, 0.01));
        for (const r of racers) {
          if (!r.active || r.finished || r.slot === p.ownerSlot) continue;
          _v1.set(r.pos.x - p.pos.x, 0, r.pos.z - p.pos.z);
          const dSq = _v1.lengthSq();
          if (dSq < bestDistSq && dSq > 0.01) {
            const dot = (_v1.x * _v2.x + _v1.z * _v2.z) / Math.sqrt(dSq);
            if (dot > 0.25) {
              bestDistSq = dSq;
              bestTarget = r;
            }
          }
        }
        if (bestTarget) {
          _v1.set(bestTarget.pos.x - p.pos.x, 0, bestTarget.pos.z - p.pos.z).normalize();
          p.vel.lerp(_v1.multiplyScalar(curSpd), Math.min(1, dt * 4.5));
          p.vel.setLength(curSpd);
        }
      }

      p.pos.addScaledVector(p.vel, dt);
      if (p.kind === 'boba') {
        p.pos.y = 0.36 + Math.abs(Math.sin(time * 14 + i)) * 0.42;
      } else {
        p.mesh.rotation.y += dt * 16;
        p.mesh.rotation.z = Math.sin(time * 22) * 0.25;
      }

      let hit = false;
      for (const r of racers) {
        if (!r.active || r.finished || r.slot === p.ownerSlot) continue;
        const dx = r.pos.x - p.pos.x;
        const dz = r.pos.z - p.pos.z;
        if (dx * dx + dz * dz < 1.15 * 1.15) {
          hooks.onHit(r, p.kind, p.ownerSlot);
          this.burst(p.pos, p.kind === 'boba' ? '#4a3022' : '#57a8ff', 14);
          hit = true;
          break;
        }
      }
      if (hit) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update hazards (香蕉皮地雷 / 臭豆腐煙霧彈)
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.life -= dt;
      if (h.grace > 0) h.grace -= dt;
      if (h.life <= 0) {
        this.scene.remove(h.mesh);
        this.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'stinky-tofu') {
        h.mesh.rotation.y += dt * 0.9;
        const pulse = 1 + Math.sin(time * 4 + i) * 0.08;
        h.mesh.scale.setScalar(pulse * Math.min(1, h.life / 1.2));
      }
      let triggered = false;
      for (const r of racers) {
        if (!r.active || r.finished) continue;
        if (r.slot === h.ownerSlot && h.grace > 0) continue;
        if (h.hitCooldowns && (h.hitCooldowns.get(r.slot) ?? 0) > time) continue;
        const dx = r.pos.x - h.pos.x;
        const dz = r.pos.z - h.pos.z;
        if (dx * dx + dz * dz < h.radius * h.radius) {
          hooks.onHit(r, h.kind, h.ownerSlot);
          this.burst(h.pos, h.kind === 'stinky-tofu' ? '#95c93d' : '#ffe55c', 12);
          if (h.consume) {
            triggered = true;
            break;
          } else {
            h.hitCooldowns.set(r.slot, time + 2.4);
          }
        }
      }
      if (triggered) {
        this.scene.remove(h.mesh);
        this.hazards.splice(i, 1);
      }
    }

    // Update burst sparks
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.v.y -= 14 * dt;
      s.m.position.addScaledVector(s.v, dt);
      const t = Math.max(0, s.life / s.maxLife);
      s.m.material.opacity = t;
      s.m.scale.setScalar(0.4 + t * 0.9);
      if (s.life <= 0) s.m.visible = false;
    }
  }
}
