import './style.css';
import { GameAudio } from './game-audio.js';
import { slots, gridPosition, aiProgress, aiFinishTime } from './race-grid.js';
import { initOnline } from './online.js';
import { detectPasses, driverId, drivers } from './drivers.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createWorld, makeChair, makeWheelchair, makePalanquin, makeGlamChair, nearTrack, trackFrame, samples, trackLength, mesh, mat } from './world.js';
import { ItemSystem, makeShieldMesh, rollItem } from './items.js';

const $=id=>document.getElementById(id);
const ui={menu:$('menu'),hud:$('hud'),time:$('time'),lapNum:$('lap-num'),rankNum:$('rank-num'),leaderboard:$('leaderboard'),speed:$('speed'),toast:$('toast'),boost:$('boost-fill'),boostStatus:$('boost-status'),touchItem:$('touch-item'),itemSlot:$('item-slot'),itemIcon:$('item-icon'),itemName:$('item-name'),itemHint:$('item-hint'),score:$('drift-score')};
let renderer;
try{renderer=new T.WebGLRenderer({canvas:$('game'),antialias:true,powerPreference:'high-performance'});}catch(e){$('error').hidden=false;$('error').textContent='這台裝置無法啟動 WebGL 3D。請使用支援硬體加速的 Chrome、Edge 或 Safari。';throw e;}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
const scene=new T.Scene();scene.background=new T.Color('#d8cab2');scene.fog=new T.Fog('#d8cab2',55,195);
const pmrem=new T.PMREMGenerator(renderer);const env=new RoomEnvironment();scene.environment=pmrem.fromScene(env,.04).texture;env.dispose();pmrem.dispose();scene.environmentIntensity=.38;
const hemiLight = new T.HemisphereLight('#fff4df','#73775e',1.85);
scene.add(hemiLight);const sun=new T.DirectionalLight('#ffd794',3.25);sun.position.set(-28,42,-22);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-32;sun.shadow.camera.right=32;sun.shadow.camera.top=32;sun.shadow.camera.bottom=-32;sun.shadow.camera.near=.5;sun.shadow.camera.far=160;sun.shadow.normalBias=.018;sun.shadow.bias=-.0002;sun.shadow.radius=3;scene.add(sun);scene.add(sun.target);
const camera=new T.PerspectiveCamera(48,innerWidth/innerHeight,.1,320);
const {obstacles,boostPads,puddles,setTheme}=createWorld(scene);
for (const o of obstacles) {
  o.origin = o.pos.clone();
  o.flying = false;
  o.timer = 0;
  o.vel = new T.Vector3();
  o.angVel = new T.Vector3();
}
const itemSystem = new ItemSystem(scene);
const keys=new Set();let state='loading',previous='racing',elapsed=0,lap=0,progress=0,checkpoint=0,boost=0,score=0,toastUntil=0,now=0,count=3.5,lastCount=4,soundEnabled=true,audio=null,scrapeGain=null,scrapeFilter=null,gameAudio=null;
let heldItem=null,shieldTimer=0,milkTeaTimer=0,autoBoostTimer=0,autoBoostPower=1,driftSparkClock=0,spinTimer=0,shake=0,itemHits=0,finalLapUntil=0,earlyThrottle=false;
const _axisX=new T.Vector3(1,0,0),_axisZ=new T.Vector3(0,0,1),_q1=new T.Quaternion();
const _forward=new T.Vector3(),_thrust=new T.Vector3(),_velNorm=new T.Vector3(),_lateral=new T.Vector3(),_normal=new T.Vector3(),_delta=new T.Vector3(),_back=new T.Vector3(),_sunOffset=new T.Vector3(-25,40,-20),_camOffset=new T.Vector3();
const playerChair = makeChair('#b8382d');
const player={root:new T.Group(),visual:new T.Group(),chair:playerChair,wheelchair:null,palanquin:null,glamChair:null,color:'#2b5876',pos:new T.Vector3(),vel:new T.Vector3(),yaw:0,speed:0,drift:false,slip:0,slide:0,pose:null,flip:0,hitCooldown:0};player.root.add(player.visual);player.visual.add(playerChair);const shieldMesh=makeShieldMesh();player.visual.add(shieldMesh);
const headlight = new T.PointLight('#fff0c4', 0, 26, 1.4);
headlight.position.set(0, 1.05, 1.6);
player.root.add(headlight);
scene.add(player.root);

let currentTheme = 'day';
try {
  const savedTheme = localStorage.getItem('chair-theme');
  if (savedTheme === 'night' || savedTheme === 'day') currentTheme = savedTheme;
} catch {}

function applyTheme(mode) {
  currentTheme = mode === 'night' ? 'night' : 'day';
  const isNight = currentTheme === 'night';
  setTheme(currentTheme);
  scene.background.set(isNight ? '#0e1629' : '#d8cab2');
  scene.fog.color.set(isNight ? '#161f38' : '#d8cab2');
  hemiLight.color.set(isNight ? '#5878ba' : '#fff4df');
  hemiLight.groundColor.set(isNight ? '#211d2e' : '#73775e');
  hemiLight.intensity = isNight ? 1.05 : 1.85;
  sun.color.set(isNight ? '#a3c4ff' : '#ffd794');
  sun.intensity = isNight ? 1.25 : 3.25;
  headlight.intensity = isNight ? 9 : 0;
  const title = $('scene-title');
  if (title) title.textContent = isNight ? '民生大夜市・夜晚 9:30' : '民生大夜市・午後 4:30';
  for (const btn of document.querySelectorAll('[data-theme]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.theme === currentTheme));
  }
  try { localStorage.setItem('chair-theme', currentTheme); } catch {}
}
for (const btn of document.querySelectorAll('[data-theme]')) {
  btn.onclick = () => applyTheme(btn.dataset.theme);
}
applyTheme(currentTheme);
function createRacerTag() {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 84;
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.position.set(0, 2.08, 0);
  sprite.scale.set(2.15, 0.56, 1);
  sprite.visible = false;
  return { sprite, canvas, tex, key: '' };
}

function updateRacerTag(racer, isOnline, isHuman, isHost, driverName) {
  const tag = racer.tag;
  const key = isOnline ? `${isHuman ? 'H' : 'A'}|${isHost ? '1' : '0'}|${driverName}` : '';
  if (tag.key === key) return;
  tag.key = key;
  if (!isOnline) {
    tag.sprite.visible = false;
    return;
  }
  const c = tag.canvas.getContext('2d');
  const w = tag.canvas.width;
  const h = tag.canvas.height;
  c.clearRect(0, 0, w, h);
  const label = isHuman ? `${isHost ? '👑 ' : '★ '}${driverName}` : `${driverName}-ai`;
  c.font = isHuman ? '800 30px "Noto Sans TC", sans-serif' : '700 26px "Noto Sans TC", sans-serif';
  const tw = Math.min(w - 28, c.measureText(label).width + 44);
  const x = (w - tw) / 2;
  const y = 14;
  const bh = 54;
  const r = 27;
  c.beginPath();
  c.roundRect(x, y, tw, bh, r);
  c.fillStyle = isHuman ? 'rgba(20, 42, 34, 0.92)' : 'rgba(26, 34, 31, 0.58)';
  c.fill();
  c.lineWidth = isHuman ? 4 : 2;
  c.strokeStyle = isHuman ? (isHost ? '#ffd86b' : '#7ef5b4') : 'rgba(255,255,255,0.28)';
  c.stroke();
  c.fillStyle = isHuman ? '#fff7e0' : 'rgba(225,230,224,0.75)';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, w / 2, y + bh / 2 + 1, tw - 24);
  tag.tex.needsUpdate = true;
  tag.sprite.visible = true;
}

const opponents = ['#3d7182', '#67805a', '#b07a39', '#77598a'].map(color => {
  const root = new T.Group();
  const visual = new T.Group();
  root.add(visual);
  const chair = makeChair(color);
  visual.add(chair);
  const tag = createRacerTag();
  root.add(tag.sprite);
  scene.add(root);
  return { root, visual, chair, wheelchair: null, palanquin: null, glamChair: null, tag, color, distance: 0, ai: true, slot: null, stun: 0, spinDir: 1, delay: 0, heldItem: null, itemTimer: 0 };
});
const BASE = import.meta.env.BASE_URL;
const ktx2=new KTX2Loader().setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
const loader=new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
function aimBone(bone,child,direction){bone.updateWorldMatrix(true,true);const a=bone.getWorldPosition(new T.Vector3()),b=child.getWorldPosition(new T.Vector3());const current=b.sub(a).normalize(),delta=new T.Quaternion().setFromUnitVectors(current,new T.Vector3(...direction).normalize());const world=bone.getWorldQuaternion(new T.Quaternion()).premultiply(delta);const parent=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();bone.quaternion.copy(parent.multiply(world));bone.updateWorldMatrix(true,true);}
function rider(source){const model=clone(source);model.scale.setScalar(1);model.position.set(0,-.54,-.06);model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});const holder=new T.Group();holder.add(model);holder.updateMatrixWorld(true);const bones={};model.traverse(o=>{if(o.isBone){const aliases={hips:'Hips',spine:'Spine',thigh_L:'LeftUpLeg',thigh_R:'RightUpLeg',calf_L:'LeftLeg',calf_R:'RightLeg',foot_L:'LeftFoot',foot_R:'RightFoot',upperarm_L:'LeftArm',upperarm_R:'RightArm',forearm_L:'LeftForeArm',forearm_R:'RightForeArm',hand_L:'LeftHand',hand_R:'RightHand'};bones[aliases[o.name]||o.name]=o;}});
 model.position.y += .51-bones.Hips.getWorldPosition(new T.Vector3()).y;holder.updateMatrixWorld(true);
 for(const [side,s]of [['Left',1],['Right',-1]]){aimBone(bones[side+'UpLeg'],bones[side+'Leg'],[s*.18,-.12,1]);aimBone(bones[side+'Leg'],bones[side+'Foot'],[s*.04,-1,.13]);aimBone(bones[side+'Arm'],bones[side+'ForeArm'],[s*.28,-1,.1]);aimBone(bones[side+'ForeArm'],bones[side+'Hand'],[s*.05,-.55,.65]);}
 const base={};for(const [name,b]of Object.entries(bones))base[name]=b.quaternion.clone();return{holder,bones,base};}
