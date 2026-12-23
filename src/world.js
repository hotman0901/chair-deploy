import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const mat = (color, roughness = 0.8, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });

export function mesh(geo, material, parent, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function box(parent, w, h, d, material, x = 0, y = 0, z = 0, r = 0.035) {
  return mesh(new RoundedBoxGeometry(w, h, d, 2, r), material, parent, x, y, z);
}

function texture(draw, w = 512, h = 512, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let seed = 842;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

// High-detail asphalt with tire wear tracks and cracks
const roadTex = texture((c, w, h) => {
  c.fillStyle = '#53544f';
  c.fillRect(0, 0, w, h);
  // Subtle wheel wear bands
  c.fillStyle = 'rgba(38,40,37,0.22)';
  c.fillRect(w * 0.22, 0, w * 0.14, h);
  c.fillRect(w * 0.64, 0, w * 0.14, h);
  // Fine mineral grain
  for (let i = 0; i < 42000; i++) {
    const v = 64 + rand() * 58;
    c.fillStyle = `rgba(${v},${v},${v * 0.96},0.34)`;
    c.fillRect(rand() * w, rand() * h, rand() * 2 + 1, rand() * 2 + 1);
  }
  // White side edge lines
  c.fillStyle = '#e7e2cf';
  c.fillRect(w * 0.045, 0, w * 0.016, h);
  c.fillRect(w * 0.939, 0, w * 0.016, h);
  // Center dashed yellow line
  c.fillStyle = '#e4be5c';
  for (let y = 24; y < h; y += 128) {
    c.fillRect(w * 0.49, y, w * 0.02, 74);
  }
  // Fine asphalt cracks
  c.strokeStyle = 'rgba(36,36,34,0.45)';
  c.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    c.beginPath();
    let x = rand() * w, y = rand() * h;
    c.moveTo(x, y);
    for (let j = 0; j < 6; j++) {
      x += rand() * 36 - 18;
      y += rand() * 44;
      c.lineTo(x, y);
    }
    c.stroke();
  }
}, 512, 512, true);
roadTex.wrapS = T.ClampToEdgeWrapping;
roadTex.wrapT = T.RepeatWrapping;

const roadRough = texture((c, w, h) => {
  c.fillStyle = '#d4d4d4';
  c.fillRect(0, 0, w, h);
  // Slightly smoother polished tire tracks for golden afternoon glint
  c.fillStyle = '#a4a4a4';
  c.fillRect(w * 0.22, 0, w * 0.14, h);
  c.fillRect(w * 0.64, 0, w * 0.14, h);
  for (let i = 0; i < 16000; i++) {
    const v = 165 + rand() * 75;
    c.fillStyle = `rgb(${v},${v},${v})`;
    c.fillRect(rand() * w, rand() * h, 2, 2);
  }
}, 256, 256, false);
roadRough.wrapS = T.ClampToEdgeWrapping;
roadRough.wrapT = T.RepeatWrapping;

const groundTex = texture((c, w, h) => {
  c.fillStyle = '#7b7a6f';
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 64) {
    for (let x = 0; x < w; x += 64) {
      const v = 112 + rand() * 20;
      c.fillStyle = `rgb(${v},${v - 2},${v - 8})`;
      c.fillRect(x + 2, y + 2, 60, 60);
    }
  }
}, 512, 512, true);
groundTex.wrapS = groundTex.wrapT = T.RepeatWrapping;
groundTex.repeat.set(42, 42);

const tilesTex = texture((c, w, h) => {
  c.fillStyle = '#bfb8a6';
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 32) {
    for (let x = 0; x < w; x += 64) {
      const v = 178 + rand() * 24;
      c.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
      c.fillRect(x + 2, y + 2, 60, 28);
      c.fillStyle = '#eae3cd';
      c.fillRect(x + 2, y + 2, 60, 1);
    }
  }
});
tilesTex.wrapS = tilesTex.wrapT = T.RepeatWrapping;
tilesTex.repeat.set(3, 3);

const brickTex = texture((c, w, h) => {
  c.fillStyle = '#8d5b49';
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 24) {
    const shift = (y / 24) % 2 ? 32 : 0;
    for (let x = -32; x < w + 32; x += 64) {
      const r = 136 + rand() * 30;
      c.fillStyle = `rgb(${r},${r * 0.62},${r * 0.5})`;
      c.fillRect(x + shift + 2, y + 2, 60, 20);
    }
  }
});
brickTex.wrapS = brickTex.wrapT = T.RepeatWrapping;
brickTex.repeat.set(2, 2);

const metalTex = texture((c, w, h) => {
  c.fillStyle = '#687269';
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 12) {
    c.fillStyle = '#3f4b45';
    c.fillRect(0, y, w, 3);
    c.fillStyle = '#8f9789';
    c.fillRect(0, y + 3, w, 2);
  }
  for (let i = 0; i < 600; i++) {
    c.fillStyle = '#a68e6733';
    c.fillRect(rand() * w, rand() * h, rand() * 15, 2);
  }
});

