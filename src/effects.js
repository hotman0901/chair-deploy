// Race effects: tyre smoke, skid marks, drift sparks and boost flames.
// Everything is pooled, so a race never allocates; each pool is a single draw call.
import * as T from 'three';

const { lerp } = T.MathUtils;
const spread = amount => (Math.random() - .5) * 2 * amount;
const _color = new T.Color();
// Pure additive light washes out to white on a sunlit road. This keeps some of the fire's own
// colour by also darkening what is behind it; shaders output premultiplied colour.
const fireBlending = {
  blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
  blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
};

function smokeTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  // A cluster of soft lobes reads as a cloud; one radial gradient reads as a ball.
  const lobe = (x, y, r, alpha) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(.55, `rgba(255,255,255,${alpha * .5})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
  };
  lobe(64, 64, 46, .55);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const far = 14 + (i % 3) * 7;
    lobe(64 + Math.cos(a) * far, 64 + Math.sin(a) * far, 20 + (i % 4) * 3, .42);
  }
  return new T.CanvasTexture(canvas);
}

const spriteVertex = `
  attribute vec4 aColor;
  attribute float aSize;
  attribute float aSpin;
  uniform float uHeight;
  varying vec4 vColor;
  varying vec2 vTurn;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.);
    float away = -view.z;
    vColor = aColor;
    // Puffs that drift past the camera fade out instead of covering the road.
    vColor.a *= smoothstep(2.5, 6.5, away);
    vTurn = vec2(cos(aSpin), sin(aSpin));
    gl_Position = projectionMatrix * view;
    gl_PointSize = aSize * projectionMatrix[1][1] * uHeight * .5 / max(away, .1);
  }
`;
const smokeFragment = `
  uniform sampler2D uMap;
  uniform vec3 uLight;
  varying vec4 vColor;
  varying vec2 vTurn;
  void main() {
    vec2 p = gl_PointCoord - .5;
    float a = texture2D(uMap, vec2(p.x * vTurn.x - p.y * vTurn.y, p.x * vTurn.y + p.y * vTurn.x) + .5).a * vColor.a;
    if (a < .004) discard;
    float lit = mix(1.06, .74, gl_PointCoord.y);
    gl_FragColor = vec4(vColor.rgb * lit * uLight, a);
    #include <colorspace_fragment>
  }
`;
const glowFragment = `
  varying vec4 vColor;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    float a = pow(max(0., 1. - d), 1.7) * vColor.a;
    if (a < .004) discard;
    float core = smoothstep(.55, 0., d);
    gl_FragColor = vec4(mix(vColor.rgb, vec3(1., .93, .7), core * .4), a);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= a;
    gl_FragColor.a *= .7;
  }
