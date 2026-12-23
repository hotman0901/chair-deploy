// The three drivers, modelled entirely in code as big-headed vinyl-toy figures.
// Units are metres in chair space: seat top at y = .53, facing +z, x > 0 is the driver's left.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _v = new T.Vector3();
const vec = p => new T.Vector3(...p);
const bell = (value, centre, width) => Math.exp(-(((value - centre) / width) ** 2));
const smooth = T.MathUtils.smoothstep;
const lerp = T.MathUtils.lerp;

const paint = (color, roughness = .7, extra = {}) => new T.MeshStandardMaterial({ color, roughness, ...extra });
const goldPaint = () => paint('#f4c044', .25, { metalness: .8, emissive: '#6a4806', emissiveIntensity: .3 });

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/* ---------- Skeleton ---------- */

const joints = {
  Hips: [0, .58, -.07],
  Spine: [0, .6, -.08],
  Head: [0, .985, -.055],
  LeftArm: [.158, .895, -.06],
  RightArm: [-.158, .895, -.06],
  LeftUpLeg: [.088, .6, -.03],
  RightUpLeg: [-.088, .6, -.03],
  LeftLeg: [.125, .595, .32],
  RightLeg: [-.125, .595, .32],
};
const parents = { Spine: 'Hips', Head: 'Spine', LeftArm: 'Spine', RightArm: 'Spine', LeftUpLeg: 'Hips', RightUpLeg: 'Hips', LeftLeg: 'LeftUpLeg', RightLeg: 'RightUpLeg' };

function makeSkeleton() {
  const holder = new T.Group();
  const bones = {};
  for (const [name, at] of Object.entries(joints)) {
    const bone = new T.Group();
    const parent = parents[name];
    bone.position.copy(vec(at));
    if (parent) bone.position.sub(vec(joints[parent]));
    (parent ? bones[parent] : holder).add(bone);
    // Parts are placed in chair space; this cancels the joint's own offset.
    bone.userData.parts = new T.Group();
    bone.userData.parts.position.copy(vec(at)).negate();
    bone.add(bone.userData.parts);
    bones[name] = bone;
  }
  return { holder, bones };
}

/** One mesh per material and joint, instead of dozens of tiny draw calls. */
function bake(group) {
  const byMaterial = new Map();
  group.updateMatrixWorld(true);
  const toGroup = group.matrixWorld.clone().invert();
  const loose = [];
  group.traverse(o => { if (o.isMesh) loose.push(o); });
  for (const part of loose) {
    let geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    geometry.applyMatrix4(toGroup.clone().multiply(part.matrixWorld));
    for (const name of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(name)) geometry.deleteAttribute(name);
    }
    if (!byMaterial.has(part.material)) byMaterial.set(part.material, []);
    byMaterial.get(part.material).push(geometry);
  }
  group.clear();
  for (const [material, geometries] of byMaterial) {
    const merged = new T.Mesh(mergeGeometries(geometries), material);
    merged.castShadow = !material.transparent;
    // Street shadows are too coarse for faces this close to the camera, so riders only cast them.
    group.add(merged);
  }
}

/* ---------- Building blocks ---------- */

// Mesh density for the rider being built: 1 for close-ups, lower for opponents and phones.
let detail = 1;
const steps = (count, least = 4) => Math.max(least, Math.round(count * detail));

function add(parent, geometry, material, position, rotation, scale) {
  const mesh = new T.Mesh(geometry, material);
  if (position) mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  if (scale) typeof scale === 'number' ? mesh.scale.setScalar(scale) : mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}
const ball = (parent, material, position, scale, rotation) => add(parent, new T.SphereGeometry(1, steps(24, 8), steps(16, 6)), material, position, rotation, scale);