function animateRider(p,t,speed,steer=0){
  if(!p.pose)return;
  const{bones,base}=p.pose;
  const amp=Math.min(speed/9,1)*.3;
  const kickL=Math.sin(t*11)*amp,kickR=-kickL;
  bones.LeftUpLeg.quaternion.copy(base.LeftUpLeg).multiply(_q1.setFromAxisAngle(_axisX,kickL));
  bones.LeftLeg.quaternion.copy(base.LeftLeg).multiply(_q1.setFromAxisAngle(_axisX,-kickL*.55));
  bones.RightUpLeg.quaternion.copy(base.RightUpLeg).multiply(_q1.setFromAxisAngle(_axisX,kickR));
  bones.RightLeg.quaternion.copy(base.RightLeg).multiply(_q1.setFromAxisAngle(_axisX,-kickR*.55));
  bones.Spine.quaternion.copy(base.Spine).multiply(_q1.setFromAxisAngle(_axisZ,steer*.12));
}
const riderModels = new Map();
const passOrder = new Map();
let dialogueUntil = 0;
let nextDialogueAt = 0;
let selectedDriver = driverId(null);
let playerName = '';
try {
  selectedDriver = driverId(localStorage.getItem('chair-driver'));
  playerName = (localStorage.getItem('chair-player-name') || '').trim().slice(0, 12);
} catch {}

const nameInputs = [$('solo-name'), $('room-name')].filter(Boolean);
for (const field of nameInputs) {
  field.value = playerName;
  field.oninput = () => {
    playerName = field.value.trim().slice(0, 12);
    for (const other of nameInputs) {
      if (other !== field) other.value = field.value;
    }
    try { localStorage.setItem('chair-player-name', playerName); } catch {}
  };
}

const driverPickers = [$('solo-driver'), $('room-driver')];
const CUSTOM_LINE_CUES = [
  ['start', '起跑'],
  ['overtook', '超車'],
  ['passed', '被超'],
  ['boost', '衝刺'],
  ['hit', '撞到'],
  ['finish', '完賽'],
];
let customLines = {};
try {
  const parsed = JSON.parse(localStorage.getItem('chair-custom-lines') || '{}');
  if (parsed && typeof parsed === 'object') customLines = parsed;
} catch {}

function saveCustomLines() {
  try { localStorage.setItem('chair-custom-lines', JSON.stringify(customLines)); } catch {}
}

function renderCustomLineInputs() {
  const list = $('custom-lines-list');
  if (!list) return;
  const driver = drivers[selectedDriver];
  const saved = customLines[selectedDriver] || {};
  list.replaceChildren(...CUSTOM_LINE_CUES.map(([cue, label]) => {
    const row = document.createElement('div');
    row.className = 'custom-line-row';
    const lbl = document.createElement('label');
    const id = `custom-line-${cue}`;
    lbl.htmlFor = id;
    lbl.textContent = label;
    const inp = document.createElement('input');
    inp.id = id;
    inp.type = 'text';
    inp.maxLength = 30;
    inp.placeholder = driver?.[cue] || '';
    inp.value = saved[cue] || '';
    inp.oninput = () => {
      const val = inp.value.trim().slice(0, 30);
      customLines[selectedDriver] ??= {};
      if (val) customLines[selectedDriver][cue] = val;
      else delete customLines[selectedDriver][cue];
      saveCustomLines();
    };
    row.append(lbl, inp);
    return row;
  }));
}
const resetLinesBtn = $('reset-lines');
if (resetLinesBtn) {
  resetLinesBtn.onclick = () => {
    delete customLines[selectedDriver];
    saveCustomLines();
    renderCustomLineInputs();
  };
}

function updateDriverButtons() {
  for (const picker of driverPickers) {
    for (const button of picker.children) {
      button.setAttribute('aria-pressed', String(button.dataset.driver === selectedDriver));
    }
  }
  const perk = $('solo-perk');
  if (perk) perk.textContent = drivers[selectedDriver]?.perk || '';
  renderCustomLineInputs();
}

for (const picker of driverPickers) {
  for (const [id, driver] of Object.entries(drivers)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = driver.name;
    button.dataset.driver = id;
    button.disabled = true;
    button.onclick = () => {
      selectedDriver = id;
      updateDriverButtons();
      try { localStorage.setItem('chair-driver', selectedDriver); } catch {}
      showDriver(player, selectedDriver);
    };
    picker.append(button);
  }
}
updateDriverButtons();

function animateVehicle(racer, dt, speed, slide = 0) {
  const wc = racer.wheelchair;
  if (wc && wc.visible) {
    const spin = (speed / 0.35) * dt;
    for (const wheel of wc.userData.wheels) wheel.rotation.x += spin;
    const bag = wc.userData.ivBag;
    if (bag) {
      bag.rotation.z = slide * 0.45 + Math.sin(now * 6.5) * 0.08;
      bag.rotation.x = -Math.min(speed * 0.02, 0.32);
    }
  }
  const pq = racer.palanquin;
  if (pq && pq.visible) {
    const swayZ = slide * 0.55 + Math.sin(now * 7.5) * 0.1;
    const swayX = -Math.min(speed * 0.025, 0.38);
    for (const lantern of pq.userData.lanterns) {
      lantern.rotation.z = swayZ;
      lantern.rotation.x = swayX;
    }
  }
  const gc = racer.glamChair;
  if (gc && gc.visible) {
    const swayZ = slide * 0.65 + Math.sin(now * 8.5) * 0.12;
    const swayX = -Math.min(speed * 0.03, 0.45);
    for (const charm of gc.userData.charms) {
      charm.rotation.z = swayZ;
      charm.rotation.x = swayX;
    }
  }
  const hairTails = racer.pose?.hairTails;
  if (hairTails) {
    const swayZ = slide * 0.55 + Math.sin(now * 8) * 0.09;
    const swayX = Math.min(speed * 0.035, 0.48);
    for (const tail of hairTails) {
      tail.rotation.z = swayZ;
      tail.rotation.x = swayX;
    }
  }
}

function tintRider(pose, hex) {
  pose.holder.traverse(o => {
    if (!o.isMesh || !o.material) return;
    if (Array.isArray(o.material)) {
      o.material = o.material.map(m => { const c = m.clone(); c.color?.multiply(new T.Color(hex)); return c; });
    } else {
      const c = o.material.clone();
      c.color?.multiply(new T.Color(hex));
      o.material = c;
    }
  });
}

function addFootSlippers(bones, soleColor, strapColor) {
  const soleMat = new T.MeshStandardMaterial({ color: soleColor, roughness: 0.55 });
  const strapMat = new T.MeshStandardMaterial({ color: strapColor, roughness: 0.45 });
  for (const key of ['LeftFoot', 'RightFoot']) {
    if (!bones[key]) continue;
    const f = new T.Group();
    const sole = new T.Mesh(new T.BoxGeometry(0.115, 0.035, 0.27), soleMat);
    sole.position.set(0, -0.02, 0.06);
    f.add(sole);
    const strap = new T.Mesh(new T.TorusGeometry(0.055, 0.015, 6, 12, Math.PI), strapMat);
    strap.position.set(0, 0.005, 0.09);
    f.add(strap);
    bones[key].add(f);
  }
}

function dress89Man(pose) {
  const { bones, base, holder } = pose;
  tintRider(pose, '#525660');
  holder.scale.set(1.06, 1.02, 1.05);
  const gold = new T.MeshStandardMaterial({ color: '#f2c752', roughness: 0.2, metalness: 0.88, emissive: '#5a3e06', emissiveIntensity: 0.2 });
  const capBlack = new T.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.65 });
  const redCloth = new T.MeshStandardMaterial({ color: '#b5261e', roughness: 0.7 });
  if (bones.neck) {
    const chain = new T.Mesh(new T.TorusGeometry(0.105, 0.015, 8, 22), gold);
    chain.position.set(0, -0.02, 0.035);
    chain.rotation.x = Math.PI * 0.42;
    bones.neck.add(chain);
    // 胸口廟會紅金護身符牌
    const amulet = new T.Mesh(new T.BoxGeometry(0.065, 0.085, 0.015), redCloth);
    amulet.position.set(0, -0.14, 0.11);
    bones.neck.add(amulet);
    const amuletBorder = new T.Mesh(new T.BoxGeometry(0.072, 0.092, 0.01), gold);
    amuletBorder.position.set(0, -0.14, 0.108);
    bones.neck.add(amuletBorder);
  }
  if (bones.head) {
    const shadeMat = new T.MeshPhysicalMaterial({ color: '#14171a', roughness: 0.12, metalness: 0.3, clearcoat: 1 });
    const g = new T.Group();
    // 反戴黑金潮牌鴨舌帽（帽簷朝後）
    const crown = new T.Mesh(new T.SphereGeometry(0.124, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), capBlack);
    crown.position.set(0, 0.145, -0.005);
    g.add(crown);
    const brim = new T.Mesh(new T.BoxGeometry(0.16, 0.014, 0.12), capBlack);
    brim.position.set(0, 0.165, -0.13);
    brim.rotation.x = 0.16;
    g.add(brim);
    const badge = new T.Mesh(new T.BoxGeometry(0.045, 0.028, 0.012), gold);
    badge.position.set(0, 0.185, 0.115);
    g.add(badge);
    for (const s of [-1, 1]) {
      const lens = new T.Mesh(new T.BoxGeometry(0.056, 0.03, 0.01), shadeMat);
      lens.position.set(s * 0.036, 0.124, 0.118);
      g.add(lens);
      const arm = new T.Mesh(new T.BoxGeometry(0.008, 0.008, 0.11), shadeMat);
      arm.position.set(s * 0.068, 0.126, 0.065);
      g.add(arm);
    }
    const bar = new T.Mesh(new T.BoxGeometry(0.095, 0.009, 0.01), gold);
    bar.position.set(0, 0.138, 0.12);
    g.add(bar);
    bones.head.add(g);
  }
  addFootSlippers(bones, '#1e2024', '#c93026');
  // 略微後仰的台客霸氣坐姿
  if (bones.Spine && base.Spine) {
    base.Spine.multiply(new T.Quaternion().setFromAxisAngle(_axisX, -0.08));
    bones.Spine.quaternion.copy(base.Spine);
  }
}