function createSkyDome(scene) {
  const dayTex = texture((c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#4f7ea6');
    g.addColorStop(0.28, '#8cb1c7');
    g.addColorStop(0.47, '#dfd5be');
    g.addColorStop(0.55, '#f2c88d');
    g.addColorStop(0.68, '#d9b58a');
    g.addColorStop(1.0, '#8d8f7e');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // Warm afternoon sun halo
    const sunGrad = c.createRadialGradient(w * 0.22, h * 0.43, 8, w * 0.22, h * 0.43, 180);
    sunGrad.addColorStop(0, 'rgba(255,248,220,0.95)');
    sunGrad.addColorStop(0.25, 'rgba(255,222,158,0.45)');
    sunGrad.addColorStop(1, 'rgba(255,205,140,0)');
    c.fillStyle = sunGrad;
    c.fillRect(0, 0, w, h);
    // Soft painted clouds
    for (let i = 0; i < 26; i++) {
      const cx = rand() * w;
      const cy = h * (0.24 + rand() * 0.2);
      const rx = 50 + rand() * 110;
      const ry = 10 + rand() * 18;
      const cg = c.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cg.addColorStop(0, 'rgba(255,246,230,0.34)');
      cg.addColorStop(1, 'rgba(255,246,230,0)');
      c.save();
      c.translate(cx, cy);
      c.scale(1, ry / rx);
      c.beginPath();
      c.arc(0, 0, rx, 0, Math.PI * 2);
      c.fillStyle = cg;
      c.fill();
      c.restore();
    }
  }, 1024, 512, true);

  const nightTex = texture((c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#070d1f');
    g.addColorStop(0.32, '#101d3b');
    g.addColorStop(0.49, '#242544');
    g.addColorStop(0.56, '#462c42');
    g.addColorStop(0.7, '#1d1c2b');
    g.addColorStop(1.0, '#12151f');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // Soft moon glow
    const moon = c.createRadialGradient(w * 0.72, h * 0.26, 6, w * 0.72, h * 0.26, 95);
    moon.addColorStop(0, 'rgba(240,248,255,0.95)');
    moon.addColorStop(0.22, 'rgba(180,210,255,0.35)');
    moon.addColorStop(1, 'rgba(140,180,255,0)');
    c.fillStyle = moon;
    c.fillRect(0, 0, w, h);
    // Stars
    for (let i = 0; i < 240; i++) {
      const sx = rand() * w;
      const sy = rand() * h * 0.45;
      const sr = 0.6 + rand() * 1.6;
      c.fillStyle = `rgba(255,250,235,${0.35 + rand() * 0.65})`;
      c.beginPath();
      c.arc(sx, sy, sr, 0, Math.PI * 2);
      c.fill();
    }
  }, 1024, 512, true);

  const domeMat = new T.MeshBasicMaterial({ map: dayTex, side: T.BackSide, fog: false, depthWrite: false });
  const dome = new T.Mesh(new T.SphereGeometry(280, 32, 20), domeMat);
  scene.add(dome);
  return { dome, setNight(isNight) { domeMat.map = isNight ? nightTex : dayTex; domeMat.needsUpdate = true; } };
}

const glowMaterials = [];

function sign(parent, text, w, h, color = '#2e5a4b', ink = '#f7edd0', x = 0, y = 0, z = 0, vertical = false) {
  const cw = vertical ? 256 : 1024;
  const ch = vertical ? 768 : 256;
  const map = texture((c, tw, th) => {
    c.fillStyle = color;
    c.fillRect(0, 0, tw, th);
    c.strokeStyle = ink;
    c.lineWidth = vertical ? 8 : 6;
    c.strokeRect(12, 12, tw - 24, th - 24);
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (vertical) {
      const chars = [...text];
      const step = (th - 90) / Math.max(chars.length, 1);
      c.font = `900 ${Math.min(110, Math.floor(step * 0.85))}px "Noto Sans TC",sans-serif`;
      chars.forEach((ch, idx) => {
        c.fillText(ch, tw / 2, 48 + step * (idx + 0.5));
      });
    } else {
      c.font = '900 108px "Noto Sans TC",sans-serif';
      c.fillText(text, tw / 2, th / 2, tw - 56);
    }
  }, cw, ch, true);
  const signMat = new T.MeshStandardMaterial({
    map,
    roughness: 0.45,
    emissive: color,
    emissiveMap: map,
    emissiveIntensity: 0.28,
  });
  glowMaterials.push({ mat: signMat, day: 0.28, night: 1.15 });
  return mesh(new T.PlaneGeometry(w, h), signMat, parent, x, y, z);
}

// Larger, multi-corner Taiwan street circuit (~422m):
// Start straight -> fast right sweeper -> inner hairpin -> south chicane -> west sweeper
export const curve = new T.CatmullRomCurve3(
  [
    [0, -44], [34, -44], [62, -32], [66, -4], [46, 6],
    [60, 28], [40, 46], [10, 42], [-6, 22], [-28, 44],
    [-58, 34], [-66, 4], [-56, -30], [-34, -44],
  ].map(([x, z]) => new T.Vector3(x, 0, z)),
  true,
  'centripetal',
);

export const samples = Array.from({ length: 401 }, (_, i) => curve.getPointAt(i / 400));
export const trackLength = curve.getLength();

export function nearTrack(pos) {
  let index = 0;
  let d = Infinity;
  for (let i = 0; i < 400; i++) {
    const dd = (pos.x - samples[i].x) ** 2 + (pos.z - samples[i].z) ** 2;
    if (dd < d) {
      d = dd;
      index = i;
    }
  }
  return { index, t: index / 400, d: Math.sqrt(d), point: samples[index] };
}

export function trackFrame(t, offset = 0) {
  t = ((t % 1) + 1) % 1;
  const p = curve.getPointAt(t);
  const v = curve.getTangentAt(t);
  p.x += v.z * offset;
  p.z -= v.x * offset;
  return { p, yaw: Math.atan2(v.x, v.z) };
}