/** Surface from a function of (u, v) in 0..1, with v = 0 at the top. */
function surface(columns, rows, point) {
  const geometry = new T.PlaneGeometry(1, 1, columns, rows);
  const position = geometry.attributes.position;
  for (let row = 0, i = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++, i++) {
      point(column / columns, row / rows, _v);
      position.setXYZ(i, _v.x, _v.y, _v.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Make the first and last column share normals, hiding the seam of a closed surface. */
function closeSeam(geometry, columns) {
  const normal = geometry.attributes.normal;
  const other = new T.Vector3();
  for (let i = 0; i < normal.count; i += columns + 1) {
    _v.fromBufferAttribute(normal, i).add(other.fromBufferAttribute(normal, i + columns)).normalize();
    normal.setXYZ(i, _v.x, _v.y, _v.z);
    normal.setXYZ(i + columns, _v.x, _v.y, _v.z);
  }
  return geometry;
}

/** Tube through points whose radius follows size(t); rounded, closed ends. */
function limb(points, size, { segments = 24, sides = 20, flat = 1 } = {}) {
  segments = steps(segments, 6);
  sides = steps(sides, 5);
  const curve = new T.CatmullRomCurve3(points.map(vec));
  const frames = curve.computeFrenetFrames(segments, false);
  const cap = steps(5, 2);
  const rows = segments + cap * 2;
  const geometry = surface(sides, rows, (u, v, out) => {
    const row = Math.round(v * rows);
    const ring = T.MathUtils.clamp(row - cap, 0, segments);
    const t = ring / segments;
    let radius = size(t);
    let push = 0;
    if (row < cap || row > rows - cap) {
      const angle = ((row < cap ? cap - row : row - rows + cap) / cap) * Math.PI / 2;
      push = Math.sin(angle) * radius * (row < cap ? -1 : 1);
      radius *= Math.cos(angle);
    }
    const a = u * Math.PI * 2;
    out.copy(curve.getPointAt(t))
      .addScaledVector(frames.tangents[ring], push)
      .addScaledVector(frames.normals[ring], -Math.cos(a) * radius)
      .addScaledVector(frames.binormals[ring], Math.sin(a) * radius * flat);
  });
  return closeSeam(geometry, sides);
}
const taper = (from, to) => t => lerp(from, to, t);

/** Upright body of revolution, squashed front to back. rows: [y, half width]. */
function bodyOf(profile, depth, bulge = () => 0) {
  const curve = new T.SplineCurve(profile.map(([y, r]) => new T.Vector2(r, y)));
  const columns = steps(48);
  const geometry = surface(columns, steps(40), (u, v, out) => {
    const p = curve.getPoint(1 - v);
    const a = Math.PI + u * Math.PI * 2; // Seam at the back, front centre at u = .5.
    const radius = Math.max(p.x, 0);
    out.set(Math.sin(a) * radius, p.y, -.075 + Math.cos(a) * radius * depth);
    if (Math.cos(a) > 0) out.z += bulge(p.y) * Math.cos(a) ** 1.5;
  });
  // Height-based v, so prints land where they are drawn.
  const { uv, position } = geometry.attributes;
  const low = profile[0][0];
  const high = profile.at(-1)[0];
  for (let i = 0; i < uv.count; i++) uv.setY(i, (position.getY(i) - low) / (high - low));
  return closeSeam(geometry, columns);
}

/* ---------- Head ---------- */

const FACE = .25; // Half the width of the square the face is drawn on.

/** Analytic head: a rounded egg with full cheeks. Everything on the head is placed with it. */
function headShape({ width = .19, height = .2, depth = .182, cheek = .1, jaw = 0 }) {
  const centre = new T.Vector3(0, 1.165, -.04);
  const wide = y => width * (1 + cheek * bell(y, -.38, .36) - .05 * smooth(y, .3, 1) + jaw * bell(y, -.7, .25));
  const deep = (y, z) => depth * (z > 0 ? .97 + .05 * bell(y, -.4, .4) : 1.04);
  const on = (x, y, z, out, puff = 1) => out.set(x * wide(y) * puff, y * height * puff, z * deep(y, z) * puff).add(centre);
  return {
    centre,
    /** Point from polar angle (0 = crown) and azimuth (0 = face, + = driver's left). */
    polar: (theta, azimuth, puff, out) => on(Math.sin(theta) * Math.sin(azimuth), Math.cos(theta), Math.sin(theta) * Math.cos(azimuth), out, puff),
    /** Front surface at (x, y) measured from the head's centre. */
    front(x, y, lift = 0) {
      const Y = y / height;
      const X = x / wide(Y);
      const Z = Math.sqrt(Math.max(0, 1 - X * X - Y * Y));
      return [x, centre.y + y, centre.z + Z * deep(Y, 1) + lift];
    },
  };
}

function buildHead(parts, shape, skin, drawFace, nose = 1) {
  const face = paint('#ffffff', skin.roughness, {
    map: canvasTexture(1024, 1024, (c, size) => {
      c.fillStyle = `#${skin.color.getHexString()}`;
      c.fillRect(0, 0, size, size);
      // Draw in metres with y up, matching the head's own coordinates.
      c.setTransform(size / 2 / FACE, 0, 0, -size / 2 / FACE, size / 2, size / 2);
      c.lineCap = c.lineJoin = 'round';
      drawFace(c);
    }),
  });
  const ring = steps(36) * 2; // Even, so a column runs down the middle of the face.
  const skull = surface(ring, steps(48), (u, v, out) => shape.polar(Math.max(v * Math.PI, .0001), Math.PI + u * Math.PI * 2, 1, out));
  closeSeam(skull, ring);
  const { uv, position } = skull.attributes;
  for (let i = 0; i < uv.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i) - shape.centre.y;
    // The back of the head samples the blank margin instead of a mirrored face.
    if (position.getZ(i) < shape.centre.z - .001) uv.setXY(i, x < 0 ? .02 : .98, .5 + y / FACE / 2);
    else uv.setXY(i, .5 + x / FACE / 2, .5 + y / FACE / 2);
  }
  add(parts, skull, face);
  for (const s of [-1, 1]) {
    ball(parts, skin, [s * .192, shape.centre.y - .02, -.052], [.022, .042, .032], [0, s * -.35, s * -.12]);
    ball(parts, skin, [s * .206, shape.centre.y - .022, -.046], [.009, .024, .016], [0, s * -.35, s * -.12]);
  }
  ball(parts, skin, shape.front(0, -.047, .002 - (1 - nose) * .006), [.02 * nose, .0145 * nose, .014 * nose]);
  add(parts, limb([[0, .93, -.07], [0, 1.03, -.06]], taper(.066, .06)), skin);
}

/** Hair or hat that follows the skull between two polar angles, thinning to nothing at its edge. */
function shell(shape, { from = () => 0, to, thickness, puff = 1.012, rim = .82 }) {
  const columns = steps(96);
  return closeSeam(surface(columns, steps(28), (u, v, out) => {
    const azimuth = Math.PI + u * Math.PI * 2;
    const a = Math.abs(azimuth > Math.PI ? azimuth - Math.PI * 2 : azimuth); // 0 = front, PI = back.
    const start = from(a);
    const end = to(a);
    const theta = Math.max(lerp(start, end, v), .0001);
    const edge = 1 - smooth(v, rim, 1) ** 2;
    const inner = start > .01 ? smooth(v, 0, 1 - rim) : 1;
    shape.polar(theta, azimuth, lerp(.975, puff + thickness, edge * inner * smooth(end - start, 0, .4)), out); // Edges tuck under the skin.
  }), columns);
}

/* ---------- Drawing helpers for faces ---------- */

function stroke(c, color, width, points) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  if (points.length === 6) c.quadraticCurveTo(...points.slice(2));
  else c.bezierCurveTo(...points.slice(2));
  c.stroke();
}
function oval(c, color, x, y, rx, ry, rotation = 0) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  c.fill();
}
function blush(c, color, x, y, radius) {
  const glow = c.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, color);
  glow.addColorStop(1, `${color.slice(0, 7)}00`);
  oval(c, glow, x, y, radius, radius);
}
/** Dark almond eye. lid = how much the upper lid covers. */
function eye(c, s, { x = .074, y = -.004, w = .031, h = .029, lid = 0, tilt = .1, iris = '#3b2015' }) {
  c.save();
  c.translate(s * x, y);
  c.scale(s, 1);
  c.rotate(tilt);
  const almond = () => {
    c.beginPath();
    c.moveTo(-w, -h * .1);
    c.bezierCurveTo(-w * .6, h * (1.25 - lid), w * .6, h * (1.25 - lid), w, h * .12);
    c.bezierCurveTo(w * .65, -h * 1.05, -w * .6, -h * 1.05, -w, -h * .1);
    c.closePath();
  };
  c.save();
  almond();
  c.fillStyle = '#fffdf8';
  c.fill();
  c.clip();
  oval(c, iris, 0, 0, h * .84, h * .94);
  oval(c, '#120907', 0, h * .06, h * .5, h * .58);
  oval(c, '#7a4a2e', 0, -h * .52, h * .42, h * .2);
  c.fillStyle = '#3a201830';
  c.fillRect(-w, h * (.52 - lid), w * 2, h);
  c.restore();
  c.scale(s, 1); // Highlights stay on the same side in both eyes.
  oval(c, '#ffffff', -h * .26, h * (.34 - lid * .5), h * .22, h * .25);
  oval(c, '#ffffffcc', h * .3, -h * .3, h * .1, h * .11);
  c.scale(s, 1);
  c.strokeStyle = '#1d1210';
  c.lineWidth = .0062;
  c.beginPath();
  c.moveTo(-w, -h * .1);
  c.bezierCurveTo(-w * .6, h * (1.25 - lid), w * .6, h * (1.25 - lid), w * 1.06, h * .14);
  c.stroke();
  c.restore();
}