function dress89Woman(pose) {
  const { bones, holder } = pose;
  tintRider(pose, '#ffd1e3');
  holder.scale.set(0.91, 0.99, 0.91);
  if (!bones.head) return;
  const roseGold = new T.MeshStandardMaterial({ color: '#f0b6a8', roughness: 0.2, metalness: 0.85, emissive: '#6e3a32', emissiveIntensity: 0.18 });
  const gemMat = new T.MeshStandardMaterial({ color: '#ff7eb6', emissive: '#ff4f9a', emissiveIntensity: 0.5, roughness: 0.15 });
  const shadeMat = new T.MeshPhysicalMaterial({ color: '#3b1c2e', roughness: 0.1, metalness: 0.25, clearcoat: 1 });
  const blondeHair = new T.MeshStandardMaterial({ color: '#d8a96a', roughness: 0.58 });
  const head = new T.Group();
  // 飄逸金棕長髮 + 可愛高雙馬尾（追尾視角一眼認出是妹子）
  const hairCap = new T.Mesh(new T.SphereGeometry(0.124, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), blondeHair);
  hairCap.position.set(0, 0.145, -0.012);
  head.add(hairCap);
  const hairTails = [];
  for (const s of [-1, 1]) {
    const tie = new T.Mesh(new T.TorusGeometry(0.025, 0.008, 6, 12), gemMat);
    tie.position.set(s * 0.105, 0.195, -0.065);
    tie.rotation.y = s * 0.6;
    head.add(tie);
    const tail = new T.Group();
    tail.position.set(s * 0.115, 0.19, -0.075);
    const upper = new T.Mesh(new T.CylinderGeometry(0.032, 0.044, 0.24, 8), blondeHair);
    upper.position.set(s * 0.025, -0.11, -0.03);
    upper.rotation.z = s * 0.18;
    tail.add(upper);
    const lower = new T.Mesh(new T.ConeGeometry(0.046, 0.22, 8), blondeHair);
    lower.position.set(s * 0.045, -0.31, -0.05);
    lower.rotation.z = Math.PI + s * 0.12;
    tail.add(lower);
    head.add(tail);
    hairTails.push(tail);
  }
  pose.hairTails = hairTails;
  // 玫瑰金小皇冠髮箍
  const band = new T.Mesh(new T.TorusGeometry(0.095, 0.008, 8, 20), roseGold);
  band.position.set(0, 0.215, 0.01);
  band.rotation.x = Math.PI / 2 - 0.18;
  head.add(band);
  for (const [x, y, z, h] of [[-0.045, 0.245, 0.075, 0.045], [0, 0.258, 0.088, 0.068], [0.045, 0.245, 0.075, 0.045]]) {
    const spike = new T.Mesh(new T.ConeGeometry(0.018, h, 4), roseGold);
    spike.position.set(x, y, z);
    head.add(spike);
  }
  const gem = new T.Mesh(new T.OctahedronGeometry(0.015), gemMat);
  gem.position.set(0, 0.248, 0.098);
  head.add(gem);
  // 大圓圈耳環 + 時尚墨鏡
  for (const s of [-1, 1]) {
    const hoop = new T.Mesh(new T.TorusGeometry(0.028, 0.0045, 6, 16), roseGold);
    hoop.position.set(s * 0.105, 0.072, 0.005);
    hoop.rotation.y = Math.PI / 2;
    head.add(hoop);
    const lens = new T.Mesh(new T.CylinderGeometry(0.028, 0.024, 0.01, 12), shadeMat);
    lens.position.set(s * 0.036, 0.122, 0.116);
    lens.rotation.x = Math.PI / 2;
    head.add(lens);
  }
  const bridge = new T.Mesh(new T.BoxGeometry(0.024, 0.006, 0.008), roseGold);
  bridge.position.set(0, 0.126, 0.118);
  head.add(bridge);
  bones.head.add(head);
  addFootSlippers(bones, '#f9eef3', '#ff7eb6');
}

function dressUncle(pose) {
  const { bones, base, holder } = pose;
  tintRider(pose, '#e8dbc2');
  holder.scale.set(1.06, 0.96, 1.08);
  const whiteHair = new T.MeshStandardMaterial({ color: '#e6e8eb', roughness: 0.85 });
  const goldFrame = new T.MeshStandardMaterial({ color: '#d8b464', roughness: 0.28, metalness: 0.8 });
  const lensMat = new T.MeshPhysicalMaterial({ color: '#d8eeff', roughness: 0.1, transparent: true, opacity: 0.42, clearcoat: 1 });
  const towelMat = new T.MeshStandardMaterial({ color: '#f3efe3', roughness: 0.92 });
  const towelStripe = new T.MeshStandardMaterial({ color: '#4d7a94', roughness: 0.9 });
  addFootSlippers(bones, '#f2f0e6', '#2566b5');

  if (bones.head) {
    const head = new T.Group();
    // 銀白阿伯髮（兩側與後腦白髮環 + 頭頂稀疏銀絲，從背後追尾視角一眼就認出是老人）
    const backHair = new T.Mesh(new T.SphereGeometry(0.122, 14, 12, 0, Math.PI * 2, 0.25, Math.PI * 0.52), whiteHair);
    backHair.position.set(0, 0.13, -0.015);
    head.add(backHair);
    for (const s of [-1, 1]) {
      const sideburn = new T.Mesh(new T.BoxGeometry(0.03, 0.085, 0.065), whiteHair);
      sideburn.position.set(s * 0.105, 0.105, 0.015);
      head.add(sideburn);
      // 銀白粗眉
      const brow = new T.Mesh(new T.BoxGeometry(0.036, 0.012, 0.014), whiteHair);
      brow.position.set(s * 0.036, 0.148, 0.108);
      brow.rotation.z = -s * 0.12;
      head.add(brow);
      // 金絲圓框老花眼鏡
      const rim = new T.Mesh(new T.TorusGeometry(0.026, 0.004, 8, 18), goldFrame);
      rim.position.set(s * 0.036, 0.122, 0.116);
      head.add(rim);
      const lens = new T.Mesh(new T.CircleGeometry(0.024, 16), lensMat);
      lens.position.set(s * 0.036, 0.122, 0.116);
      head.add(lens);
      // 鏡腳
      const temple = new T.Mesh(new T.BoxGeometry(0.005, 0.005, 0.105), goldFrame);
      temple.position.set(s * 0.064, 0.124, 0.065);
      head.add(temple);
    }
    const bridge = new T.Mesh(new T.BoxGeometry(0.022, 0.005, 0.005), goldFrame);
    bridge.position.set(0, 0.124, 0.118);
    head.add(bridge);
    // 慈祥白八字鬍 + 下巴白鬍
    for (const s of [-1, 1]) {
      const stache = new T.Mesh(new T.BoxGeometry(0.038, 0.015, 0.016), whiteHair);
      stache.position.set(s * 0.02, 0.072, 0.114);
      stache.rotation.z = -s * 0.24;
      head.add(stache);
    }
    const goatee = new T.Mesh(new T.SphereGeometry(0.024, 8, 6), whiteHair);
    goatee.position.set(0, 0.036, 0.106);
    goatee.scale.set(1.15, 0.85, 0.75);
    head.add(goatee);
    bones.head.add(head);
  }

  // 台灣公園阿伯標配：掛在脖子上的白色條紋毛巾
  if (bones.neck) {
    const towel = new T.Group();
    const collar = new T.Mesh(new T.TorusGeometry(0.095, 0.024, 8, 16, Math.PI * 1.45), towelMat);
    collar.position.set(0, 0.01, -0.005);
    collar.rotation.set(Math.PI / 2, 0, Math.PI * 0.78);
    towel.add(collar);
    for (const s of [-1, 1]) {
      const tail = new T.Mesh(new T.BoxGeometry(0.068, 0.24, 0.024), towelMat);
      tail.position.set(s * 0.088, -0.11, 0.095);
      tail.rotation.x = -0.18;
      towel.add(tail);
      const stripe = new T.Mesh(new T.BoxGeometry(0.069, 0.022, 0.026), towelStripe);
      stripe.position.set(s * 0.088, -0.19, 0.11);
      stripe.rotation.x = -0.18;
      towel.add(stripe);
    }
    bones.neck.add(towel);
  }

  // 微微前傾的阿伯坐姿
  if (bones.Spine && base.Spine) {
    base.Spine.multiply(new T.Quaternion().setFromAxisAngle(_axisX, 0.14));
    bones.Spine.quaternion.copy(base.Spine);
  }
}

function showDriver(racer, id) {
  if (!riderModels.has(id) || racer.driver === id) return;
  racer.poses ??= new Map();
  if (!racer.poses.has(id)) {
    const pose = rider(riderModels.get(id));
    if (id === 'chuan-uncle') dressUncle(pose);
    else if (id === '89-man') dress89Man(pose);
    else if (id === '89-woman') dress89Woman(pose);
    racer.poses.set(id, pose);
    racer.visual.add(pose.holder);
  }
  if (racer.pose) racer.pose.holder.visible = false;
  racer.pose = racer.poses.get(id);
  racer.pose.holder.visible = true;
  racer.driver = id;
  const useWheelchair = id === 'chuan-uncle';
  const usePalanquin = id === '89-man';
  const useGlam = id === '89-woman';
  if (useWheelchair && !racer.wheelchair) {
    racer.wheelchair = makeWheelchair(racer.color);
    racer.visual.add(racer.wheelchair);
  }
  if (usePalanquin && !racer.palanquin) {
    racer.palanquin = makePalanquin(racer === player ? '#a8221c' : racer.color);
    racer.visual.add(racer.palanquin);
  }
  if (useGlam && !racer.glamChair) {
    racer.glamChair = makeGlamChair(racer === player ? '#e06c9f' : racer.color);
    racer.visual.add(racer.glamChair);
  }
  if (racer.chair) racer.chair.visible = !useWheelchair && !usePalanquin && !useGlam;
  if (racer.wheelchair) racer.wheelchair.visible = useWheelchair;
  if (racer.palanquin) racer.palanquin.visible = usePalanquin;
  if (racer.glamChair) racer.glamChair.visible = useGlam;
  if (racer.tag) racer.tag.sprite.position.y = usePalanquin ? 2.82 : 2.15;
}

try {
  await Promise.all(Object.entries(drivers).map(async ([id, driver]) => {
    const gltf = await loader.loadAsync(`${BASE}models/${driver.model}.glb`);
    riderModels.set(id, gltf.scene);
  }));
  showDriver(player, selectedDriver);
  for (const picker of driverPickers) {
    for (const button of picker.children) button.disabled = false;
  }
  state = 'menu';
  $('start').disabled = false;
  $('online').disabled = false;
  $('startLabel').textContent = '開始甩尾';
} catch (error) {
  console.error(error);
  $('error').hidden = false;
  $('error').textContent = '人物模型載入失敗，請重新整理頁面。';
}

let onlineRoom = null;
let raceDeadline = 0;
let onlineStarted = 0;

function placeOnGrid(slot) {
  const { start, lane } = gridPosition(slot);
  return trackFrame(start, lane);
}

const online = initOnline({
  driver: () => selectedDriver,
  name: () => playerName,
  update(room, serverNow) {
    onlineRoom = room;
    if (!room.startAt) {
      onlineStarted = 0;
      return;
    }
    if (onlineStarted !== room.race) {
      onlineStarted = room.race;
      raceDeadline = Date.now() + room.startAt - serverNow;
      start();
    }
    if (state === 'finished') showOnlineResults();
  },
  exit() {
    onlineRoom = null;
    onlineStarted = 0;
    home();
  },
  pose() {
    if (state !== 'racing' && state !== 'finished') return null;
    return [player.pos.x, player.pos.z, player.yaw, player.speed, player.visual.rotation.z, lap, progress];
  },
});