export function makeChair(color) {
  const g = new T.Group();
  const plastic = new T.MeshPhysicalMaterial({
    color,
    roughness: 0.28,
    metalness: 0.03,
    clearcoat: 0.48,
    clearcoatRoughness: 0.24,
  });
  const seat = box(g, 0.63, 0.075, 0.63, plastic, 0, 0.47, 0, 0.07);
  seat.rotation.x = 0.035;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const a = new T.Vector3(sx * 0.25, 0.46, sz * 0.24);
      const b = new T.Vector3(sx * 0.33, 0.025, sz * 0.33);
      const leg = mesh(new T.CylinderGeometry(0.032, 0.046, a.distanceTo(b), 9), plastic, g);
      leg.position.copy(a.clone().add(b).multiplyScalar(0.5));
      leg.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), a.clone().sub(b).normalize());
    }
  }
  // Curved molded back with slots
  const shape = new T.Shape();
  shape.moveTo(-0.3, 0);
  shape.lineTo(0.3, 0);
  shape.lineTo(0.34, 0.54);
  shape.quadraticCurveTo(0, 0.7, -0.34, 0.54);
  shape.closePath();
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.105;
    const hole = new T.Path();
    hole.moveTo(x - 0.025, 0.16);
    hole.lineTo(x - 0.025, 0.47);
    hole.quadraticCurveTo(x, 0.52, x + 0.025, 0.47);
    hole.lineTo(x + 0.025, 0.16);
    hole.quadraticCurveTo(x, 0.12, x - 0.025, 0.16);
    shape.holes.push(hole);
  }
  const back = mesh(
    new T.ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.015, bevelThickness: 0.012 }),
    plastic,
    g,
    0,
    0.48,
    -0.28,
  );
  back.rotation.x = -0.12;
  for (const s of [-1, 1]) {
    mesh(
      new T.TubeGeometry(
        new T.CatmullRomCurve3([
          new T.Vector3(s * 0.32, 0.53, 0.24),
          new T.Vector3(s * 0.35, 0.7, 0.17),
          new T.Vector3(s * 0.34, 0.71, -0.25),
        ]),
        14,
        0.025,
        8,
        false,
      ),
      plastic,
      g,
    );
  }
  return g;
}

export function makeWheelchair(color = '#2b5876') {
  const g = new T.Group();
  const chrome = new T.MeshStandardMaterial({ color: '#d8e0e4', roughness: 0.22, metalness: 0.82 });
  const rubber = new T.MeshStandardMaterial({ color: '#222624', roughness: 0.85, metalness: 0.05 });
  const fabric = new T.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02 });
  const darkPad = new T.MeshStandardMaterial({ color: '#2b3330', roughness: 0.7 });

  // Seat & backrest cushion
  box(g, 0.56, 0.07, 0.54, fabric, 0, 0.48, 0, 0.04);
  const back = box(g, 0.54, 0.52, 0.06, fabric, 0, 0.77, -0.26, 0.035);
  back.rotation.x = -0.08;

  // Chrome side frames, push handles, armrests, and under-seat X-brace
  for (const s of [-1, 1]) {
    mesh(new T.CylinderGeometry(0.018, 0.018, 0.62, 8), chrome, g, s * 0.29, 0.76, -0.27);
    // Push handle behind backrest
    const handle = mesh(new T.CylinderGeometry(0.02, 0.02, 0.2, 8), darkPad, g, s * 0.29, 1.06, -0.36);
    handle.rotation.x = Math.PI / 2;
    // Armrest support & pad
    mesh(new T.CylinderGeometry(0.016, 0.016, 0.24, 8), chrome, g, s * 0.3, 0.58, 0.22);
    box(g, 0.065, 0.045, 0.44, darkPad, s * 0.3, 0.71, -0.01, 0.02);
    // Side horizontal rail & front fork down to caster
    const rail = mesh(new T.CylinderGeometry(0.018, 0.018, 0.58, 8), chrome, g, s * 0.29, 0.44, 0.02);
    rail.rotation.x = Math.PI / 2;
    mesh(new T.CylinderGeometry(0.016, 0.016, 0.34, 8), chrome, g, s * 0.28, 0.27, 0.3);
    // Footrest plate
    box(g, 0.19, 0.025, 0.16, darkPad, s * 0.17, 0.14, 0.41, 0.01);
    // Front small caster wheel
    const caster = mesh(new T.TorusGeometry(0.095, 0.025, 8, 16), rubber, g, s * 0.28, 0.11, 0.31);
    caster.rotation.y = Math.PI / 2;
    const casterHub = mesh(new T.CylinderGeometry(0.055, 0.055, 0.03, 10), chrome, g, s * 0.28, 0.11, 0.31);
    casterHub.rotation.z = Math.PI / 2;
  }
  // Cross-brace under seat
  for (const s of [-1, 1]) {
    const brace = mesh(new T.CylinderGeometry(0.014, 0.014, 0.56, 6), chrome, g, 0, 0.3, -0.02);
    brace.rotation.z = s * 0.95;
  }

  // Two big spoked rear wheels (animated to spin with speed)
  const wheels = [];
  for (const s of [-1, 1]) {
    const wg = new T.Group();
    wg.position.set(s * 0.38, 0.35, -0.1);
    const tire = mesh(new T.TorusGeometry(0.32, 0.032, 10, 24), rubber, wg);
    tire.rotation.y = Math.PI / 2;
    const handRim = mesh(new T.TorusGeometry(0.265, 0.014, 8, 22), chrome, wg, s * 0.036, 0, 0);
    handRim.rotation.y = Math.PI / 2;
    const hub = mesh(new T.CylinderGeometry(0.045, 0.045, 0.06, 10), chrome, wg);
    hub.rotation.z = Math.PI / 2;
    for (let k = 0; k < 6; k++) {
      const spoke = mesh(new T.CylinderGeometry(0.008, 0.008, 0.6, 6), chrome, wg);
      spoke.rotation.x = (k * Math.PI) / 6;
    }
    g.add(wg);
    wheels.push(wg);
  }

  // Stainless steel IV drip stand mounted on the back-left side (visible from chase cam)
  const poleX = 0.34;
  const poleZ = -0.34;
  mesh(new T.CylinderGeometry(0.014, 0.018, 1.62, 8), chrome, g, poleX, 1.22, poleZ);
  // Top T-hook crossbar
  const topBar = mesh(new T.CylinderGeometry(0.011, 0.011, 0.28, 6), chrome, g, poleX, 2.02, poleZ);
  topBar.rotation.z = Math.PI / 2;

  // Swinging IV bag + liquid level + translucent tube
  const ivBag = new T.Group();
  ivBag.position.set(poleX + 0.11, 1.98, poleZ);
  const bagMat = new T.MeshPhysicalMaterial({
    color: '#d8f3ff',
    roughness: 0.12,
    metalness: 0,
    transparent: true,
    opacity: 0.65,
    clearcoat: 0.8,
  });
  const liquidMat = new T.MeshStandardMaterial({
    color: '#7cd4f5',
    emissive: '#3ea4cf',
    emissiveIntensity: 0.22,
    roughness: 0.2,
    transparent: true,
    opacity: 0.82,
  });
  box(ivBag, 0.15, 0.24, 0.075, bagMat, 0, -0.15, 0, 0.025);
  box(ivBag, 0.12, 0.14, 0.055, liquidMat, 0, -0.19, 0, 0.015);
  // Drip chamber beneath the bag
  mesh(new T.CylinderGeometry(0.016, 0.014, 0.09, 8), bagMat, ivBag, 0, -0.31, 0);
  g.add(ivBag);

  // Translucent IV tubing curving from drip chamber to rider's arm
  const tubeMat = new T.MeshStandardMaterial({ color: '#e6f6ff', transparent: true, opacity: 0.72, roughness: 0.25 });
  const tubeCurve = new T.CatmullRomCurve3([
    new T.Vector3(poleX + 0.11, 1.63, poleZ),
    new T.Vector3(poleX + 0.18, 1.22, poleZ + 0.16),
    new T.Vector3(0.32, 0.92, 0.06),
    new T.Vector3(0.24, 0.82, 0.24),
  ]);
  mesh(new T.TubeGeometry(tubeCurve, 18, 0.009, 6, false), tubeMat, g).castShadow = false;

  g.userData.wheels = wheels;
  g.userData.ivBag = ivBag;
  return g;
}