`;

/** Pool of camera-facing sprites. */
class Sprites {
  constructor(scene, capacity, { fragmentShader, blending = {}, uniforms = {}, order }) {
    this.items = Array.from({ length: capacity }, () => ({
      life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, from: 1, to: 1, alpha: 1, drag: 0, gravity: 0, spin: 0, turn: 0,
      color: new T.Color(), end: new T.Color(),
    }));
    this.next = 0;
    this.alive = 0;
    const geometry = new T.BufferGeometry();
    const attribute = (name, size) => {
      const a = new T.BufferAttribute(new Float32Array(capacity * size), size).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.position = attribute('position', 3);
    this.color = attribute('aColor', 4);
    this.size = attribute('aSize', 1);
    this.spin = attribute('aSpin', 1);
    this.material = new T.ShaderMaterial({
      vertexShader: spriteVertex, fragmentShader, ...blending,
      uniforms: { uHeight: { value: 720 }, ...uniforms },
      transparent: true, depthWrite: false,
    });
    this.points = new T.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = order;
    const buffer = new T.Vector2();
    this.points.onBeforeRender = renderer => { this.material.uniforms.uHeight.value = renderer.getDrawingBufferSize(buffer).y; };
    scene.add(this.points);
  }

  emit(settings, color, end = color) {
    const p = this.items[this.next++ % this.items.length];
    p.drag = p.gravity = p.turn = 0;
    p.alpha = 1;
    Object.assign(p, settings);
    p.max = p.life;
    p.spin = Math.random() * Math.PI * 2;
    p.color.set(color);
    p.end.set(end);
  }

  update(dt) {
    let n = 0;
    for (const p of this.items) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      const keep = Math.exp(-dt * p.drag);
      p.vx *= keep;
      p.vz *= keep;
      p.vy = p.vy * keep - p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.gravity > 0 && p.y < .04) { p.y = .04; p.vy *= -.35; }
      p.spin += p.turn * dt;
      const t = 1 - p.life / p.max;
      _color.copy(p.color).lerp(p.end, t);
      this.position.setXYZ(n, p.x, p.y, p.z);
      this.color.setXYZW(n, _color.r, _color.g, _color.b, p.alpha * Math.min(1, t * 9) * (1 - t) ** 1.25);
      this.size.setX(n, lerp(p.from, p.to, 1 - (1 - t) ** 2));
      this.spin.setX(n, p.spin);
      n++;
    }
    this.alive = n;
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0;
    if (n) for (const a of [this.position, this.color, this.size, this.spin]) a.needsUpdate = true;
  }

  clear() {
    for (const p of this.items) p.life = 0;
    this.update(0);
  }
}

/** Continuous rubber marks: every quad joins on to the previous one. */
class SkidMarks {
  constructor(scene, capacity = 900) {
    this.capacity = capacity;
    const geometry = new T.BufferGeometry();
    this.position = new T.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(T.DynamicDrawUsage);
    this.color = new T.BufferAttribute(new Float32Array(capacity * 16), 4).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('color', this.color);
    geometry.setIndex(Array.from({ length: capacity }, (_, i) => [0, 2, 1, 1, 2, 3].map(k => i * 4 + k)).flat());
    this.mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.clear();
  }

  clear() {
    this.next = 0;
    this.last = [null, null];
    this.color.array.fill(0);
    this.position.array.fill(0);
    this.color.needsUpdate = this.position.needsUpdate = true;
  }

  lift() { this.last[0] = this.last[1] = null; }

  draw(track, x, z, alpha) {
    const last = this.last[track];
    if (!last) { this.last[track] = { x, z, ax: 0, az: 0, alpha: 0 }; return; }
    const dx = x - last.x;
    const dz = z - last.z;
    const length = Math.hypot(dx, dz);
    if (length < .16) return;
    if (length > 4) { this.last[track] = null; return; }
    const ax = (-dz / length) * .045;
    const az = (dx / length) * .045;
    if (!last.ax && !last.az) { last.ax = ax; last.az = az; }
    const at = (this.next++ % this.capacity) * 4;
    const corner = (k, px, pz, a) => {
      this.position.setXYZ(at + k, px, .03, pz);
      this.color.setXYZW(at + k, .012, .012, .012, a);
    };
    corner(0, last.x - last.ax, last.z - last.az, last.alpha);
    corner(1, last.x + last.ax, last.z + last.az, last.alpha);
    corner(2, x - ax, z - az, alpha);
    corner(3, x + ax, z + az, alpha);
    this.position.needsUpdate = this.color.needsUpdate = true;
    Object.assign(last, { x, z, ax, az, alpha });
  }
}

const flameVertex = `
  uniform float uTime;
  uniform float uPower;
  varying vec2 vUv;
  varying float vRim;
  void main() {
    vUv = uv;
    vec3 p = position;
    float t = uv.y; // 0 at the nozzle, 1 at the tip
    float flicker = sin(uTime * 47. + t * 9.) * .5 + sin(uTime * 31. + t * 17.) * .5;
    p.xy *= 1. + flicker * .16 * t;
    p.z *= uPower * (1. + .1 * sin(uTime * 39.));
    p.x += sin(uTime * 23. + t * 6.) * .05 * t * t;
    p.y += t * t * .16;
    vec4 view = modelViewMatrix * vec4(p, 1.);
    vRim = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
    gl_Position = projectionMatrix * view;
  }