/* ---------- Shared body ---------- */

const mirrored = (s, [x, y, z]) => [s * x, y, z];

function buildArm(bones, s, { skin, sleeve, sleeveEnd = .5, bulk = 1, forearm = skin, cuff }) {
  const parts = bones[s > 0 ? 'LeftArm' : 'RightArm'].userData.parts;
  const path = [[.15, .888, -.06], [.232, .77, -.05], [.272, .728, .02], [.302, .774, .15]].map(p => mirrored(s, p));
  const curve = new T.CatmullRomCurve3(path.map(vec));
  const between = (from, to) => Array.from({ length: 7 }, (_, i) => curve.getPointAt(lerp(from, to, i / 6)).toArray());
  add(parts, limb(between(0, .6), t => lerp(.05, .041, t) * bulk), skin);
  add(parts, limb(between(.52, 1), t => lerp(.0415, .032, t) * bulk), forearm);
  add(parts, limb(between(0, sleeveEnd), t => lerp(.062, .057, t) * bulk + .004), sleeve);
  if (cuff) add(parts, limb(between(sleeveEnd - .035, sleeveEnd + .035), () => .058 * bulk), cuff);
  // A relaxed mitten hand over the armrest: palm, thumb and four finger tips.
  ball(parts, skin, mirrored(s, [.308, .789, .185]), [.037, .024, .042], [.12, 0, 0]);
  add(parts, limb([[.282, .79, .175], [.27, .786, .205], [.272, .779, .226]].map(p => mirrored(s, p)), taper(.0145, .011), { segments: 8, sides: 10 }), skin);
  for (let i = 0; i < 4; i++) {
    const x = .286 + i * .0155;
    add(parts, limb([[x, .793, .205], [x, .787, .232], [x, .769, .243]].map(p => mirrored(s, p)), taper(.0112, .0098), { segments: 8, sides: 10 }), skin);
  }
}

function buildLeg(bones, s, { ankle, thigh, shin, bulk = 1, reach = 0, thighMaterial, shinMaterial }) {
  const side = s > 0 ? 'Left' : 'Right';
  const upper = bones[`${side}UpLeg`].userData.parts;
  const lower = bones[`${side}Leg`].userData.parts;
  bones[`${side}Leg`].position.z += reach; // Shin and foot move along with the knee.
  add(upper, limb([[.085, .605, -.06], [.108, .612, .13], [.125, .597, .32 + reach]].map(p => mirrored(s, p)), t => lerp(thigh, shin * 1.12, t) * bulk), thighMaterial);
  add(lower, limb([[.125, .595, .322], [.128, lerp(.595, ankle, .45), .352], [.125, ankle, .345]].map(p => mirrored(s, p)), t => lerp(shin * 1.12, shin * .74, t) * (1 + .12 * bell(t, .35, .2)) * bulk), shinMaterial);
  return { upper, lower };
}

/** Flat outline of a sole, extruded to the given height. */
function sole(length, width, height) {
  const shape = new T.Shape();
  shape.moveTo(-width * .36, -length * .42);
  shape.bezierCurveTo(-width * .4, -length * .56, width * .4, -length * .56, width * .36, -length * .42);
  shape.bezierCurveTo(width * .34, -length * .1, width * .52, length * .1, width * .5, length * .28);
  shape.bezierCurveTo(width * .46, length * .56, -width * .46, length * .56, -width * .5, length * .28);
  shape.bezierCurveTo(-width * .52, length * .1, -width * .34, -length * .1, -width * .36, -length * .42);
  const geometry = new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 12 });
  return geometry.rotateX(Math.PI / 2);
}