export function makePalanquin(color = '#a8221c') {
  const g = new T.Group();
  const redLacquer = new T.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.08, clearcoat: 0.65, clearcoatRoughness: 0.2 });
  const gold = new T.MeshStandardMaterial({ color: '#e6b84c', roughness: 0.28, metalness: 0.78, emissive: '#593d08', emissiveIntensity: 0.18 });
  const wood = new T.MeshStandardMaterial({ color: '#5c2e1c', roughness: 0.62 });
  const cloth = new T.MeshStandardMaterial({ color: '#8f1d18', roughness: 0.78 });
  const lanternMat = new T.MeshStandardMaterial({ color: '#e03122', emissive: '#ff4d2e', emissiveIntensity: 0.65, roughness: 0.35 });

  // Seat base & gold-trimmed skirt
  box(g, 0.76, 0.1, 0.76, redLacquer, 0, 0.46, 0, 0.03);
  box(g, 0.8, 0.04, 0.8, gold, 0, 0.41, 0, 0.015);
  // Decorative red-and-gold apron skirts on sides and back (leave front open for pedaling legs!)
  for (const s of [-1, 1]) {
    box(g, 0.04, 0.24, 0.68, cloth, s * 0.37, 0.3, 0, 0.01);
    box(g, 0.048, 0.035, 0.7, gold, s * 0.37, 0.19, 0, 0.008);
  }
  box(g, 0.72, 0.24, 0.04, cloth, 0, 0.3, -0.37, 0.01);
  box(g, 0.74, 0.035, 0.048, gold, 0, 0.19, -0.37, 0.008);

  // Backrest panel with gold frame
  box(g, 0.68, 0.54, 0.06, redLacquer, 0, 0.78, -0.34, 0.02);
  box(g, 0.56, 0.42, 0.07, gold, 0, 0.78, -0.34, 0.015);
  box(g, 0.48, 0.34, 0.075, cloth, 0, 0.78, -0.34, 0.01);

  // Long twin carrying poles (轎槓) extending front and back
  for (const s of [-1, 1]) {
    const pole = mesh(new T.CylinderGeometry(0.032, 0.036, 2.35, 10), wood, g, s * 0.43, 0.42, 0.05);
    pole.rotation.x = Math.PI / 2;
    // Gold end caps on poles
    for (const endZ of [-1.14, 1.24]) {
      const cap = mesh(new T.CylinderGeometry(0.038, 0.038, 0.08, 10), gold, g, s * 0.43, 0.42, endZ);
      cap.rotation.x = Math.PI / 2;
    }
    // Side handrails
    box(g, 0.05, 0.05, 0.66, gold, s * 0.38, 0.76, -0.02, 0.015);
  }

  // Four ornate red-and-gold corner pillars supporting the canopy
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      mesh(new T.CylinderGeometry(0.028, 0.032, 1.48, 8), redLacquer, g, sx * 0.39, 1.2, sz * 0.36);
      mesh(new T.CylinderGeometry(0.038, 0.038, 0.08, 8), gold, g, sx * 0.39, 1.88, sz * 0.36);
      mesh(new T.CylinderGeometry(0.038, 0.038, 0.08, 8), gold, g, sx * 0.39, 0.52, sz * 0.36);
    }
  }

  // Traditional tiered upturned temple roof (飛簷神轎頂)
  box(g, 0.98, 0.09, 0.94, redLacquer, 0, 1.94, 0, 0.02);
  box(g, 1.04, 0.04, 1.0, gold, 0, 1.9, 0, 0.01);
  // Four upturned roof eaves corners (燕尾飛簷)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const eave = box(g, 0.24, 0.055, 0.24, gold, sx * 0.52, 2.02, sz * 0.5, 0.015);
      eave.rotation.z = sx * 0.42;
      eave.rotation.x = -sz * 0.42;
    }
  }
  // Upper pagoda tier & golden gourd finial (金葫蘆頂)
  const upperRoof = mesh(new T.ConeGeometry(0.54, 0.34, 4), redLacquer, g, 0, 2.16, 0);
  upperRoof.rotation.y = Math.PI / 4;
  mesh(new T.SphereGeometry(0.085, 10, 8), gold, g, 0, 2.38, 0);
  mesh(new T.SphereGeometry(0.055, 10, 8), gold, g, 0, 2.49, 0);

  // Four swinging red lanterns hanging from the roof corners
  const lanterns = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lg = new T.Group();
      lg.position.set(sx * 0.5, 1.88, sz * 0.48);
      mesh(new T.CylinderGeometry(0.008, 0.008, 0.14, 6), gold, lg, 0, -0.07, 0);
      const bulb = mesh(new T.SphereGeometry(0.085, 10, 8), lanternMat, lg, 0, -0.18, 0);
      bulb.scale.set(0.88, 1.18, 0.88);
      mesh(new T.CylinderGeometry(0.045, 0.045, 0.025, 8), gold, lg, 0, -0.09, 0);
      mesh(new T.CylinderGeometry(0.04, 0.04, 0.025, 8), gold, lg, 0, -0.27, 0);
      mesh(new T.CylinderGeometry(0.012, 0.024, 0.1, 6), gold, lg, 0, -0.33, 0);
      g.add(lg);
      lanterns.push(lg);
    }
  }

  g.userData.lanterns = lanterns;
  return g;
}