function moveOpponents(dt, seconds) {
  const localSlot = onlineRoom?.slot ?? 0;
  const otherSlots = slots.filter(slot => slot !== localSlot);
  for (const [index, racer] of opponents.entries()) {
    const slot = otherSlots[index];
    const peer = onlineRoom?.players.find(player => player.slot === slot);
    racer.slot = slot;
    racer.ai = !peer;
    racer.active = !peer || Boolean(peer.pose);
    const dId = peer ? driverId(peer.driver) : Object.keys(drivers)[slot % Object.keys(drivers).length];
    racer.name = peer?.name || '';
    showDriver(racer, dId);
    const displayName = peer?.name || drivers[dId].name;
    updateRacerTag(racer, Boolean(onlineRoom), Boolean(peer), Boolean(peer && onlineRoom?.host === slot), displayName);
    if (!peer) {
      placeAI(racer, seconds, dt);
      continue;
    }
    racer.distance = peer.pose ? peer.pose[5] + peer.pose[6] : gridPosition(slot).start;
    if (!peer.pose) {
      const start = placeOnGrid(slot);
      racer.root.position.copy(start.p);
      racer.root.rotation.y = start.yaw;
      animateRider(racer, 0, 0);
      continue;
    }
    const [x, z, yaw, speed, lean] = peer.pose;
    const blend = 1 - Math.exp(-dt * 18);
    const position = racer.root.position;
    if (Math.hypot(position.x - x, position.z - z) > 8) position.set(x, 0, z);
    else position.set(T.MathUtils.lerp(position.x, x, blend), 0, T.MathUtils.lerp(position.z, z, blend));
    const difference = yaw - racer.root.rotation.y;
    racer.root.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * blend;
    racer.visual.rotation.z = lean;
    const peerSpeed = peer.finish === null ? speed : 0;
    animateRider(racer, elapsed, peerSpeed);
    animateVehicle(racer, dt, peerSpeed, lean * 2);
  }
}

function showOnlineResults() {
  const localFinish = onlineRoom.players.find(p => p.slot === onlineRoom.slot)?.finish;
  const raceTime = Date.now() - raceDeadline;
  const finishes = onlineRoom.players.flatMap(p => p.finish === null ? [] : [p.finish]);
  finishes.push(...opponents.filter(racer => racer.ai)
    .map(racer => aiFinishTime(racer.slot, trackLength))
    .filter(time => time <= raceTime));
  const place = localFinish == null ? '' : `第 ${1 + finishes.filter(time => time < localFinish).length} 名 · `;
  if (localFinish != null) $('result-time').textContent = formatTime(localFinish / 1000);
  $('result-detail').textContent = `${place}${finishes.length}/${slots.length} 位完賽 · 甩尾得分 ${Math.floor(score)} PT`;
  $('again').hidden = onlineRoom.slot !== onlineRoom.host;
  $('again').textContent = '回房間再比一場 ↗';
  $('home').textContent = '離開房間';
}

function updateItemUI() {
  if (!ui.itemSlot) return;
  const has = Boolean(heldItem);
  ui.itemSlot.classList.toggle('empty', !has);
  ui.itemIcon.textContent = has ? heldItem.icon : '?';
  ui.itemName.textContent = has ? heldItem.name : '吃金色箱子拿道具';
  ui.itemHint.textContent = has ? `${heldItem.hint} · SPACE` : 'SPACE 施放';
  if (ui.touchItem) {
    ui.touchItem.textContent = has ? `${heldItem.icon} 施放` : '道具';
    ui.touchItem.classList.toggle('ready', has);
  }
}

function useItem() {
  if (!heldItem || state !== 'racing' || !$('pause-panel').hidden) return;
  const item = heldItem;
  heldItem = null;
  updateItemUI();
  const ownerSlot = onlineRoom?.slot ?? 0;
  if (item.id === 'slipper') {
    itemSystem.spawnSlipper(player.pos, player.yaw, ownerSlot);
    gameAudio?.cue('throw');
    shake = Math.max(shake, 0.14);
    toast('🩴 藍白拖飛彈發射！');
  } else if (item.id === 'boba') {
    itemSystem.spawnBobaVolley(player.pos, player.yaw, ownerSlot);
    gameAudio?.cue('throw');
    shake = Math.max(shake, 0.14);
    toast('⚫ 巨型珍珠三連射！');
  } else if (item.id === 'banana') {
    itemSystem.spawnBanana(player.pos, player.yaw, ownerSlot);
    gameAudio?.cue('throw');
    toast('🍌 香蕉皮已丟在身後！');
  } else if (item.id === 'stinky-tofu') {
    itemSystem.spawnStinkyCloud(player.pos, player.yaw, ownerSlot);
    gameAudio?.cue('throw');
    toast('🦨 臭豆腐煙霧彈釋放！');
  } else if (item.id === 'milk-tea') {
    milkTeaTimer = 2.2;
    boost = Math.min(100, boost + 45);
    gameAudio?.cue('boost');
    shake = Math.max(shake, 0.2);
    toast('🧋 早餐店大冰奶！無敵暴衝！');
    speakDriverLine('boost', { force: true, cooldown: 3.5 });
  } else if (item.id === 'shield') {
    shieldTimer = 6.0;
    gameAudio?.cue('shield');
    toast('🛡️ 早安圖金鐘罩啟動！');
  }
}

function reset() {
  elapsed = lap = checkpoint = boost = score = 0;
  lastCount = 4;
  heldItem = null;
  shieldTimer = milkTeaTimer = autoBoostTimer = driftSparkClock = spinTimer = shake = itemHits = finalLapUntil = 0;
  earlyThrottle = false;
  autoBoostPower = 1;
  shieldMesh.visible = false;
  $('final-lap-banner').hidden = true;
  gameAudio?.setPlaybackRate(1);
  for (const bp of boostPads) bp.cooldown = 0;
  for (const pd of puddles) pd.cooldown = 0;
  itemSystem.reset();
  updateItemUI();
  player.vel.set(0, 0, 0);
  player.speed = player.flip = player.hitCooldown = player.slide = player.slip = 0;
  player.drift = player.turbo = false;
  player.visual.rotation.set(0, 0, 0);
  for (const o of obstacles) {
    o.flying = false;
    o.timer = 0;
    o.vel.set(0, 0, 0);
    o.angVel.set(0, 0, 0);
    o.mesh.position.copy(o.origin);
    o.mesh.rotation.set(0, 0, 0);
  }
  for (const r of opponents) {
    r.stun = 0;
    r.spinDir = 1;
    r.delay = 0;
    r.root.visible = true;
    r.heldItem = null;
    r.itemTimer = 0;
    r.visual.rotation.set(0, 0, 0);
  }
  clearEffects();
  const roomDriver = onlineRoom?.players.find(member => member.slot === onlineRoom.slot)?.driver;
  showDriver(player, roomDriver ? driverId(roomDriver) : selectedDriver);
  resetDialogue();
  nextDialogueAt = 2.6;
  const slot = onlineRoom?.slot ?? 0;
  const grid = placeOnGrid(slot);
  progress = gridPosition(slot).start;
  player.pos.copy(grid.p);
  player.yaw = grid.yaw;
  player.root.position.copy(player.pos);
  player.root.rotation.y = player.yaw;
  keys.clear();
  resetJoystick();
  moveOpponents(0, 0);
  ui.toast.style.opacity = 0;
  hud(true);
}

function placeAI(racer, seconds, dt = 0) {
  const { lane, speed } = gridPosition(racer.slot);
  const effectiveSeconds = Math.max(0, seconds - racer.delay);
  racer.distance = aiProgress(racer.slot, effectiveSeconds, trackLength);
  const finished = racer.distance >= 3;
  const t = finished ? 3 + .016 : racer.distance;
  const offset = finished ? lane : lane + Math.sin(effectiveSeconds * .7) * .25;
  const { p, yaw } = trackFrame(t, offset);
  racer.root.position.copy(p);
  racer.root.rotation.y = yaw;
  if (racer.stun > 0) {
    racer.visual.rotation.y += dt * 16 * (racer.spinDir || 1);
    racer.visual.rotation.z = Math.sin(now * 24) * 0.28;
    animateRider(racer, seconds, 0);
    animateVehicle(racer, dt, 0, Math.sin(now * 24) * 0.6);
  } else {
    racer.visual.rotation.y = 0;
    racer.visual.rotation.z = finished ? 0 : Math.sin(seconds * 5) * .015;
    const aiSpd = finished ? 0 : speed * Math.min(effectiveSeconds / 1.25, 1);
    animateRider(racer, seconds, aiSpd);
    animateVehicle(racer, dt, aiSpd, 0);
  }
}
function toast(text,seconds=1.4){ui.toast.textContent=text;ui.toast.style.opacity=1;toastUntil=now+seconds;}
function start(){reset();
  const audioDetails = document.querySelector('.audio-settings');
  if (audioDetails) audioDetails.open = false;
  const linesDetails = document.querySelector('.custom-lines-box');
  if (linesDetails) linesDetails.open = false;
  const multiplayer = Boolean(onlineRoom?.startAt);
  $('pause-panel').querySelector('h2').textContent = multiplayer ? '連線比賽進行中' : '椅子先停一下。';
  $('pause').setAttribute('aria-label', multiplayer ? '比賽選單' : '暫停');
  $('pause-panel').querySelector('p').textContent = multiplayer ? '其他玩家仍在比賽，計時會繼續。' : '喝口茶，再繼續甩。';
  $('restart').textContent = multiplayer ? '離開房間' : '重新起跑';
  $('again').hidden = false;
  $('again').textContent = '再甩一場 ↗';
  $('home').textContent = '回到街頭';
camera.position.copy(player.pos).add(_camOffset.set(-Math.sin(player.yaw)*5.2,2.85,-Math.cos(player.yaw)*5.2));state='countdown';count=3.5;ui.menu.hidden=true;ui.hud.hidden=false;$('finish').hidden=true;$('pause-panel').hidden=true;document.body.classList.add('playing');$('countdown').hidden=false;if(soundEnabled)ensureAudio();}
function pause(){
  stopVoice();
  document.body.classList.remove('boosting');
  if (onlineRoom?.startAt) {
    if (state !== 'racing' && state !== 'countdown') return;
    keys.clear();
    resetJoystick();
    $('pause-panel').hidden = !$('pause-panel').hidden;
    return;
  }
if(state==='racing'||state==='countdown'){previous=state;state='paused';$('pause-panel').hidden=false;keys.clear();resetJoystick();}else if(state==='paused'){state=previous;$('pause-panel').hidden=true;}}
function home(){state='menu';reset();ui.menu.hidden=false;ui.hud.hidden=true;$('finish').hidden=true;$('pause-panel').hidden=true;$('countdown').hidden=true;document.body.classList.remove('playing','boosting');}
$('start').onclick=start;$('again').onclick=()=>onlineRoom ? online.lobby() : start();$('restart').onclick=()=>onlineRoom ? online.leave() : start();$('home').onclick=()=>onlineRoom ? online.leave() : home();$('resume').onclick=pause;$('pause').onclick=pause;
document.addEventListener('pointerdown', e => {
  const details = document.querySelector('.audio-settings');
  if (details?.open && !details.contains(e.target)) details.open = false;
});
addEventListener('keydown',e=>{
  const typing = e.target instanceof HTMLElement && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
  if(e.code==='Escape'){
    if(e.repeat)return;
    if(!$('online-panel').hidden){online.leave();return;}
    pause();
    return;
  }
  if(typing)return;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
  if(e.repeat&&['KeyR','Space'].includes(e.code))return;
  if(e.code==='Space'&&state==='racing'&&$('pause-panel').hidden){useItem();return;}
  if(e.code==='KeyR'&&state==='racing'&&$('pause-panel').hidden)recover();
  if($('pause-panel').hidden)keys.add(e.code);
});addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>{keys.clear();if(!onlineRoom&&(state==='racing'||state==='countdown'))pause();});document.addEventListener('visibilitychange',()=>{if(!onlineRoom&&document.hidden&&(state==='racing'||state==='countdown'))pause();});
let touchSteer = 0, touchThrottle = false, touchBrake = false, joyPointer = null;
function resetJoystick() {
  joyPointer = null;
  touchSteer = 0;
  touchThrottle = false;
  touchBrake = false;
  const stick = $('touch-stick');
  if (stick) stick.style.transform = 'translate(0px, 0px)';
}
const joyEl = $('touch-joy');
const stickEl = $('touch-stick');
if (joyEl && stickEl) {
  const maxR = 38;
  const updateJoy = e => {
    const rect = joyEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    stickEl.style.transform = `translate(${dx}px, ${dy}px)`;
    const nx = dx / maxR;
    const ny = dy / maxR;
    // 左推為正 (+1)、右推為負 (-1)，與 steer 定義一致；加上小死區避免微抖
    touchSteer = Math.abs(nx) < 0.12 ? 0 : -nx;
    touchThrottle = ny < -0.35;
    touchBrake = ny > 0.52;
  };
  joyEl.onpointerdown = e => {
    e.preventDefault();
    if (!$('pause-panel').hidden) return;
    joyPointer = e.pointerId;
    joyEl.setPointerCapture(e.pointerId);
    updateJoy(e);
  };
  joyEl.onpointermove = e => {
    if (e.pointerId !== joyPointer) return;
    e.preventDefault();
    updateJoy(e);
  };
  joyEl.onpointerup = joyEl.onpointercancel = e => {
    if (e.pointerId !== joyPointer) return;
    resetJoystick();
  };
}