function slipper(parts, s, ankle, { skin, base, strap }) {
  const x = s * .128;
  const ground = ankle - .062;
  ball(parts, skin, [x, ground + .036, .4], [.04, .03, .088]);
  ball(parts, skin, [x, ankle - .008, .352], [.037, .042, .042]);
  for (let i = 0; i < 5; i++) ball(parts, skin, [x + s * (-.026 + i * .0135), ground + .021, .478 - i * i * .0022], .0135 - i * .0011);
  add(parts, sole(.23, .1, .02), base, [x, ground + .012, .4]);
  add(parts, surface(20, 8, (u, v, out) => {
    const a = (u - .5) * Math.PI * 1.06;
    out.set(x + Math.sin(a) * .049, ground + Math.cos(a) * .058 + .012, .4 + v * .062 + Math.cos(a) * .006);
  }), strap);
}

function sneaker(parts, s, ankle, { base, upper, trim }) {
  const x = s * .127;
  const ground = ankle - .07;
  add(parts, sole(.245, .108, .034), base, [x, ground + .03, .4]);
  ball(parts, upper, [x, ground + .055, .435], [.049, .037, .082]);
  add(parts, limb([[x, ground + .05, .345], [x, ankle + .022, .348]], taper(.05, .047)), upper);
  ball(parts, trim, [x, ground + .042, .487], [.041, .023, .036]);
  for (let i = 0; i < 3; i++) add(parts, limb([[x - .024, ground + .082 - i * .004, .385 + i * .022], [x, ground + .094 - i * .005, .39 + i * .022], [x + .024, ground + .082 - i * .004, .385 + i * .022]], () => .0045, { segments: 8, sides: 6 }), base);
}

/* ---------- 川伯 ---------- */

function buildUncle({ holder, bones }, accent) {
  const skin = paint('#d99a6c', .62);
  const white = paint('#f4f1e8', .9);
  const hair = paint('#eceded', .85);
  const gold = goldPaint();
  const shorts = paint(accent, .8);
  const shape = headShape({ width: .188, height: .196, cheek: .15, jaw: .06 });
  const head = bones.Head.userData.parts;
  const torso = bones.Spine.userData.parts;

  buildHead(head, shape, skin, c => {
    blush(c, '#e8694a88', -.115, -.058, .045);
    blush(c, '#e8694a88', .115, -.058, .045);
    for (const s of [-1, 1]) {
      // 笑到瞇成一線的眼睛、魚尾紋和法令紋
      stroke(c, '#33211a', .0085, [s * .044, -.012, s * .072, .022, s * .103, -.012]);
      stroke(c, '#a9643f', .0032, [s * .124, -.002, s * .135, .004, s * .144, .012]);
      stroke(c, '#a9643f', .0032, [s * .125, -.012, s * .137, -.013, s * .147, -.01]);
      stroke(c, '#a9643f', .0036, [s * .048, -.058, s * .078, -.072, s * .076, -.1]);
    }
    for (const y of [.098, .118]) stroke(c, '#b5714a', .0034, [-.055, y, 0, y + .009, .055, y]);
    c.fillStyle = '#7b2d22';
    c.beginPath();
    c.moveTo(-.034, -.094);
    c.quadraticCurveTo(0, -.1, .034, -.094);
    c.quadraticCurveTo(0, -.142, -.034, -.094);
    c.fill();
  });
  // 地中海：只有兩側和後腦有白髮
  add(head, shell(shape, {
    from: a => lerp(1.62, 1.02, smooth(a, 1.72, 2.3)),
    to: a => lerp(1.62, 2.15, smooth(a, 1.72, 2.2)),
    thickness: .085, rim: .7,
  }), hair);
  for (const [x, bend] of [[-.03, -.02], [0, .012], [.032, .03]]) {
    add(head, limb([[x, shape.centre.y + .193, -.06], [x + bend, shape.centre.y + .222, -.05], [x + bend * 2.4, shape.centre.y + .222, -.025]], taper(.0035, .0015), { segments: 10, sides: 6 }), hair);
  }
  for (const s of [-1, 1]) {
    // 白眉、八字鬍、金框老花眼鏡
    add(head, limb([[.036, .046], [.07, .062], [.108, .04]].map(([x, y]) => shape.front(s * x, y, .004)), t => .0105 * Math.sin(Math.PI * (.2 + t * .7)), { flat: .7 }), hair);
    add(head, limb([[.002, -.071], [.032, -.074], [.066, -.096]].map(([x, y]) => shape.front(s * x, y, .008)), t => .0165 * Math.sin(Math.PI * (.32 + t * .64)), { flat: .75 }), hair);
    const lens = shape.front(s * .074, -.004, .017);
    add(head, new T.TorusGeometry(.045, .0042, 10, 40), gold, lens, [0, s * .2, 0]);
    add(head, limb([[s * .118, lens[1] + .008, lens[2] - .008], [s * .185, lens[1] + .01, lens[2] - .08], [s * .204, lens[1] + .004, -.06]], () => .0034, { sides: 8 }), gold);
  }
  add(head, limb([[-.03, shape.centre.y + .002, shape.front(0, 0)[2] + .018], [0, shape.centre.y + .01, shape.front(0, 0)[2] + .023], [.03, shape.centre.y + .002, shape.front(0, 0)[2] + .018]], () => .0036, { sides: 8 }), gold);

  // 吊嘎：直接畫在身體上，領口與袖口露出皮膚
  const belly = y => .062 * bell(y, .69, .1);
  const profile = [[.52, .02], [.535, .13], [.6, .183], [.7, .186], [.8, .178], [.88, .165], [.93, .118], [.96, .07], [.985, .05]];
  add(torso, bodyOf(profile, .8, belly), paint('#ffffff', .85, {
    map: canvasTexture(1024, 512, (c, w, h) => {
      c.fillStyle = '#d99a6c';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f4f1e8';
      const strap = (centre, width) => {
        c.beginPath();
        c.moveTo(centre - width, h);
        c.lineTo(centre - width, h * .42);
        c.quadraticCurveTo(centre - 92, h * .36, centre - 92, h * .06);
        c.lineTo(centre - 48, h * .06);
        c.quadraticCurveTo(centre - 46, h * .32, centre, h * .33);
        c.quadraticCurveTo(centre + 46, h * .32, centre + 48, h * .06);
        c.lineTo(centre + 92, h * .06);
        c.quadraticCurveTo(centre + 92, h * .36, centre + width, h * .42);
        c.lineTo(centre + width, h);
        c.fill();
      };
      strap(w / 2, 258);
      strap(0, 258);
      strap(w, 258);
      c.fillStyle = '#00000012';
      for (let x = 0; x < w; x += 14) c.fillRect(x, h * .4, 4, h);
      c.strokeStyle = '#8d7a6a';
      c.globalAlpha = .35;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(w / 2 - 60, h * .8);
      c.quadraticCurveTo(w / 2, h * .85, w / 2 + 60, h * .8);
      c.stroke();
    }),
  }));
  // 掛在脖子上的藍條毛巾
  const towel = paint('#ffffff', .95, {
    side: T.DoubleSide,
    map: canvasTexture(64, 512, (c, w, h) => {
      c.fillStyle = '#fbfaf4';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#2f73c4';
      for (const y of [34, 58, 446, 470]) c.fillRect(0, y, w, 12);
    }),
  });
  const drape = new T.CatmullRomCurve3([[.1, .775, .098], [.108, .87, .082], [.112, .955, .0], [.07, .985, -.12], [0, .99, -.145], [-.07, .985, -.12], [-.112, .955, .0], [-.108, .87, .082], [-.1, .775, .098]].map(vec));
  add(torso, limb(drape.getPoints(24).map(p => p.toArray()), () => .034, { segments: 60, flat: .42 }), towel);

  for (const s of [-1, 1]) {
    buildArm(bones, s, { skin, sleeve: skin, sleeveEnd: .2, bulk: .98 });
    const { upper, lower } = buildLeg(bones, s, { ankle: .222, thigh: .07, shin: .047, thighMaterial: skin, shinMaterial: skin });
    add(upper, limb([[s * .085, .607, -.075], [s * .108, .612, .1], [s * .118, .606, .225]], taper(.09, .082)), shorts);
    add(upper, limb([[s * .172, .628, -.04], [s * .191, .628, .1], [s * .194, .616, .222]], () => .0065, { sides: 8 }), white);
    slipper(lower, s, .222, { skin, base: white, strap: paint('#2566b5', .5, { side: T.DoubleSide }) });
  }
  ball(bones.Hips.userData.parts, shorts, [0, .6, -.08], [.178, .075, .148]);
  return { holder };
}