`;
const flameFragment = `
  uniform float uTime;
  uniform float uPower;
  uniform vec3 uInner;
  uniform vec3 uOuter;
  varying vec2 vUv;
  varying float vRim;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
  }
  void main() {
    float t = vUv.y;
    float around = abs(vUv.x - .5) * 2.; // Mirrored, so the noise has no seam.
    float n = noise(vec2(around * 5., t * 4. - uTime * 9.)) * .65 + noise(vec2(around * 11., t * 9. - uTime * 15.)) * .35;
    float body = smoothstep(t * 1.05 - .12, t * 1.05 + .22, n + (1. - t) * .55);
    float a = body * mix(.55, 1., vRim) * (1. - t * t) * min(1., uPower * 1.6);
    vec3 c = mix(uInner, uOuter, smoothstep(.05, .75, t + (1. - vRim) * .25));
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= a;
    gl_FragColor.a *= .8;
  }
`;

let flameGeometry = null;
function getFlameGeometry() {
  if (flameGeometry) return flameGeometry;
  const outline = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    return new T.Vector2(.03 + .19 * Math.sin(Math.PI * Math.min(1, .28 + t * .72)) ** .8, t * 2);
  });
  flameGeometry = new T.LatheGeometry(outline, 18).rotateX(-Math.PI / 2); // Points out of the back, along -z.
  return flameGeometry;
}

// Where flames leave each vehicle, in its own space: palanquin poles, wheelchair frame, salon chair.
const nozzles = {
  '89-man': { x: .43, y: .42, z: -1.16 },
  'chuan-uncle': { x: .24, y: .4, z: -.36 },
  '89-woman': { x: .24, y: .38, z: -.36 },
};
const palettes = {
  normal: { inner: '#ffd84a', outer: '#ff3a05', hot: '#ffa51f', cool: '#e01c00', ring: '#ff9a3c' },
  full: { inner: '#b8efff', outer: '#1f4dff', hot: '#4fb4ff', cool: '#4a18ff', ring: '#6fb4ff' },
};
const sparkColors = charge => charge >= 100 ? ['#d9b3ff', '#8a35ff'] : charge >= 45 ? ['#ffd27a', '#ff6a10'] : ['#bfe9ff', '#3d9bff'];

/** Flames and emission state that belong to one racer. */
class Rig {
  constructor(racer) {
    this.root = racer.root;
    this.power = 0;
    this.lit = false;
    this.x = null;
    this.z = null;
    this.vx = this.vz = 0;
    this.owed = {};
    this.uniforms = {
      uTime: { value: 0 }, uPower: { value: 0 },
      uInner: { value: new T.Color() }, uOuter: { value: new T.Color() },
    };
    const material = new T.ShaderMaterial({
      vertexShader: flameVertex, fragmentShader: flameFragment, uniforms: this.uniforms,
      transparent: true, depthWrite: false, side: T.DoubleSide, ...fireBlending,
    });
    this.jets = [-1, 1].map(side => {
      const jet = new T.Mesh(getFlameGeometry(), material);
      jet.userData.side = side;
      jet.rotation.y = side * -.16;
      jet.visible = false;
      jet.renderOrder = 4;
      this.root.add(jet);
      return jet;
    });
  }

  /** How many to emit this frame at a steady rate, whatever the frame rate. */
  count(kind, rate, dt) {
    const owed = (this.owed[kind] ?? Math.random()) + rate * dt;
    this.owed[kind] = owed % 1;
    return Math.min(20, Math.floor(owed));
  }
}

export class RaceEffects {
  constructor(scene, { density = 1 } = {}) {
    this.density = density;
    this.time = 0;
    this.smoke = new Sprites(scene, 420, {
      fragmentShader: smokeFragment, order: 3,
      uniforms: { uMap: { value: smokeTexture() }, uLight: { value: new T.Color(1, 1, 1) } },
    });
    this.glow = new Sprites(scene, 520, { fragmentShader: glowFragment, blending: fireBlending, order: 5 });
    this.skids = new SkidMarks(scene);
    this.rigs = new Map();
    this.ring = new T.Mesh(
      new T.RingGeometry(.72, 1, 48).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }),
    );
    this.ring.visible = false;
    this.ringLife = 0;
    scene.add(this.ring);
  }

  setNight(night) {
    if (night) this.smoke.material.uniforms.uLight.value.setRGB(.42, .5, .7);
    else this.smoke.material.uniforms.uLight.value.setRGB(1, 1, 1);
  }

  clear() {
    this.smoke.clear();
    this.glow.clear();
    this.skids.clear();
    this.ringLife = 0;
    this.ring.visible = false;
    for (const rig of this.rigs.values()) {
      rig.power = 0;
      rig.lit = false;
      rig.x = null;
      for (const jet of rig.jets) jet.visible = false;
    }
  }

  /** Shower of glowing bits for pickups and hits. */
  burst(pos, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 5;
      this.glow.emit({
        x: pos.x, y: pos.y + .5, z: pos.z, vx: Math.cos(a) * speed, vy: 2.5 + Math.random() * 4, vz: Math.sin(a) * speed,
        life: .35 + Math.random() * .35, from: .3, to: .08, drag: .8, gravity: 13,
      }, color);
    }
  }

  /**
   * racers: [{ racer, active, slip, braking, boosting, full, offroad, charge, drifting, main }]
   * Values describe this frame; velocity is measured from the movement of racer.root.
   */
  update(dt, racers) {
    dt = Math.min(dt, .15);
    this.time += dt;
    for (const state of racers) this.follow(state, dt);
    this.smoke.update(dt);
    this.glow.update(dt);
    if (this.ringLife > 0) {
      this.ringLife = Math.max(0, this.ringLife - dt);
      const t = 1 - this.ringLife / .38;
      this.ring.scale.setScalar(.5 + 1.5 * (1 - (1 - t) ** 2));
      this.ring.material.opacity = .28 * (1 - t);
      this.ring.visible = this.ringLife > 0;
    }
  }

  follow(state, dt) {
    const { racer } = state;
    if (!this.rigs.has(racer)) this.rigs.set(racer, new Rig(racer));
    const rig = this.rigs.get(racer);
    const { x, z } = racer.root.position;
    const yaw = racer.root.rotation.y;
    const jumped = rig.x === null || Math.hypot(x - rig.x, z - rig.z) > 4;
    const fromX = jumped ? x : rig.x;
    const fromZ = jumped ? z : rig.z;
    if (dt > 0) {
      rig.vx = jumped ? 0 : (x - fromX) / dt;
      rig.vz = jumped ? 0 : (z - fromZ) / dt;
    }
    rig.x = x;
    rig.z = z;
    const speed = Math.hypot(rig.vx, rig.vz);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // Local offset to world, somewhere along the path covered this frame, so trails stay unbroken.
    const place = (side, back) => {
      const k = Math.random();
      return { x: lerp(fromX, x, k) + cos * side - sin * back, z: lerp(fromZ, z, k) - sin * side - cos * back };
    };
    const density = this.density * (state.main ? 1 : .5);
    const active = state.active && !jumped;

    this.burn(rig, state, active, dt, place, density, speed);
    if (!active) { if (state.main) this.skids.lift(); return; }

    const slip = Math.abs(state.slip ?? 0);
    const sliding = slip > 1.4 && speed > 2;
    const braking = state.braking && speed > 2;
    if (sliding || braking) {
      const heat = Math.min(1, braking ? .45 + speed / 22 : slip / 7);
      const rate = (braking ? 46 : 18 + heat * 26) * density;
      for (const side of [-.31, .31]) {
        for (let i = rig.count(`smoke${side}`, rate, dt); i > 0; i--) {
          const at = place(side + spread(.05), .27 + spread(.08));
          const dirt = state.offroad;
          this.smoke.emit({
            ...at, y: .1, vx: rig.vx * .28 + cos * side * 2.2 + spread(.5), vy: .5 + Math.random() * .75, vz: rig.vz * .28 - sin * side * 2.2 + spread(.5),
            life: .65 + Math.random() * .55, from: .26, to: 1.25 + heat * .95, alpha: .4 + heat * .35, drag: 2.1, turn: spread(1.3),
          }, dirt ? '#b99a70' : '#f4f1ec', dirt ? '#9c8463' : '#c9c8c8');
        }
      }
    } else if (state.offroad && speed > 4) {
      for (let i = rig.count('dirt', 26 * density, dt); i > 0; i--) {
        this.smoke.emit({
          ...place(spread(.32), .3), y: .08, vx: rig.vx * .2 + spread(.7), vy: .5 + Math.random() * .7, vz: rig.vz * .2 + spread(.7),
          life: .6 + Math.random() * .4, from: .2, to: 1.2, alpha: .34, drag: 2, turn: spread(1),
        }, '#b99a70', '#9c8463');
      }
    }
    if (state.main) {
      if (sliding || braking) {
        const alpha = Math.min(.62, .22 + (braking ? speed * .03 : slip * .06));
        [-.31, .31].forEach((side, track) => this.skids.draw(track, x + cos * side - sin * .29, z - sin * side - cos * .29, alpha));
      } else this.skids.lift();
    }
    if (state.drifting && sliding) {
      const [hot, cool] = sparkColors(state.charge ?? 0);
      const rate = (26 + Math.min(100, state.charge ?? 0) * .4) * density;
      for (const side of [-.33, .33]) {
        for (let i = rig.count(`spark${side}`, rate, dt); i > 0; i--) {
          this.glow.emit({
            ...place(side, .32), y: .08, vx: rig.vx * .5 + cos * side * 5 + spread(1.5), vy: 1.4 + Math.random() * 2.6, vz: rig.vz * .5 - sin * side * 5 + spread(1.5),
            life: .28 + Math.random() * .3, from: .24, to: .07, alpha: 1, drag: .6, gravity: 11,
          }, hot, cool);
        }
      }
    }
  }

  burn(rig, state, active, dt, place, density, speed) {
    const boosting = active && Boolean(state.boosting);
    const palette = state.full ? palettes.full : palettes.normal;
    const nozzle = nozzles[state.racer.driver] ?? nozzles['chuan-uncle'];
    if (boosting && !rig.lit) {
      rig.uniforms.uInner.value.set(palette.inner);
      rig.uniforms.uOuter.value.set(palette.outer);
      if (state.main) {
        this.ringLife = .38;
        this.ring.position.set(rig.x, .06, rig.z);
        this.ring.material.color.set(palette.ring);
        for (let i = 0; i < 22 * density; i++) {
          this.glow.emit({
            ...place(spread(nozzle.x), -nozzle.z), y: nozzle.y, vx: rig.vx * .55 + spread(3.4), vy: .6 + Math.random() * 2.8, vz: rig.vz * .55 + spread(3.4),
            life: .25 + Math.random() * .3, from: .3, to: .05, drag: 2, gravity: 5,
          }, palette.hot, palette.cool);
        }
      }
    }
    rig.lit = boosting;
    // Ignites fast, dies down softly.
    rig.power += ((boosting ? 1 : 0) - rig.power) * (1 - Math.exp(-dt * (boosting ? 16 : 7)));
    if (!boosting && rig.power < .03) rig.power = 0;
    rig.uniforms.uPower.value = rig.power;
    rig.uniforms.uTime.value = this.time;
    for (const jet of rig.jets) {
      jet.visible = rig.power > 0;
      jet.position.set(jet.userData.side * nozzle.x, nozzle.y, nozzle.z);
    }
    if (!boosting) return;
    for (const side of [-nozzle.x, nozzle.x]) {
      for (let i = rig.count(`fire${side}`, 62 * density, dt); i > 0; i--) {
        this.glow.emit({
          ...place(side + spread(.03), -nozzle.z + .12), y: nozzle.y + spread(.03),
          vx: rig.vx * .66 + spread(.5), vy: .25 + Math.random() * .7, vz: rig.vz * .66 + spread(.5),
          life: .22 + Math.random() * .24, from: .62, to: .14, alpha: .75, drag: 1.2,
        }, palette.hot, palette.cool);
      }
      for (let i = rig.count(`ember${side}`, 9 * density, dt); i > 0; i--) {
        this.glow.emit({
          ...place(side, -nozzle.z + .2), y: nozzle.y, vx: rig.vx * .4 + spread(1.6), vy: 1 + Math.random() * 1.8, vz: rig.vz * .4 + spread(1.6),
          life: .45 + Math.random() * .4, from: .09, to: .03, drag: .8, gravity: 3,
        }, palette.hot, palette.cool);
      }
      if (speed > 6) {
        for (let i = rig.count(`soot${side}`, 9 * density, dt); i > 0; i--) {
          this.smoke.emit({
            ...place(side, -nozzle.z + .9), y: nozzle.y + .05, vx: rig.vx * .3, vy: .5 + Math.random() * .4, vz: rig.vz * .3,
            life: .5 + Math.random() * .35, from: .25, to: .95, alpha: .16, drag: 1.6, turn: spread(1),
          }, '#8d8682', '#6f6b69');
        }
      }
    }
  }
}