export function makeGlamChair(color = '#e06c9f') {
  const g = new T.Group();
  const velvet = new T.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.05 });
  const lightPink = new T.MeshStandardMaterial({ color: '#f7b2cf', roughness: 0.65 });
  const roseGold = new T.MeshStandardMaterial({ color: '#e5a99c', roughness: 0.22, metalness: 0.84 });
  const darkMetal = new T.MeshStandardMaterial({ color: '#2b2d33', roughness: 0.4, metalness: 0.6 });
  const ringGlow = new T.MeshStandardMaterial({
    color: '#fff9eb',
    emissive: '#ffe9b8',
    emissiveIntensity: 0.95,
    roughness: 0.15,
  });

  // Plush vanity/salon cushion seat + shell-style tufted backrest
  box(g, 0.64, 0.1, 0.6, velvet, 0, 0.48, 0, 0.06);
  box(g, 0.56, 0.04, 0.52, lightPink, 0, 0.53, 0, 0.03);
  const back = box(g, 0.62, 0.58, 0.09, velvet, 0, 0.8, -0.28, 0.05);
  back.rotation.x = -0.1;
  // Rose-gold crown crest on top of backrest
  for (const [cx, cy, h] of [[-0.14, 1.13, 0.12], [0, 1.16, 0.17], [0.14, 1.13, 0.12]]) {
    mesh(new T.ConeGeometry(0.055, h, 4), roseGold, g, cx, cy, -0.31);
  }
  // Curved rose-gold armrests
  for (const s of [-1, 1]) {
    mesh(
      new T.TubeGeometry(
        new T.CatmullRomCurve3([
          new T.Vector3(s * 0.33, 0.52, 0.22),
          new T.Vector3(s * 0.36, 0.72, 0.14),
          new T.Vector3(s * 0.35, 0.73, -0.26),
        ]),
        12,
        0.024,
        8,
        false,
      ),
      roseGold,
      g,
    );
  }

  // Rose-gold swivel pedestal + 5-star caster base
  mesh(new T.CylinderGeometry(0.045, 0.05, 0.36, 10), roseGold, g, 0, 0.26, 0);
  const wheels = [];
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const arm = box(g, 0.045, 0.035, 0.38, roseGold, Math.sin(a) * 0.19, 0.1, Math.cos(a) * 0.19, 0.01);
    arm.rotation.y = a;
    const caster = mesh(new T.SphereGeometry(0.045, 8, 6), darkMetal, g, Math.sin(a) * 0.36, 0.05, Math.cos(a) * 0.36);
    wheels.push(caster);
  }

  // Front-mounted selfie ring-light boom arm + glowing ring light + phone
  const armCurve = new T.CatmullRomCurve3([
    new T.Vector3(-0.34, 0.55, 0.18),
    new T.Vector3(-0.36, 0.96, 0.42),
    new T.Vector3(-0.16, 1.24, 0.62),
  ]);
  mesh(new T.TubeGeometry(armCurve, 14, 0.015, 6, false), darkMetal, g);
  const ringLight = new T.Group();
  ringLight.position.set(-0.14, 1.28, 0.64);
  ringLight.rotation.y = -0.22;
  mesh(new T.TorusGeometry(0.2, 0.024, 10, 24), ringGlow, ringLight);
  // Phone clamped in the center of the ring light
  box(ringLight, 0.1, 0.17, 0.02, lightPink, 0, 0, 0, 0.008);
  g.add(ringLight);

  // Two cute fluffy charm tassels hanging from the back corners
  const charms = [];
  for (const s of [-1, 1]) {
    const cg = new T.Group();
    cg.position.set(s * 0.28, 1.04, -0.34);
    mesh(new T.CylinderGeometry(0.006, 0.006, 0.16, 6), roseGold, cg, 0, -0.08, 0);
    mesh(new T.SphereGeometry(0.068, 10, 8), lightPink, cg, 0, -0.18, 0);
    g.add(cg);
    charms.push(cg);
  }

  g.userData.charms = charms;
  g.userData.ringLight = ringLight;
  return g;
}