for(const b of document.querySelectorAll('[data-key]')){
  b.onpointerdown=e=>{
    e.preventDefault();
    if(!$('pause-panel').hidden)return;
    b.setPointerCapture(e.pointerId);
    keys.add(b.dataset.key);
  };
  b.onpointerup=b.onpointercancel=()=>keys.delete(b.dataset.key);
}
for(const b of document.querySelectorAll('[data-action="recover"]')){
  b.onpointerdown=e=>{
    e.preventDefault();
    if(state==='racing'&&$('pause-panel').hidden)recover();
  };
}
for(const b of document.querySelectorAll('[data-action="item"]')){
  b.onpointerdown=e=>{
    e.preventDefault();
    useItem();
  };
}
function recover(){const t=progress+.004;const f=trackFrame(t,-.5);player.pos.copy(f.p);player.yaw=f.yaw;player.vel.set(0,0,0);player.speed=0;player.flip=0;player.slip=player.slide=0;player.drift=false;resetDialogue();nextDialogueAt=elapsed+2;toast('扶好椅子，再來！');}
let activeVoice = null;
function stopVoice() {
  gameAudio?.stopVoice();
  if (activeVoice) {
    window.speechSynthesis.cancel();
    activeVoice = null;
  }
}

function speakDriverLine(cue, { force = false, cooldown = 4.5, showBanner = true } = {}) {
  const driver = drivers[player.driver];
  const customText = customLines[player.driver]?.[cue]?.trim();
  const line = customText || driver?.[cue];
  if (!line) return;
  if (!force && elapsed < nextDialogueAt) return;
  if (showBanner) {
    $('dialogue-driver').textContent = playerName || driver.name;
    $('dialogue-line').textContent = line;
    $('driver-dialogue').hidden = false;
    dialogueUntil = now + 2.8;
  }
  nextDialogueAt = elapsed + cooldown;
  if (!soundEnabled || !$('voice-enabled').checked) return;
  stopVoice();
  if (customText) {
    speakFallback(customText, driver);
  } else if (gameAudio) {
    gameAudio.playVoice(player.driver, cue).then(played => {
      if (!played) speakFallback(line, driver);
    });
  } else {
    speakFallback(line, driver);
  }
}

function speakFallback(line, driver) {
  if (!soundEnabled || !$('voice-enabled').checked || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = 'zh-TW';
  utterance.pitch = driver.pitch;
  utterance.rate = player.driver === '89-woman' ? .94 : 1.04;
  utterance.volume = .76;
  const voice = speechSynthesis.getVoices().find(item => item.lang.toLowerCase() === 'zh-tw');
  if (voice) utterance.voice = voice;
  activeVoice = utterance;
  utterance.onend = utterance.onerror = () => {
    if (activeVoice === utterance) activeVoice = null;
  };
  speechSynthesis.speak(utterance);
}

function resetDialogue() {
  passOrder.clear();
  $('driver-dialogue').hidden = true;
  stopVoice();
}

const passPositions = opponents.map(racer => ({
  slot: null,
  distance: 0,
  active: false,
  position: racer.root.position,
}));

function updatePassDialogue() {
  if (state !== 'racing' || !$('pause-panel').hidden) {
    $('driver-dialogue').hidden = true;
    return;
  }
  if (now >= dialogueUntil) $('driver-dialogue').hidden = true;
  for (let i = 0; i < opponents.length; i++) {
    const racer = opponents[i];
    const entry = passPositions[i];
    entry.slot = racer.slot;
    entry.distance = racer.distance;
    entry.active = racer.active;
  }
  const passes = detectPasses(passOrder, lap + progress, player.pos, passPositions, trackLength);
  if (passes.length) gameAudio?.cue('pass');
  if (!passes.length) return;
  const { overtook, retook } = passes[0];
  const driver = drivers[player.driver];
  const cue = overtook ? (retook && driver.retook ? 'retook' : 'overtook') : 'passed';
  speakDriverLine(cue, { cooldown: 4.5 });
}

function ensureAudio() {
  if (audio) {
    if (soundEnabled) gameAudio?.activate();
    else audio.resume();
    return;
  }
  gameAudio = new GameAudio();
  audio = gameAudio.context;
  gameAudio.volume('music', Number($('music-volume').value) / 100);
  gameAudio.volume('effects', Number($('effects-volume').value) / 100);
  gameAudio.setEnabled(soundEnabled);
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / audio.sampleRate;
    const chatter = .7 + .17 * Math.sin(t * Math.PI * 2 * 29)
      + .13 * Math.sin(t * Math.PI * 2 * 53);
    data[i] = (Math.random() * 2 - 1) * chatter;
  }
  const noise = audio.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;

  const rumble = audio.createBiquadFilter();
  rumble.type = 'lowpass';
  rumble.frequency.value = 900;
  scrapeFilter = audio.createBiquadFilter();
  scrapeFilter.type = 'bandpass';
  scrapeFilter.frequency.value = 1450;
  scrapeFilter.Q.value = 2.2;
  scrapeGain = audio.createGain();
  scrapeGain.gain.value = 0;
  noise.connect(rumble).connect(scrapeGain);
  noise.connect(scrapeFilter).connect(scrapeGain);
  scrapeGain.connect(gameAudio.effects);
  noise.start();
}

function updateScrapeAudio() {
  if (!scrapeGain) return;
  const slip = soundEnabled && state === 'racing' && $('pause-panel').hidden ? Math.abs(player.slip) : 0;
  const strength = T.MathUtils.smoothstep(slip, .9, 9);
  const time = audio.currentTime;
  scrapeGain.gain.setTargetAtTime(strength * .26, time, strength > 0 ? .025 : .075);
  scrapeFilter.frequency.setTargetAtTime(900 + strength * 1550, time, .045);
}
function beep(frequency = 500) {
  const cue = frequency <= 160 ? 'collision' : frequency === 450 ? 'countdown'
    : frequency === 850 ? 'start' : 'lap';
  gameAudio?.cue(cue);
}

$('sound').onclick = () => {
  soundEnabled = !soundEnabled;
  $('sound').textContent = '聲音 ' + (soundEnabled ? 'ON' : 'OFF');
  $('sound').setAttribute('aria-label', soundEnabled ? '關閉聲音' : '開啟聲音');
  if (soundEnabled) ensureAudio();
  gameAudio?.setEnabled(soundEnabled);
  if (!soundEnabled) stopVoice();
  if (!soundEnabled && scrapeGain) {
    scrapeGain.gain.cancelScheduledValues(audio.currentTime);
    scrapeGain.gain.value = 0;
  }
};
function unlockDefaultAudio(e) {
  if (!soundEnabled) return;
  if (e?.target instanceof Element && e.target.closest('#sound')) return;
  ensureAudio();
}
addEventListener('pointerdown', unlockDefaultAudio, { once: true });
addEventListener('keydown', unlockDefaultAudio, { once: true });
function saveAudioPrefs() {
  try {
    localStorage.setItem('chair-audio-prefs', JSON.stringify({
      music: Number($('music-volume').value),
      effects: Number($('effects-volume').value),
      voice: $('voice-enabled').checked,
    }));
  } catch {}
}
try {
  const saved = JSON.parse(localStorage.getItem('chair-audio-prefs') || 'null');
  if (saved && typeof saved === 'object') {
    for (const kind of ['music', 'effects']) {
      if (Number.isFinite(saved[kind])) {
        const clamped = T.MathUtils.clamp(Math.round(saved[kind]), 0, 100);
        $(kind + '-volume').value = String(clamped);
        $(kind + '-value').value = clamped + '%';
      }
    }
    if (typeof saved.voice === 'boolean') $('voice-enabled').checked = saved.voice;
  }
} catch {}