/* ---------- 8+9 男 ---------- */

function buildMan({ holder, bones }, accent) {
  const skin = paint('#e3aa7f', .62);
  const black = paint('#1c1c22', .8);
  const hair = paint('#15120f', .6);
  const gold = goldPaint();
  const red = paint(accent, .7);
  const seam = paint('#3a3a44', .8);
  const white = paint('#f6f3ea', .7);
  const shape = headShape({ width: .178, height: .202, cheek: .05, jaw: .1 });
  const head = bones.Head.userData.parts;
  const torso = bones.Spine.userData.parts;

  buildHead(head, shape, skin, c => {
    blush(c, '#e0714f55', -.112, -.058, .04);
    blush(c, '#e0714f55', .112, -.058, .04);
    for (const s of [-1, 1]) {
      eye(c, s, { w: .032, h: .027, lid: .32, tilt: .12 });
      // 濃眉，左邊眉尾有一道缺口
      stroke(c, '#1a1310', .0145, [s * .04, .034, s * .07, .054, s * .112, .044]);
    }
    c.strokeStyle = '#e3aa7f';
    c.lineWidth = .0065;
    c.beginPath();
    c.moveTo(.09, .064);
    c.lineTo(.098, .03);
    c.stroke();
    // 歪嘴笑
    stroke(c, '#7a3527', .0068, [-.034, -.099, .012, -.116, .046, -.086]);
    stroke(c, '#7a3527', .005, [.043, -.08, .05, -.086, .052, -.093]);
    stroke(c, '#c47f5c', .0045, [-.014, -.126, 0, -.13, .014, -.126]);
  });
  // 兩側推高的短髮，帽子底下露出瀏海
  add(head, shell(shape, { to: a => lerp(1.2, 1.9, smooth(a, .85, 1.75)), thickness: .018, rim: .9 }), hair);
  for (const [x, tip] of [[-.085, -.105], [-.05, -.066], [-.016, -.028], [.02, .012], [.055, .05]]) {
    add(head, limb([shape.front(x * .9, .125, .012), shape.front(x, .1, .016), shape.front(tip, .07, .007)], t => .0215 * (1 - t * .85), { flat: .55 }), hair);
  }
  // 反戴的黑帽：帽簷朝後，後方繡著「甩」
  add(head, shell(shape, { to: a => lerp(1.0, 1.34, smooth(a, .3, 2.4)), thickness: .085, rim: .985, puff: 1.03 }), black);
  const bandAt = a => lerp(1.0, 1.34, smooth(a, .3, 2.4)) - .035;
  const capRim = Array.from({ length: 41 }, (_, i) => {
    const azimuth = (i / 40) * Math.PI * 2;
    return shape.polar(bandAt(azimuth > Math.PI ? Math.PI * 2 - azimuth : azimuth), azimuth, 1.1, new T.Vector3()).toArray();
  });
  add(head, limb(capRim, () => .0085, { segments: 90, sides: 8 }), black);
  for (let i = 0; i < 6; i++) {
    const azimuth = (i / 6) * Math.PI * 2 + Math.PI / 6;
    add(head, limb([.12, .4, .7, .95].map(theta => shape.polar(theta, azimuth, 1.113, new T.Vector3()).toArray()), () => .0026, { sides: 6 }), seam);
  }
  ball(head, black, [0, shape.centre.y + .226, shape.centre.z], [.013, .007, .013]);
  // 反戴時露在額頭前的半圓開口和調節帶
  add(head, surface(28, 10, (u, v, out) => {
    const x = (u - .5) * 2;
    shape.polar(lerp(.955 - .36 * Math.sqrt(Math.max(0, 1 - x * x)), .955, v), x * .52, 1.119, out);
  }), hair);
  add(head, limb(Array.from({ length: 21 }, (_, i) => {
    const x = (i / 20 - .5) * 2;
    return shape.polar(.955 - .36 * Math.sqrt(Math.max(0, 1 - x * x)), x * .52, 1.118, new T.Vector3()).toArray();
  }), () => .0055, { segments: 50, sides: 8 }), red);
  add(head, limb(Array.from({ length: 13 }, (_, i) => shape.polar(.945, (i / 12 - .5) * 1.1, 1.122, new T.Vector3()).toArray()), () => .0105, { segments: 40, flat: .5 }), red);
  add(head, surface(32, 10, (u, v, out) => {
    const spread = (u - .5) * 2;
    const azimuth = Math.PI + spread * 1.12;
    shape.polar(bandAt(Math.abs(Math.PI - Math.abs(spread * 1.12))) + .02, azimuth, 1.1, out);
    const reach = v * .115 * Math.sqrt(Math.max(0, 1 - spread ** 2 * .96));
    out.x += Math.sin(azimuth) * reach * .55;
    out.z -= reach;
    out.y -= reach * .22 + spread ** 2 * .012 * v;
  }), paint(accent, .7, { side: T.DoubleSide }));
  const badge = paint('#ffffff', .6, {
    transparent: true,
    map: canvasTexture(256, 256, c => {
      c.font = '900 190px "Noto Sans TC", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffd04a';
      c.fillText('甩', 128, 136);
    }),
  });
  add(head, surface(12, 12, (u, v, out) => shape.polar(.58 + v * .56, Math.PI + (u - .5) * .74, 1.13, out)), badge);
  ball(head, gold, [.21, shape.centre.y - .058, -.044], .0085);

  // 黑底金雲紋上衣
  const cloud = (c, x, y, r) => {
    c.beginPath();
    c.arc(x, y, r, Math.PI, 0);
    c.arc(x + r * .45, y, r * .55, 0, Math.PI);
    c.stroke();
    c.beginPath();
    c.arc(x - r * 1.5, y, r * .6, Math.PI, 0);
    c.stroke();
  };
  const chest = [[.52, .02], [.535, .13], [.6, .165], [.7, .158], [.8, .17], [.88, .17], [.93, .122], [.965, .076], [.985, .066]];
  add(torso, bodyOf(chest, .76), paint('#ffffff', .8, {
    map: canvasTexture(1024, 512, (c, w, h) => {
      c.fillStyle = '#1c1c22';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#e9b53d';
      c.lineWidth = 8;
      for (let i = 0; i < 8; i++) cloud(c, 80 + i * 128, 398 + (i % 2) * 34, 34);
      c.fillStyle = `#${new T.Color(accent).getHexString()}`;
      c.fillRect(0, h * .91, w, h);
      c.fillStyle = '#e9b53d';
      c.fillRect(0, h * .895, w, 8);
      c.fillRect(0, h * .035, w, 9);
      c.font = '900 118px "Noto Sans TC", sans-serif';
      c.textAlign = 'center';
      c.fillStyle = '#ffd04a';
      c.save();
      c.fillText('椅', 0, h * .56);
      c.fillText('椅', w, h * .56);
      c.restore();
    }),
  }));
  // 粗金鍊
  const chestRadius = y => {
    const i = Math.max(1, chest.findIndex(([at]) => at >= y));
    const [[y0, r0], [y1, r1]] = [chest[i - 1], chest[i]];
    return lerp(r0, r1, (y - y0) / (y1 - y0));
  };
  const chain = Array.from({ length: 33 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    const y = .945 - .085 * Math.max(0, Math.cos(a)) ** 1.6;
    const radius = chestRadius(y) + .007;
    return [Math.sin(a) * radius, y, -.075 + Math.cos(a) * radius * .78];
  });
  add(torso, limb(chain, () => .0095, { segments: 72, sides: 10 }), gold);
  add(torso, new T.CylinderGeometry(.03, .03, .012, 28), gold, [0, .842, .078], [Math.PI / 2 - .12, 0, 0]);
  add(torso, new T.CylinderGeometry(.021, .021, .014, 28), red, [0, .842, .079], [Math.PI / 2 - .12, 0, 0]);

  const tattoo = paint('#ffffff', .62, {
    map: canvasTexture(512, 512, (c, w, h) => {
      c.fillStyle = '#e3aa7f';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#2c4a52';
      c.lineCap = 'round';
      c.lineWidth = 15;
      for (let row = 0; row < 5; row++) {
        for (let i = 0; i < 4; i++) {
          const x = i * 128 + (row % 2) * 64 + 40;
          const y = 90 + row * 74;
          c.beginPath();
          for (let a = 0; a < 9; a += .3) c.lineTo(x + Math.cos(a) * a * 3.8, y + Math.sin(a) * a * 3.8);
          c.stroke();
        }
      }
      c.fillStyle = '#2c4a52';
      c.fillRect(0, 440, w, 12);
    }),
  });
  for (const s of [-1, 1]) {
    buildArm(bones, s, { skin, sleeve: red, sleeveEnd: .4, forearm: tattoo, cuff: gold, bulk: 1.04 });
    const { upper, lower } = buildLeg(bones, s, { ankle: .125, thigh: .082, shin: .06, reach: .13, thighMaterial: black, shinMaterial: black });
    // 運動褲側邊白條
    for (const lift of [0, .02]) {
      add(upper, limb([[.165, .612 + lift, -.04], [.181, .612 + lift, .13], [.1885, .598 + lift, .43]].map(p => mirrored(s, p)), () => .0058, { sides: 8 }), white);
      add(lower, limb([[.1895, .57, .312 + lift], [.1905, .38, .345 + lift], [.171, .16, .335 + lift]].map(p => mirrored(s, p)), () => .0055, { sides: 8 }), white);
    }
    slipper(lower, s, .11, { skin, base: black, strap: paint(accent, .5, { side: T.DoubleSide }) });
  }
  ball(bones.Hips.userData.parts, black, [0, .6, -.08], [.165, .075, .135]);
  return { holder };
}