function buildRoadRibbon(halfWidth = 5.3, segments = 420) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const vRepeat = trackLength / 11;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const left = trackFrame(t, -halfWidth).p;
    const right = trackFrame(t, halfWidth).p;
    positions.push(left.x, 0.02, left.z, right.x, 0.02, right.z);
    uvs.push(0, t * vRepeat, 1, t * vRepeat);
    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createWorld(scene) {
  glowMaterials.length = 0;
  const sky = createSkyDome(scene);

  const world = new T.Group();
  scene.add(world);

  // Textured urban ground plane
  const groundMat = mat('#b0aa98', 0.92);
  groundMat.map = groundTex;
  const ground = mesh(new T.PlaneGeometry(540, 540), groundMat, world);
  ground.rotation.x = -Math.PI / 2;
  ground.castShadow = false;

  // Dedicated curved asphalt road ribbon with realistic roughness
  const roadMat = new T.MeshStandardMaterial({
    map: roadTex,
    roughnessMap: roadRough,
    roughness: 0.76,
    metalness: 0.05,
  });
  const roadMesh = mesh(buildRoadRibbon(5.3, 420), roadMat, world);
  roadMesh.castShadow = false;

  const curbRed = mat('#b33b2e', 0.72);
  const cream = mat('#d9cfb3', 0.75);
  const dark = mat('#2e3630', 0.78);
  const iron = mat('#555f59', 0.52, 0.55);
  const glass = mat('#5f8384', 0.16, 0.35);
  const whiteTile = mat('#e0dacc', 0.72);
  const darkTile = mat('#2c332d', 0.78);

  // Painted red-and-white curbs along both sides of the circuit
  const curbSteps = 340;
  const segLen = trackLength / curbSteps + 0.06;
  for (let i = 0; i < curbSteps; i++) {
    const t = i / curbSteps;
    for (const side of [-1, 1]) {
      const { p, yaw } = trackFrame(t, side * 5.28);
      const m = box(world, 0.2, 0.13, segLen, i % 4 < 2 ? curbRed : cream, p.x, 0.075, p.z, 0.015);
      m.rotation.y = yaw;
    }
  }

  // Checkered start/finish line + Taiwan street race gantry arch at t = 0
  const startF = trackFrame(0);
  const archGroup = new T.Group();
  archGroup.position.copy(startF.p);
  archGroup.rotation.y = startF.yaw;
  world.add(archGroup);
  for (let i = 0; i < 14; i++) {
    for (let j = 0; j < 3; j++) {
      const tile = box(archGroup, 0.7, 0.006, 0.5, (i + j) % 2 ? whiteTile : darkTile, -4.55 + i * 0.7, 0.026, -0.5 + j * 0.5, 0.001);
      tile.castShadow = false;
    }
  }
  for (const s of [-1, 1]) {
    box(archGroup, 0.42, 6.4, 0.42, curbRed, s * 5.65, 3.2, 0, 0.05);
    box(archGroup, 0.55, 0.35, 0.55, cream, s * 5.65, 0.2, 0, 0.04);
  }
  box(archGroup, 11.9, 0.55, 0.45, dark, 0, 6.25, 0, 0.05);
  const bannerFront = sign(archGroup, '民生大夜市盃 · CHAIR CLUB', 9.6, 1.15, '#8f2e24', '#fff2cc', 0, 5.55, 0.25);
  bannerFront.castShadow = false;
  const bannerBack = sign(archGroup, '塑膠椅甩尾大賽', 9.6, 1.15, '#2b5948', '#fff2cc', 0, 5.55, -0.25);
  bannerBack.rotation.y = Math.PI;
  bannerBack.castShadow = false;

  // Storefront buildings automatically placed along both sides with safe track clearance
  const shopNames = [
    ['阿財早餐店', '早餐', '#7b4336'],
    ['民生機車行', '機車', '#2f5d4b'],
    ['老王牛肉麵', '牛肉麵', '#8b3228'],
    ['永順五金行', '五金', '#34526b'],
    ['清心冷飲站', '冷飲', '#2d6a58'],
    ['古早味豆花', '豆花', '#8d5d2d'],
    ['金龍大藥局', '藥局', '#2d6847'],
    ['美美理髮廳', '理髮', '#6d445d'],
    ['阿明鹹酥雞', '鹹酥雞', '#964227'],
    ['正宗滷肉飯', '滷肉飯', '#7c4e24'],
  ];
  const wallMats = [
    Object.assign(mat('#d4ccb8', 0.8), { map: tilesTex }),
    Object.assign(mat('#b6c0b2', 0.82), { map: tilesTex }),
    Object.assign(mat('#b88974', 0.86), { map: brickTex }),
    mat('#c7bfa8', 0.85),
    mat('#9fa89c', 0.84),
  ];
  const facadeMat = Object.assign(mat('#c5bfb0', 0.78), { map: tilesTex });
  const shutterMat = new T.MeshStandardMaterial({ map: metalTex, roughness: 0.72, metalness: 0.35 });
  const awnMats = [mat('#a85942', 0.78), mat('#5f8776', 0.78), mat('#3f6178', 0.78)];
  const placedBuildings = [];

  function building(x, z, w, h, d, rot, index) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    world.add(g);

    box(g, w, h, d, wallMats[index % wallMats.length], 0, h / 2, -d / 2, 0.06);
    box(g, w, 3.6, 0.18, facadeMat, 0, 1.8, 0.06);
    box(g, w - 0.7, 2.6, 0.1, shutterMat, 0, 1.4, 0.17);
    box(g, w + 0.3, 0.22, 2.0, cream, 0, 3.55, 0.65);

    const [shopName, shortName, signColor] = shopNames[index % shopNames.length];
    sign(g, shopName, w - 0.4, 0.95, signColor, '#fff1c9', 0, 3.1, 1.66);

    // Classic protruding Taiwan vertical street sign
    if (index % 2 === 0) {
      const vs = sign(g, shortName, 0.95, 2.9, signColor, '#fff1c9', w / 2 + 0.52, 5.4, 1.1, true);
      vs.rotation.y = Math.PI / 2;
      const vs2 = sign(g, shortName, 0.95, 2.9, signColor, '#fff1c9', w / 2 + 0.48, 5.4, 1.1, true);
      vs2.rotation.y = -Math.PI / 2;
      box(g, 0.55, 0.06, 0.06, iron, w / 2 + 0.22, 6.2, 1.1);
      box(g, 0.55, 0.06, 0.06, iron, w / 2 + 0.22, 4.6, 1.1);
    }

    const awn = box(g, w + 0.16, 0.08, 1.55, awnMats[index % awnMats.length], 0, 2.52, 0.96);
    awn.rotation.x = 0.17;
    for (let k = 0; k < Math.floor(w / 0.55); k++) {
      const stripe = box(g, 0.22, 0.012, 1.55, cream, -w / 2 + 0.28 + k * 0.55, 2.57, 0.96, 0.004);
      stripe.rotation.x = 0.17;
    }

    const floors = Math.floor((h - 4) / 2.75);
    for (let f = 0; f < floors; f++) {
      for (let j = -1; j <= 1; j++) {
        const wx = j * w * 0.29;
        const wy = 5.1 + f * 2.75;
        box(g, 1.5, 1.65, 0.1, dark, wx, wy, 0.1);
        box(g, 1.28, 1.42, 0.12, glass, wx, wy, 0.17);
        box(g, 0.04, 1.42, 0.05, cream, wx, wy, 0.25);
        box(g, 1.62, 0.08, 0.3, cream, wx, wy - 0.82, 0.22);
        if (j === 1) {
          box(g, 0.78, 0.5, 0.48, iron, wx, wy - 0.66, 0.46);
        }
      }
    }
    for (const s of [-1, 1]) box(g, 0.24, 3.5, 0.24, cream, s * (w / 2 - 0.14), 1.75, 1.35);
    box(g, w + 0.35, 0.2, d + 0.35, cream, 0, h, -d / 2);
  }

  let bIdx = 0;
  for (let i = 0; i < 42; i++) {
    const t = i / 42;
    for (const side of [-1, 1]) {
      const f = trackFrame(t, side * 12.2);
      // Verify clearance from every other part of the circuit and other buildings
      if (nearTrack(f.p).d < 10.6) continue;
      if (placedBuildings.some(b => b.distanceToSquared(f.p) < 8.8 * 8.8)) continue;
      placedBuildings.push(f.p.clone());
      const w = 8.4 + (bIdx % 3) * 0.8;
      const h = 8.2 + (bIdx % 4) * 2.4;
      const rot = f.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
      building(f.p.x, f.p.z, w, h, 6.8, rot, bIdx++);
    }
  }

  // Street lamps, planters, and parked scooters along road edges
  const scooterColors = ['#e1dac7', '#5b7f81', '#8a5547', '#4a6274', '#c9a659'];
  const leafDark = mat('#5c6e44', 0.85);
  const leafLight = mat('#778b53', 0.85);
  const potMat = mat('#9b6047', 0.82);
  const trunkMat = mat('#6d5c45', 0.88);
  const lampGlow = new T.MeshStandardMaterial({ color: '#fff3cc', emissive: '#ffd580', emissiveIntensity: 0.7, roughness: 0.2 });
  glowMaterials.push({ mat: lampGlow, day: 0.7, night: 2.2 });

  function planter(x, z) {
    box(world, 0.9, 0.6, 0.9, potMat, x, 0.3, z, 0.1);
    mesh(new T.CylinderGeometry(0.04, 0.06, 1.45, 7), trunkMat, world, x, 1.05, z);
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4;
      const y = 1.3 + i * 0.1;
      const leaf = mesh(new T.SphereGeometry(0.3, 7, 5), i % 2 ? leafDark : leafLight, world, x + Math.cos(a) * 0.34, y, z + Math.sin(a) * 0.34);
      leaf.scale.set(1, 0.45, 1);
    }
  }

  function scooter(x, z, rot, col) {
    const g = new T.Group();
    world.add(g);
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    const paint = mat(col, 0.34, 0.12);
    for (const zz of [-0.48, 0.48]) {
      const wheel = mesh(new T.TorusGeometry(0.23, 0.065, 7, 16), dark, g, 0, 0.27, zz);
      wheel.rotation.y = Math.PI / 2;
      mesh(new T.CylinderGeometry(0.12, 0.12, 0.16, 10), iron, g, 0, 0.27, zz).rotation.z = Math.PI / 2;
    }
    box(g, 0.46, 0.43, 0.75, paint, 0, 0.55, -0.2, 0.15);
    box(g, 0.45, 0.12, 0.65, dark, 0, 0.83, -0.22, 0.07);
    const front = box(g, 0.5, 0.69, 0.2, paint, 0, 0.62, 0.42, 0.13);
    front.rotation.x = 0.2;
    box(g, 0.5, 0.2, 0.22, paint, 0, 1.09, 0.5, 0.07);
    box(g, 0.2, 0.11, 0.04, lampGlow, 0, 1.1, 0.63);
    for (const s of [-1, 1]) {
      box(g, 0.25, 0.035, 0.04, dark, s * 0.32, 1.1, 0.47);
    }
  }

  for (let i = 0; i < 36; i++) {
    const t = (i + 0.3) / 36;
    const side = i % 2 === 0 ? 1 : -1;
    const fp = trackFrame(t, side * 6.5);
    if (nearTrack(fp.p).d < 5.9) continue;
    if (i % 3 === 0) {
      const pole = new T.Group();
      pole.position.set(fp.p.x, 0, fp.p.z);
      pole.rotation.y = fp.yaw + (side > 0 ? Math.PI : 0);
      world.add(pole);
      mesh(new T.CylinderGeometry(0.07, 0.12, 7.0, 8), iron, pole, 0, 3.5, 0);
      box(pole, 2.2, 0.07, 0.09, iron, 0.95, 6.8, 0);
      box(pole, 0.85, 0.14, 0.38, lampGlow, 1.75, 6.7, 0);
    } else if (i % 3 === 1) {
      scooter(fp.p.x, fp.p.z, fp.yaw + (side > 0 ? 0.55 : -0.55), scooterColors[i % scooterColors.length]);
    } else {
      planter(fp.p.x, fp.p.z);
    }
  }

  // Festive Taiwan street red-and-gold lantern strings spanning overhead
  const lanternRed = new T.MeshStandardMaterial({ color: '#d93829', emissive: '#ff5233', emissiveIntensity: 0.55, roughness: 0.4 });
  const lanternGold = new T.MeshStandardMaterial({ color: '#f2b84b', emissive: '#ffbf47', emissiveIntensity: 0.55, roughness: 0.4 });
  glowMaterials.push({ mat: lanternRed, day: 0.55, night: 1.65 });
  glowMaterials.push({ mat: lanternGold, day: 0.55, night: 1.65 });
  for (const t of [0.16, 0.36, 0.58, 0.78, 0.92]) {
    const left = trackFrame(t, -6.4).p;
    const right = trackFrame(t, 6.4).p;
    const mid = left.clone().add(right).multiplyScalar(0.5);
    const wirePts = [
      new T.Vector3(left.x, 6.8, left.z),
      new T.Vector3(mid.x, 5.9, mid.z),
      new T.Vector3(right.x, 6.8, right.z),
    ];
    const wireCurve = new T.CatmullRomCurve3(wirePts);
    mesh(new T.TubeGeometry(wireCurve, 18, 0.018, 4, false), dark, world).castShadow = false;
    for (let k = 1; k <= 7; k++) {
      const lp = wireCurve.getPointAt(k / 8);
      const l = mesh(new T.SphereGeometry(0.24, 10, 8), k % 2 ? lanternRed : lanternGold, world, lp.x, lp.y - 0.25, lp.z);
      l.scale.set(0.85, 1.15, 0.85);
      l.castShadow = false;
    }
  }

  // Glowing boost pads on the asphalt
  const boostPadTex = texture((c, w, h) => {
    c.fillStyle = 'rgba(14, 38, 46, 0.85)';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#6cf7ff';
    c.lineWidth = 10;
    c.strokeRect(8, 8, w - 16, h - 16);
    for (let i = 0; i < 3; i++) {
      const y = h * 0.24 + i * (h * 0.26);
      c.beginPath();
      c.moveTo(w * 0.2, y + 36);
      c.lineTo(w * 0.5, y - 22);
      c.lineTo(w * 0.8, y + 36);
      c.strokeStyle = i === 0 ? '#ffe66d' : '#58f2ff';
      c.lineWidth = 22;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.stroke();
    }
  }, 256, 512, true);
  const boostPadMat = new T.MeshStandardMaterial({
    map: boostPadTex,
    emissive: '#4ce8ff',
    emissiveMap: boostPadTex,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    transparent: true,
  });
  glowMaterials.push({ mat: boostPadMat, day: 0.85, night: 1.7 });
  const boostPads = [];
  for (const [t, lane] of [[0.04, 0], [0.23, -1.6], [0.43, 1.4], [0.57, -1.2], [0.73, 0], [0.87, -1.5]]) {
    const { p, yaw } = trackFrame(t, lane);
    const pad = new T.Mesh(new T.PlaneGeometry(2.3, 4.4), boostPadMat);
    pad.position.set(p.x, 0.036, p.z);
    pad.rotation.set(-Math.PI / 2, yaw + Math.PI, 0, 'YXZ');
    pad.userData.dynamic = true;
    world.add(pad);
    boostPads.push({ pos: p.clone(), radius: 1.9, cooldown: 0 });
  }

  // Glossy oil/water puddles that trigger slick slides
  const puddleMat = new T.MeshPhysicalMaterial({
    color: '#20384a',
    emissive: '#102436',
    emissiveIntensity: 0.2,
    roughness: 0.06,
    metalness: 0.25,
    clearcoat: 1,
    transparent: true,
    opacity: 0.78,
  });
  const puddles = [];
  for (const [t, lane] of [[0.15, 1.5], [0.33, -1.3], [0.51, 1.8], [0.68, -1.8], [0.84, 1.6]]) {
    const { p } = trackFrame(t, lane);
    const puddle = new T.Mesh(new T.CircleGeometry(1.75, 18), puddleMat);
    puddle.position.set(p.x, 0.033, p.z);
    puddle.rotation.x = -Math.PI / 2;
    puddle.scale.set(1.25, 0.85, 1);
    puddle.userData.dynamic = true;
    world.add(puddle);
    puddles.push({ pos: p.clone(), radius: 1.7, cooldown: 0 });
  }

  // Traffic cones (dynamic gameplay obstacles)
  const obstacles = [];
  const coneSpots = [
    [0.11, -2.6], [0.125, -2.6],
    [0.29, 2.4], [0.305, 2.4],
    [0.47, -2.5], [0.485, -2.5],
    [0.62, 2.3], [0.635, 2.3],
    [0.77, -2.4], [0.785, -2.4],
    [0.90, 2.4], [0.915, 2.4],
  ];
  const coneOrange = mat('#d9682c', 0.55);
  for (const [t, lane] of coneSpots) {
    const { p } = trackFrame(t, lane);
    const g = new T.Group();
    g.position.copy(p);
    g.userData.dynamic = true;
    world.add(g);
    box(g, 0.55, 0.07, 0.55, dark, 0, 0.04, 0);
    mesh(new T.ConeGeometry(0.21, 0.65, 14), coneOrange, g, 0, 0.4, 0);
    mesh(new T.CylinderGeometry(0.12, 0.16, 0.14, 14), cream, g, 0, 0.4, 0);
    obstacles.push({ pos: p, radius: 0.48, mesh: g });
  }

  // Merge static geometry by material to keep draw calls small
  world.updateMatrixWorld(true);
  const batches = new Map();
  const originals = [];
  world.traverse(o => {
    if (!o.isMesh) return;
    let parent = o;
    while (parent && parent !== world) {
      if (parent.userData.dynamic) return;
      parent = parent.parent;
    }
    const m = o.material;
    const key = [
      m.color?.getHexString(),
      m.roughness,
      m.metalness,
      m.map?.uuid,
      m.roughnessMap?.uuid,
      m.emissive?.getHexString(),
      m.emissiveIntensity,
      m.side,
      o.castShadow,
    ].join('|');
    if (!batches.has(key)) batches.set(key, { material: m, cast: o.castShadow, geos: [] });
    let g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    batches.get(key).geos.push(g);
    originals.push(o);
  });
  for (const o of originals) {
    o.removeFromParent();
    o.geometry.dispose();
  }
  for (const { material, cast, geos } of batches.values()) {
    const combined = mergeGeometries(geos);
    if (combined) mesh(combined, material, world).castShadow = cast;
    for (const g of geos) g.dispose();
  }

  function setTheme(theme) {
    const isNight = theme === 'night';
    sky.setNight(isNight);
    for (const entry of glowMaterials) {
      entry.mat.emissiveIntensity = isNight ? entry.night : entry.day;
    }
  }

  return { world, obstacles, boostPads, puddles, setTheme };
}