for (const kind of ['music', 'effects']) {
  $(kind + '-volume').oninput = event => {
    const value = Number(event.target.value);
    $(kind + '-value').value = value + '%';
    gameAudio?.volume(kind, value / 100);
    saveAudioPrefs();
  };
}
$('voice-enabled').onchange = () => {
  if (!$('voice-enabled').checked) stopVoice();
  saveAudioPrefs();
};
// Pooled skid strips and airborne dust avoid allocating geometry during a race.
const skidGeo=new T.PlaneGeometry(.065,.38);
const skidMat=new T.MeshBasicMaterial({color:'#30352c',transparent:true,opacity:.38,depthWrite:false});
const skids=Array.from({length:320},()=>{const m=mesh(skidGeo,skidMat,scene);m.rotation.x=-Math.PI/2;m.visible=false;return m;});
let skidIndex=0,skidClock=0;
const dustGeo=new T.SphereGeometry(.055,5,4);
const dust=Array.from({length:90},()=>{const m=mesh(dustGeo,new T.MeshBasicMaterial({color:'#d2c7aa',transparent:true,opacity:0,depthWrite:false}),scene);m.visible=false;return{m,life:0,v:new T.Vector3()};});
let dustIndex=0;
function clearEffects() {
  skidIndex = 0;
  skidClock = 0;
  dustIndex = 0;
  for (const m of skids) m.visible = false;
  for (const p of dust) { p.life = 0; p.m.visible = false; }
}
function effects(dt) {
  skidClock += dt;
  const slip = Math.abs(player.slip);
  if (slip > 1.4 && skidClock > .035) {
    const travelYaw = Math.atan2(player.vel.x, player.vel.z);
    const sin = Math.sin(player.yaw);
    const cos = Math.cos(player.yaw);
    const span = T.MathUtils.clamp(player.speed * skidClock * 1.22, .14, .78);
    skidClock = 0;
    for (const side of [-1, 1]) {
      const mark = skids[skidIndex++ % skids.length];
      mark.position.set(player.pos.x + cos * side * .31 - sin * .29,
        .027, player.pos.z - sin * side * .31 - cos * .29);
      mark.rotation.set(-Math.PI / 2, travelYaw, 0, 'YXZ');
      mark.scale.set(1 + slip * .06, span / .38, 1);
      mark.visible = true;
    }
    const dustParticle = dust[dustIndex++ % dust.length];
    dustParticle.m.position.set(player.pos.x - sin * .29, .09, player.pos.z - cos * .29);
    dustParticle.life = .6;
    dustParticle.v.set(-player.vel.x * .1 + (Math.random() - .5) * .6,
      .55 + slip * .05, -player.vel.z * .1 + (Math.random() - .5) * .6);
    dustParticle.m.visible = true;
  }
  for (const particle of dust) {
    if (particle.life <= 0) continue;
    particle.life -= dt;
    particle.m.position.addScaledVector(particle.v, dt);
    particle.m.scale.setScalar(1 + (1 - particle.life / .6) * 3);
    particle.m.material.opacity = Math.max(0, particle.life * .5);
    if (particle.life <= 0) particle.m.visible = false;
  }
}
function update(dt){
const isMobileAutoGas = () => matchMedia('(max-width: 800px)').matches;
const throttle = keys.has('KeyW') || keys.has('ArrowUp') || touchThrottle || (isMobileAutoGas() && !keys.has('KeyS') && !keys.has('ArrowDown') && !touchBrake);
 const brake = keys.has('KeyS') || keys.has('ArrowDown') || touchBrake;
 const keySteer = Number(keys.has('KeyA') || keys.has('ArrowLeft')) - Number(keys.has('KeyD') || keys.has('ArrowRight'));
 const steer = keySteer !== 0 ? keySteer : touchSteer;
 const stats = drivers[player.driver]?.stats || { maxSpeed: 14, accel: 1, driftCharge: 52, grip: 1, impact: 1 };
 shieldTimer = Math.max(0, shieldTimer - dt);
 milkTeaTimer = Math.max(0, milkTeaTimer - dt);
 if (autoBoostTimer > 0) {
   autoBoostTimer = Math.max(0, autoBoostTimer - dt);
   boost = Math.min(100, (autoBoostTimer / 1.8) * 100);
   if (autoBoostTimer === 0) autoBoostPower = 1;
 }
 spinTimer = Math.max(0, spinTimer - dt);
 shake = Math.max(0, shake - dt * 1.4);
 const invincible = shieldTimer > 0 || milkTeaTimer > 0;
 player.speed = player.vel.length();
 const motionYaw = Math.atan2(player.vel.x, player.vel.z);
 const slipAngle = Math.atan2(Math.sin(player.yaw - motionYaw), Math.cos(player.yaw - motionYaw));
 player.drift = spinTimer <= 0 && keys.has('KeyJ') && !brake && player.speed > 3
   && Math.abs(slipAngle) < Math.PI / 2
   && (steer !== 0 || (player.drift && Math.abs(slipAngle) > .12));
 // 跑跑卡丁車式甩尾集氣：放掉 J 立刻依目前氣量加速，滿氣放開再多 +10% 獎勵
 if (!keys.has('KeyJ') && boost >= 8 && autoBoostTimer <= 0 && !brake && spinTimer <= 0) {
   const full = boost >= 100;
   autoBoostPower = full ? 1.1 : 1.0;
   autoBoostTimer = 1.8 * (boost / 100) * autoBoostPower;
   score += full ? 300 : Math.round(boost * 2.2);
   gameAudio?.cue('miniTurbo');
   shake = Math.max(shake, full ? 0.18 : 0.1);
   itemSystem.burst(player.pos, full ? '#ffe066' : '#ff9f43', full ? 16 : 9);
   toast(full ? '⚡ 滿氣完美噴射 (+10%)！' : '🔥 甩尾噴射！', full ? 1.4 : 0.9);
   if (full) speakDriverLine('boost', { cooldown: 4.5 });
 }
 const turbo = spinTimer <= 0 && (milkTeaTimer > 0 || autoBoostTimer > 0);
 player.turbo = turbo;
 const onroad = nearTrack(player.pos);
 const off = onroad.d > 4.8;
 // Limit further rotation into the slide while still letting countersteer straighten the chair.
 const slideAngle = Math.abs(slipAngle);
 const turningIntoSlide = steer * slipAngle > 0;
 const turnLimit = player.drift && turningIntoSlide
   ? 1 - T.MathUtils.smoothstep(slideAngle, .32, .79) : 1;
 const turnSpeed = player.drift ? (turningIntoSlide ? 2.3 : 2.05) * turnLimit : 1.3;
 if (spinTimer <= 0) player.yaw += steer * turnSpeed * Math.min(player.speed / 3, 1) * dt;
 _forward.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
 const reversing = spinTimer <= 0 && brake && !throttle && player.vel.dot(_forward) <= .35;
 if (reversing) player.vel.addScaledVector(_forward, -dt * 12);
 else if (spinTimer <= 0 && !brake && (throttle || turbo)) {
   // Preserve momentum across the bend while the chair points into it.
   if (player.drift && player.speed > 1e-4) {
     _velNorm.copy(player.vel).divideScalar(player.speed);
     _thrust.copy(_forward).lerp(_velNorm, .55);
   } else {
     _thrust.copy(_forward);
   }
   const accel = milkTeaTimer > 0 ? 40 : turbo ? 34 * autoBoostPower : 13.2 * stats.accel;
   player.vel.addScaledVector(_thrust, dt * accel);
 }
 const speed = player.vel.length();
 if (speed > 0) {
   _lateral.copy(player.vel).addScaledVector(_forward, -player.vel.dot(_forward));
   // Larger angles get progressively more grip. Countersteer or neutral steering
   // also lets the chair settle quickly while J is still held.
   const driftGrip = turningIntoSlide ? 1.05 + T.MathUtils.smoothstep(slideAngle, .32, .79) * 2.6 : 3.7;
   const grip = (player.drift ? driftGrip : 10.5) * stats.grip;
   player.vel.addScaledVector(_lateral, Math.exp(-dt * grip) - 1);
   player.vel.multiplyScalar(Math.exp(-dt * (spinTimer > 0 ? 2.4 : brake ? 4.5 : off && !invincible ? 1.65 : .48)));
   const maxSpeed = milkTeaTimer > 0 ? 28 : turbo ? 25 * autoBoostPower : stats.maxSpeed;
   const curSpeed = player.vel.length();
   if (curSpeed > maxSpeed) {
     player.vel.setLength(turbo ? maxSpeed : Math.max(maxSpeed, curSpeed - dt * 12));
   }
 }
 player.pos.addScaledVector(player.vel,dt);player.hitCooldown=Math.max(0,player.hitCooldown-dt);
 const nearest = nearTrack(player.pos);
 if (nearest.d > 5.25) {
   _normal.copy(player.pos).sub(nearest.point).setY(0).normalize();
   player.pos.copy(nearest.point).addScaledVector(_normal, 5.2);
   const outwardSpeed = player.vel.dot(_normal);
   if (outwardSpeed > 0) {
     // Catch the chair at the curb without throwing it back across the road.
     player.vel.addScaledVector(_normal, -outwardSpeed);
     if (!invincible) player.vel.multiplyScalar(.87);
   }
   if (!invincible && player.hitCooldown === 0) {
     toast('椅腳磨到路邊啦！');
     beep(160);
     shake = Math.max(shake, 0.14);
     player.hitCooldown = 1.5;
     player.flip = .18;
   }
 }
 for (const o of obstacles) {
   if (o.flying) {
     o.timer -= dt;
     o.vel.y -= 18 * dt;
     o.mesh.position.addScaledVector(o.vel, dt);
     o.mesh.rotation.x += o.angVel.x * dt;
     o.mesh.rotation.z += o.angVel.z * dt;
     if (o.mesh.position.y < 0) {
       o.mesh.position.y = 0;
       o.vel.y = Math.abs(o.vel.y) * 0.35;
       o.vel.x *= 0.65;
       o.vel.z *= 0.65;
     }
     if (o.timer <= 0) {
       o.flying = false;
       o.mesh.position.copy(o.origin);
       o.mesh.rotation.set(0, 0, 0);
     }
     continue;
   }
   _delta.copy(player.pos).sub(o.origin);
   const d = _delta.length();
   if (d < o.radius + .35) {
     if (d > 1e-4) _delta.divideScalar(d);
     else _delta.set(1, 0, 0);
     o.flying = true;
     o.timer = 5;
     o.vel.set(-_delta.x * Math.max(7, player.speed * 0.9), 6.5 + Math.random() * 2, -_delta.z * Math.max(7, player.speed * 0.9));
     o.angVel.set((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 14);
     itemSystem.burst(o.origin, '#ff8844', 10);
     if (invincible) {
       score += 60;
       gameAudio?.cue('collision', .45);
       shake = Math.max(shake, 0.12);
     } else {
       player.pos.copy(o.origin).addScaledVector(_delta, o.radius + .36);
       player.vel.addScaledVector(_delta, 3 * stats.impact);
       player.vel.multiplyScalar(1 - 0.45 * stats.impact);
       if (player.hitCooldown === 0) {
         toast('三角錐表示：？？？');
         beep(130);
         shake = Math.max(shake, 0.24);
         speakDriverLine('hit', { cooldown: 4.5 });
         player.hitCooldown = 1;
         player.flip = .4 * stats.impact;
       }
     }
   }
 }
 // Road boost pads
 for (const bp of boostPads) {
   if (bp.cooldown > 0) { bp.cooldown = Math.max(0, bp.cooldown - dt); continue; }
   const dx = player.pos.x - bp.pos.x, dz = player.pos.z - bp.pos.z;
   if (dx * dx + dz * dz < bp.radius * bp.radius) {
     bp.cooldown = 1.4;
     autoBoostTimer = Math.max(autoBoostTimer, 0.95);
     boost = Math.max(boost, 52);
     score += 60;
     gameAudio?.cue('miniTurbo');
     shake = Math.max(shake, 0.14);
     itemSystem.burst(bp.pos, '#58f2ff', 10);
     toast('⚡ 加速帶衝刺！', 0.9);
   }
 }
 // Road puddles / oil slicks
 for (const pd of puddles) {
   if (pd.cooldown > 0) { pd.cooldown = Math.max(0, pd.cooldown - dt); continue; }
   const dx = player.pos.x - pd.pos.x, dz = player.pos.z - pd.pos.z;
   if (dx * dx + dz * dz < pd.radius * pd.radius) {
     pd.cooldown = 1.8;
     itemSystem.burst(pd.pos, '#8ad8ff', 10);
     if (!invincible) {
       const kickSide = Math.random() < 0.5 ? 1 : -1;
       player.vel.x += (-_forward.z * kickSide) * 3.8 * stats.impact;
       player.vel.z += (_forward.x * kickSide) * 3.8 * stats.impact;
       if (player.drift) {
         boost = Math.min(100, boost + 18);
         toast('💧 水窪甩尾秒集氣！+18%', 0.9);
       } else {
         toast('💧 壓到水窪打滑！', 0.9);
       }
     }
   }
 }
 for (const racer of opponents) {
   if (!racer.active || racer.distance >= 3) continue;
   _delta.copy(player.pos).sub(racer.root.position);
   const lenSq = _delta.lengthSq();
   if (lenSq < .75 ** 2) {
     if (invincible && racer.ai && racer.stun <= 0) {
       racer.stun = 1.5;
       racer.delay += 1.6;
       itemHits++;
       score += 150;
       gameAudio?.cue('hit');
       shake = Math.max(shake, 0.18);
       itemSystem.burst(racer.root.position, '#ffd978', 12);
       toast('🛡️ 撞飛對手！+150 PT');
       continue;
     }
     if (player.speed > 2) gameAudio?.cue('collision', .55);
     if (lenSq > 1e-6) _delta.divideScalar(Math.sqrt(lenSq));
     else _delta.set(1, 0, 0);
     player.pos.addScaledVector(_delta, .06);
     player.vel.addScaledVector(_delta, dt * 9);
   }
 }
 const difference=nearest.t-progress;if(Math.abs(difference)<.1||Math.abs(difference)>.85){if(nearest.t>.2&&nearest.t<.4&&checkpoint===0)checkpoint=1;if(nearest.t>.45&&nearest.t<.65&&checkpoint===1)checkpoint=2;if(nearest.t>.72&&nearest.t<.92&&checkpoint===2)checkpoint=3;if(progress>.9&&nearest.t<.1&&checkpoint===3){lap++;checkpoint=0;if(lap===2){finalLapUntil=now+2.6;$('final-lap-banner').hidden=false;gameAudio?.setPlaybackRate(1.12);toast('🔥 FINAL LAP！道具重生加倍！',2.2);}else{toast(lap<3?`第 ${lap+1} 圈，繼續蹬！`:'完賽！');}beep(800);if(lap===3)finish();}progress=nearest.t;}
 const lateralSpeed = player.vel.x * _forward.z - player.vel.z * _forward.x;
 // During grip recovery, retain a short tail for the skid marks and scrape.
 player.slip = player.drift || Math.abs(player.slip) > .9 ? lateralSpeed : 0;
 const slideAmount = T.MathUtils.clamp(-player.slip / 8, -1, 1);
 player.slide = T.MathUtils.lerp(player.slide, slideAmount, 1 - Math.exp(-dt * 10));
 if (player.drift && Math.abs(player.slip) > 1) {
   const wasFull = boost >= 100;
   autoBoostTimer = 0;
   autoBoostPower = 1;
   boost = Math.min(100, boost + dt * stats.driftCharge);
   if (!wasFull && boost >= 100) {
     gameAudio?.cue('pickup');
     itemSystem.burst(player.pos, '#ffe066', 12);
     toast('⚡ 集氣滿格！放開 J 享 +10% 噴射！', 1.2);
   }
   score += dt * player.speed * 8;
   driftSparkClock += dt;
   if (driftSparkClock > 0.09) {
     driftSparkClock = 0;
     itemSystem.burst(player.pos, boost >= 100 ? '#ffe066' : '#ff9f43', 2);
   }
 }
 shieldMesh.visible = shieldTimer > 0 && (shieldTimer > 1.5 || Math.floor(now * 10) % 2 === 0);
 if (shieldMesh.visible) {
   shieldMesh.rotation.y += dt * 3.5;
   const pulse = 1 + Math.sin(now * 8) * 0.04;
   shieldMesh.scale.setScalar(pulse);
 }
 player.root.position.copy(player.pos);player.root.rotation.y=player.yaw;player.flip*=Math.exp(-dt*5);
 player.visual.rotation.y = spinTimer > 0 ? spinTimer * Math.PI * 6 : 0;
 player.visual.rotation.z=player.slide*.23+Math.sin(elapsed*19)*Math.min(player.speed*.001, .02)+player.flip;player.visual.rotation.x=-Math.min(player.speed*.003,.04);animateRider(player,elapsed,throttle||turbo||reversing?player.speed:0,steer);animateVehicle(player,dt,player.speed,player.slide);effects(dt);elapsed=onlineRoom ? Math.max(0,(Date.now()-raceDeadline)/1000) : elapsed+dt;
}
function finish(){gameAudio?.setPlaybackRate(1);gameAudio?.cue('finish');stopVoice();state='finished';keys.clear();$('final-lap-banner').hidden=true;$('pause-panel').hidden=true;$('finish').hidden=false;$('result-time').textContent=formatTime(elapsed);speakDriverLine('finish', { force: true, showBanner: false });
  if (onlineRoom) { showOnlineResults(); return; }
let best=Infinity;try{best=Number(localStorage.getItem('chair-best'))||Infinity;if(elapsed<best)localStorage.setItem('chair-best',String(elapsed));}catch{}
const place = 1 + opponents.filter(racer => racer.distance > lap + progress).length;
const title = itemHits >= 3 ? '藍白拖狙擊王' : place === 1 && score >= 1500 ? '民生街椅神' : place === 1 ? '街頭冠軍' : score >= 1200 ? '甩尾藝術家' : '早安圖快遞員';
$('result-detail').textContent=`第 ${place} 名「${title}」· 得分 ${Math.floor(score).toLocaleString()} PT · 道具命中 ${itemHits} 次 · ${elapsed<best?'刷新個人最佳！':'個人最佳 '+formatTime(best)}`;}
function formatTime(t){const min=Math.floor(t/60),sec=Math.floor(t%60),cent=Math.floor((t%1)*100);return`${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}.${String(cent).padStart(2,'0')}`;}
let lastLapText='',lastRankText='',lastBoostStatus='',lastBoardKey='';
function updateLeaderboard() {
  if (!ui.leaderboard) return;
  const localSlot = onlineRoom?.slot ?? 0;
  const myDriver = playerName || drivers[player.driver || selectedDriver]?.name || '你';
  const rows = [
    {
      slot: localSlot,
      distance: lap + progress,
      name: myDriver,
      kind: 'me',
      tag: onlineRoom && onlineRoom.host === localSlot ? '你·房主' : '你',
    },
    ...opponents.map(r => {
      const isHuman = Boolean(onlineRoom && !r.ai);
      const driverName = drivers[r.driver]?.name || '車手';
      const name = isHuman ? (r.name || driverName) : `${driverName}-ai`;
      const isHost = Boolean(isHuman && onlineRoom.host === r.slot);
      return {
        slot: r.slot,
        distance: r.distance,
        name,
        kind: isHuman ? 'human' : 'ai',
        tag: isHost ? '房主' : isHuman ? '真人' : '',
      };
    }),
  ].sort((a, b) => b.distance - a.distance);

  const key = rows.map(r => `${r.slot}:${r.kind}:${r.name}:${r.tag}`).join('|');
  if (key === lastBoardKey) return;
  lastBoardKey = key;
  ui.leaderboard.replaceChildren(...rows.map((r, idx) => {
    const li = document.createElement('li');
    li.className = r.kind;
    const pos = document.createElement('span');
    pos.className = 'lb-pos';
    pos.textContent = String(idx + 1);
    const name = document.createElement('span');
    name.className = 'lb-name';
    name.textContent = r.name;
    li.append(pos, name);
    if (r.tag) {
      const tag = document.createElement('span');
      tag.className = 'lb-tag';
      tag.textContent = r.tag;
      li.append(tag);
    }
    return li;
  }));
}

function hud(force=false){
  if(!force&&state!=='racing'&&state!=='countdown'&&state!=='finished')return;
  ui.time.textContent=formatTime(elapsed);
  ui.speed.textContent=String(Math.round(player.speed*3.6)).padStart(2,'0');
  const lapText=String(Math.min(lap+1,3)).padStart(2,'0');
  if(lapText!==lastLapText){ui.lapNum.textContent=lapText;lastLapText=lapText;}
  ui.boost.style.width=boost+'%';
  ui.score.textContent=Math.floor(score)+' PT';
  const place = String(1 + opponents.filter(racer => racer.distance > lap + progress).length);
  if(place!==lastRankText){ui.rankNum.textContent=place;lastRankText=place;}
  updateLeaderboard();
  const boosting = state === 'racing' && player.turbo;
  const boostFull = state === 'racing' && !boosting && boost >= 100;
  const boostStatusText = milkTeaTimer > 0 ? '🧋 大冰奶無敵暴衝！' : boosting ? (autoBoostPower > 1 ? '⚡ 滿氣噴射 (+10%)！' : '🔥 甩尾噴射中！') : boostFull ? '⚡ 滿格！放開 J 享 +10% 加速' : boost >= 8 ? '放開 J 立即釋放加速' : '按住 J 甩尾集氣，放開加速';
  if(boostStatusText!==lastBoostStatus){ui.boostStatus.textContent=boostStatusText;lastBoostStatus=boostStatusText;}
  document.body.classList.toggle('boosting', boosting);
  document.body.classList.toggle('boost-full', boostFull);
  if (now > finalLapUntil) $('final-lap-banner').hidden = true;
  if(now>toastUntil)ui.toast.style.opacity=0;
  drawMap();
}
const mc=$('minimap').getContext('2d');
const mapBounds = samples.reduce((b, p) => ({
  minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x),
  minZ: Math.min(b.minZ, p.z), maxZ: Math.max(b.maxZ, p.z),
}), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
const mapScale = Math.min(204 / (mapBounds.maxX - mapBounds.minX), 134 / (mapBounds.maxZ - mapBounds.minZ));
const mapMidX = (mapBounds.minX + mapBounds.maxX) / 2;
const mapMidZ = (mapBounds.minZ + mapBounds.maxZ) / 2;
const mapSx = x => 120 + (x - mapMidX) * mapScale;
const mapSz = z => 85 + (z - mapMidZ) * mapScale;
const mapBg=document.createElement('canvas');mapBg.width=240;mapBg.height=170;
{
  const bg=mapBg.getContext('2d');
  bg.beginPath();
  samples.forEach((p,i)=>i?bg.lineTo(mapSx(p.x),mapSz(p.z)):bg.moveTo(mapSx(p.x),mapSz(p.z)));
  bg.strokeStyle='#14281f99';bg.lineWidth=14;bg.stroke();
  bg.strokeStyle='#efe8d077';bg.lineWidth=1;bg.stroke();
  const s0=trackFrame(0,-4.5).p,s1=trackFrame(0,4.5).p;
  bg.beginPath();bg.moveTo(mapSx(s0.x),mapSz(s0.z));bg.lineTo(mapSx(s1.x),mapSz(s1.z));
  bg.strokeStyle='#f5efe0';bg.lineWidth=3;bg.stroke();
}
function drawMap(){
  mc.clearRect(0,0,240,170);
  mc.drawImage(mapBg,0,0);
  for(const a of opponents){
    if(!a.root.visible)continue;
    const ox=mapSx(a.root.position.x),oz=mapSz(a.root.position.z);
    mc.fillStyle=a.color;
    mc.beginPath();mc.arc(ox,oz,a.ai?3.8:5,0,Math.PI*2);mc.fill();
    if(onlineRoom && !a.ai){
      mc.strokeStyle='#7ef5b4';mc.lineWidth=2;mc.stroke();
    }
  }
  const px=mapSx(player.pos.x),pz=mapSz(player.pos.z),sin=Math.sin(player.yaw),cos=Math.cos(player.yaw);
  mc.fillStyle='#edbe82';
  mc.beginPath();
  mc.moveTo(px+sin*7.5,pz+cos*7.5);
  mc.lineTo(px-sin*4.5-cos*4.5,pz-cos*4.5+sin*4.5);
  mc.lineTo(px-sin*4.5+cos*4.5,pz-cos*4.5-sin*4.5);
  mc.closePath();
  mc.fill();
}
const itemRacers = [
  { isPlayer: true, slot: 0, pos: player.pos, active: true, finished: false },
  ...opponents.map(racer => ({ isPlayer: false, racer, slot: 0, pos: racer.root.position, active: true, finished: false })),
];
const itemHooks = {
  onPickup(target) {
    if (target.isPlayer) {
      if (heldItem) return false;
      const place = 1 + opponents.filter(racer => racer.distance > lap + progress).length;
      heldItem = rollItem(place, slots.length);
      updateItemUI();
      gameAudio?.cue('pickup');
      toast(`${heldItem.icon} 獲得 ${heldItem.name}！按 SPACE 施放`);
      return true;
    }
    const r = target.racer;
    if (!r.ai || r.heldItem || elapsed < 4) return false;
    const roll = Math.random();
    r.heldItem = roll < 0.4 ? 'banana' : roll < 0.72 ? 'stinky-tofu' : 'slipper';
    r.itemTimer = 1.6 + Math.random() * 2.4;
    return true;
  },
  onHit(target, kind, ownerSlot) {
    const localSlot = onlineRoom?.slot ?? 0;
    const hitMsg = kind === 'slipper' ? '🩴 被藍白拖砸中啦！' : kind === 'boba' ? '⚫ 被巨型珍珠砸中啦！' : kind === 'stinky-tofu' ? '🦨 被臭豆腐燻暈啦！' : '🍌 踩到香蕉皮大打滑！';
    const scoreMsg = kind === 'slipper' ? '🩴 藍白拖精準命中！+250 PT' : kind === 'boba' ? '⚫ 巨型珍珠命中！+250 PT' : kind === 'stinky-tofu' ? '🦨 對手被臭豆腐燻暈！+250 PT' : '🍌 對手踩到香蕉皮！+250 PT';
    if (target.isPlayer) {
      if (shieldTimer > 0 || milkTeaTimer > 0) {
        gameAudio?.cue('shield');
        itemSystem.burst(player.pos, '#ffd978', 12);
        toast('🛡️ 金鐘罩擋下攻擊！');
        return;
      }
      spinTimer = 1.05;
      player.vel.multiplyScalar(0.35);
      shake = Math.max(shake, 0.35);
      gameAudio?.cue('hit');
      toast(hitMsg);
      speakDriverLine('hit', { cooldown: 3.5 });
      return;
    }
    const r = target.racer;
    if (!r.ai) return;
    r.stun = 1.8;
    r.delay += 2.2;
    gameAudio?.cue('hit');
    if (ownerSlot === localSlot) {
      itemHits++;
      score += 250;
      shake = Math.max(shake, 0.16);
      toast(scoreMsg);
    }
  },
};

const cameraTarget=new T.Vector3(),cameraPos=new T.Vector3();let last=performance.now()/1000;reset();
function frame(ms){requestAnimationFrame(frame);now=ms/1000;const dt=Math.min(now-last,.15);last=now;
 if(state==='racing'){
   for (const r of opponents) {
     if (r.stun > 0) r.stun = Math.max(0, r.stun - dt);
     if (r.ai && r.heldItem && r.distance < 3) {
       r.itemTimer -= dt;
       if (r.itemTimer <= 0) {
         const item = r.heldItem;
         r.heldItem = null;
         if (item === 'banana') itemSystem.spawnBanana(r.root.position, r.root.rotation.y, r.slot);
         else if (item === 'stinky-tofu') itemSystem.spawnStinkyCloud(r.root.position, r.root.rotation.y, r.slot);
         else if (item === 'slipper') itemSystem.spawnSlipper(r.root.position, r.root.rotation.y, r.slot, 24);
       }
     }
   }
   let remaining=dt;while(remaining>0&&state==='racing'){const step=Math.min(remaining,1/60);update(step);remaining-=step;}
 }
 if(state==='racing'||state==='countdown'||state==='finished'){
   const seconds=onlineRoom ? Math.max(0,(Date.now()-raceDeadline)/1000) : elapsed;
   moveOpponents(dt, seconds);
 }
 if(state==='racing'){
   itemRacers[0].slot = onlineRoom?.slot ?? 0;
   itemRacers[0].finished = lap >= 3;
   for (let i = 0; i < opponents.length; i++) {
     const r = opponents[i];
     const entry = itemRacers[i + 1];
     entry.slot = r.slot;
     entry.active = r.active;
     entry.finished = r.distance >= 3;
   }
   itemSystem.update(dt, now, itemRacers, itemHooks, lap === 2);
 }
 if(state==='countdown'){
   count=onlineRoom ? (raceDeadline-Date.now())/1000 : count-dt;
   const holdingW = keys.has('KeyW') || keys.has('ArrowUp') || touchThrottle;
   if (count > 0.85 && holdingW) earlyThrottle = true;
   if (!holdingW) earlyThrottle = false;
   const digit=Math.min(3,Math.ceil(count));
   $('countdown').textContent=digit>0?digit:'蹬！';
   if(digit!==lastCount){beep(digit>0?450:850);lastCount=digit;}
   if(count < (onlineRoom ? 0 : -.6)){
     if(onlineRoom && lastCount !== 0){beep(850);lastCount=0;}
     state='racing';$('countdown').hidden=true;
     if (holdingW && !earlyThrottle) {
       autoBoostTimer = 1.15;
       autoBoostPower = 1.08;
       boost = 64;
       score += 150;
       gameAudio?.cue('miniTurbo');
       shake = 0.16;
       itemSystem.burst(player.pos, '#ffe066', 14);
       toast('🚀 完美起步！+150 PT', 1.5);
     } else {
       toast('用腳蹬出你的傳說！');
     }
     speakDriverLine('start', { force: true, cooldown: 3.5 });
   }
 }
 if(state==='menu'||state==='loading'){const p=player.pos;const a=.15+Math.sin(now*.12)*.07;cameraPos.set(p.x+3.5+Math.sin(a),2.1,p.z+3.9);cameraTarget.copy(p).add(_camOffset.set(-1.5,.8,1.15));camera.position.lerp(cameraPos,1-Math.exp(-dt*3));camera.lookAt(cameraTarget);animateRider(player,0,0);}
 else{const heading=player.yaw;
 const angle=Math.atan2(player.vel.x,player.vel.z)-heading;
 const slipWeight=T.MathUtils.smoothstep(Math.abs(player.slip),1,9)*.72;
 const viewYaw=heading+Math.atan2(Math.sin(angle),Math.cos(angle))*slipWeight;
 _back.set(-Math.sin(viewYaw),0,-Math.cos(viewYaw));cameraPos.copy(player.pos).addScaledVector(_back,5.2+player.speed*.09);cameraPos.y=2.85;
 if (shake > 0) {
   cameraPos.x += (Math.random() - 0.5) * shake * 0.65;
   cameraPos.y += (Math.random() - 0.5) * shake * 0.45;
 }
 camera.position.lerp(cameraPos,1-Math.exp(-dt*4));cameraTarget.copy(player.pos).add(_camOffset.set(0,.95,0)).addScaledVector(_back,-1.6);camera.lookAt(cameraTarget);camera.fov=T.MathUtils.lerp(camera.fov,48+player.speed*.48+(state==='racing'&&player.turbo?8:0),dt*3);camera.updateProjectionMatrix();}
 gameAudio?.update(dt, {
   racing: state === 'racing',
   paused: state === 'paused' || !$('pause-panel').hidden,
   speed: player.speed,
   pedaling: keys.has('KeyW') || keys.has('ArrowUp') || touchThrottle || (matchMedia('(max-width: 800px)').matches && !touchBrake),
   boosting: state === 'racing' && player.turbo,
   speaking: Boolean(activeVoice || gameAudio?.speaking),
 });
 updatePassDialogue();updateScrapeAudio();sun.position.copy(player.pos).add(_sunOffset);sun.target.position.copy(player.pos);hud();renderer.render(scene,camera);
}
camera.position.copy(player.pos).add(new T.Vector3(4,2.1,4));requestAnimationFrame(frame);
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
// Read-only diagnostic state for reproducible local play checks.
window.__chairGame={snapshot:()=>({state,elapsed,lap,progress,checkpoint,boost,score,speed:player.speed,position:player.pos.toArray(),yaw:player.yaw,velocity:player.vel.toArray(),slip:player.slip,modelLoaded:!!player.pose,driver:player.driver,boosting:player.turbo,racers:opponents.map(({slot,ai,distance})=>({slot,ai,distance})),room:onlineRoom?.code,peers:onlineRoom?.players.map(p=>({slot:p.slot,pose:p.pose,finish:p.finish})),obstacles:obstacles.length}),renderer,scene,camera,route:samples.map(p=>p.toArray()),trackLength};