/* ---------- 8+9 妹 ---------- */

function buildWoman({ holder, bones }, accent) {
  const skin = paint('#f3c4a3', .6);
  const hair = paint('#4b2c25', .48);
  const pink = paint(accent, .65);
  const cream = paint('#fff7f1', .75);
  const black = paint('#26222b', .75);
  const roseGold = paint('#f2b3a2', .22, { metalness: .8, emissive: '#6e3a32', emissiveIntensity: .25 });
  const shape = headShape({ width: .182, height: .19, cheek: .13, jaw: -.1 });
  const head = bones.Head.userData.parts;
  const torso = bones.Spine.userData.parts;

  buildHead(head, shape, skin, c => {
    blush(c, '#ff6f7faa', -.112, -.056, .044);
    blush(c, '#ff6f7faa', .112, -.056, .044);
    for (const s of [-1, 1]) {
      c.save();
      eye(c, s, { w: .035, h: .036, lid: .06, tilt: .09, x: .075, iris: '#4a2616' });
      c.restore();
      // 上揚眼線與睫毛
      stroke(c, '#1d1210', .007, [s * .1, .008, s * .112, .012, s * .121, .021]);
      stroke(c, '#1d1210', .0042, [s * .104, .018, s * .11, .023, s * .113, .031]);
      stroke(c, '#5a352b', .0078, [s * .045, .05, s * .075, .065, s * .108, .053]);
      stroke(c, '#c98468', .0028, [s * .05, .036, s * .075, .047, s * .101, .03]);
    }
    // 微笑與唇彩
    c.fillStyle = '#d8405f';
    c.beginPath();
    c.moveTo(-.027, -.09);
    c.quadraticCurveTo(-.012, -.084, 0, -.09);
    c.quadraticCurveTo(.012, -.084, .027, -.09);
    c.quadraticCurveTo(0, -.123, -.027, -.09);
    c.fill();
    stroke(c, '#94263f', .0036, [-.031, -.087, 0, -.106, .031, -.087]);
    oval(c, '#ffffff99', .006, -.106, .006, .0022);
  }, .68);
  // 頭髮主體、瀏海、鬢髮
  add(head, shell(shape, { to: a => lerp(.98, 2.12, smooth(a, .8, 1.9)), thickness: .075, rim: .8 }), hair);
  for (const [x, tip, low] of [[-.13, -.142, .022], [-.098, -.106, .034], [-.063, -.07, .044], [-.026, -.03, .05], [.012, .012, .05], [.05, .053, .045], [.087, .094, .036], [.122, .136, .022]]) {
    add(head, limb([shape.front(x * .5, .155, .012), shape.front(x * .86, .115, .022), shape.front(tip, low, .009)], t => .0285 * (1.02 - t * .72), { flat: .5 }), hair);
  }
  for (const s of [-1, 1]) {
    add(head, limb([[s * .14, 1.265, .06], [s * .186, 1.18, .055], [s * .186, 1.08, .058], [s * .16, 1.0, .078]], t => .03 * Math.sin(Math.PI * (.3 + t * .67)), { flat: .55 }), hair);
  }
  // 雙馬尾：髮尾漸層成粉紅，獨立一組才能隨甩尾擺動
  const hairTails = [];
  const tailHair = paint('#ffffff', .48, { vertexColors: true });
  const dark = new T.Color('#4b2c25');
  const tint = new T.Color(accent);
  for (const s of [-1, 1]) {
    const tail = new T.Group();
    const root = new T.Vector3(s * .152, 1.292, -.085);
    tail.position.copy(root).sub(vec(joints.Head));
    const strands = [
      [[0, 0, 0], [s * .085, .035, -.02], [s * .142, -.09, -.03], [s * .128, -.26, -.03], [s * .17, -.4, .01]],
      [[0, 0, 0], [s * .06, .02, -.055], [s * .1, -.1, -.075], [s * .085, -.25, -.075], [s * .11, -.36, -.05]],
    ];
    strands.forEach((points, i) => {
      const geometry = limb(points, t => (i ? .045 : .056) * Math.max(.06, Math.sin(Math.PI * (.2 + t * .79)) ** .8), { segments: 36 });
      const { position } = geometry.attributes;
      const colors = new Float32Array(position.count * 3);
      const mixed = new T.Color();
      for (let k = 0; k < position.count; k++) mixed.copy(dark).lerp(tint, smooth(-position.getY(k), .16, .36)).toArray(colors, k * 3);
      geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
      add(tail, geometry, tailHair);
    });
    add(tail, new T.TorusGeometry(.027, .012, 10, 24), pink, [s * .014, .006, -.006], [0, Math.PI / 2, 0]);
    for (const up of [-1, 1]) ball(tail, pink, [s * .02, up * .036 + .008, .022], [.016, .038, .025], [up * -.35, 0, 0]);
    ball(tail, pink, [s * .024, .008, .03], .0125);
    bake(tail);
    bones.Head.add(tail);
    hairTails.push(tail);
    add(head, new T.TorusGeometry(.026, .0036, 8, 32), roseGold, [s * .214, shape.centre.y - .088, -.045], [0, Math.PI / 2 - .3, 0]);
  }
  // 小皇冠
  add(head, new T.TorusGeometry(.066, .0058, 10, 48), roseGold, [0, shape.centre.y + .194, -.01], [Math.PI / 2 + .12, 0, 0]);
  for (let i = -2; i <= 2; i++) {
    const a = i * .46;
    const height = .058 - Math.abs(i) * .011;
    const at = [Math.sin(a) * .066, shape.centre.y + .186 + height / 2, -.01 + Math.cos(a) * .066];
    add(head, new T.ConeGeometry(.0145, height, 12), roseGold, at);
    ball(head, i ? roseGold : pink, [at[0], at[1] + height / 2, at[2]], i ? .0062 : .0098);
  }

  // 白 T 愛心與粉紅短外套
  add(torso, bodyOf([[.52, .02], [.535, .11], [.6, .142], [.68, .122], [.76, .128], [.85, .146], [.905, .118], [.95, .068], [.985, .052]], .8), paint('#ffffff', .8, {
    map: canvasTexture(1024, 512, (c, w, h) => {
      c.fillStyle = '#fff7f1';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f3c4a3';
      c.fillRect(0, 0, w, h * .13);
      const tone = `#${new T.Color(accent).getHexString()}`;
      c.fillStyle = tone;
      const x = w / 2;
      const y = h * .36;
      c.beginPath();
      c.moveTo(x, y + 62);
      c.bezierCurveTo(x - 100, y - 4, x - 48, y - 72, x, y - 22);
      c.bezierCurveTo(x + 48, y - 72, x + 100, y - 4, x, y + 62);
      c.fill();
    }),
  }));
  add(torso, surface(48, 24, (u, v, out) => {
    // Open jacket: wraps the back and sides, leaving the front of the shirt visible.
    const a = Math.PI + (u - .5) * (4.9 + .25 * v);
    const width = lerp(.115, .166, smooth(v, 0, .32)) - .012 * smooth(v, .75, 1);
    out.set(Math.sin(a) * width, lerp(.935, .69, v), -.075 + Math.cos(a) * width * .86);
  }), paint(accent, .65, { side: T.DoubleSide }));
  const hem = Array.from({ length: 21 }, (_, i) => {
    const a = Math.PI + (i / 20 - .5) * 5.15;
    return [Math.sin(a) * .156, .688, -.075 + Math.cos(a) * .135];
  });
  add(torso, limb(hem, () => .0145, { segments: 60, sides: 12 }), cream);
  const collar = Array.from({ length: 21 }, (_, i) => {
    const a = Math.PI + (i / 20 - .5) * 4.5;
    return [Math.sin(a) * .098, .938 + Math.cos(a) * -.012, -.07 + Math.cos(a) * .088];
  });
  add(torso, limb(collar, () => .0195, { segments: 60, sides: 12 }), cream);

  // 黑色百褶裙，跟著骨盆，蓋住大腿根部
  add(bones.Hips.userData.parts, closeSeam(surface(96, 8, (u, v, out) => {
    const a = u * Math.PI * 2;
    const pleat = 1 + Math.sin(a * 24) * .022 * v;
    const front = Math.max(0, Math.cos(a));
    out.set(Math.sin(a) * lerp(.122, .222, v) * pleat, lerp(.7, .585, v ** 1.5) + front * v * .062, -.07 + Math.cos(a) * lerp(.1, .15, v) * pleat + front * v * .125);
  }), 96), paint('#26222b', .75, { side: T.DoubleSide }));
  add(bones.Hips.userData.parts, new T.TorusGeometry(.121, .009, 10, 48), pink, [0, .698, -.072], [Math.PI / 2, 0, 0], [1, .82, 1]);
  ball(bones.Hips.userData.parts, black, [0, .6, -.08], [.15, .068, .125]);

  for (const s of [-1, 1]) {
    buildArm(bones, s, { skin, sleeve: pink, sleeveEnd: .88, cuff: cream, bulk: .88 });
    const { lower } = buildLeg(bones, s, { ankle: .13, thigh: .072, shin: .05, thighMaterial: skin, shinMaterial: skin });
    // 白長襪與粉紅條紋
    add(lower, limb([[s * .128, .39, .349], [s * .127, .25, .353], [s * .125, .13, .345]], t => lerp(.0535, .041, t)), cream);
    for (const y of [.372, .346]) add(lower, new T.TorusGeometry(.0535, .0055, 8, 36), pink, [s * .128, y, .35], [Math.PI / 2, 0, 0]);
    sneaker(lower, s, .115, { base: cream, upper: pink, trim: cream });
  }
  return { holder, hairTails };
}

/* ---------- Public ---------- */

const builders = {
  'chuan-uncle': { build: buildUncle, lean: .1 },
  '89-man': { build: buildMan, lean: -.05 },
  '89-woman': { build: buildWoman, lean: .02 },
};

/** Build a driver. Returns the bones main.js animates, plus their resting rotation. */
export function buildRider(id, accent, density = 1) {
  detail = density;
  const { build, lean } = builders[id];
  const rig = makeSkeleton();
  const { hairTails } = build(rig, accent);
  for (const bone of Object.values(rig.bones)) bake(bone.userData.parts);
  rig.bones.Spine.rotation.x = lean;
  const base = {};
  for (const [name, bone] of Object.entries(rig.bones)) base[name] = bone.quaternion.clone();
  return { holder: rig.holder, bones: rig.bones, base, hairTails };
}
