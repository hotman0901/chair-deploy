export const drivers = {
  'chuan-uncle': {
    name: '川伯',
    icon: '👴',
    accent: '#2566b5',
    perk: '穩健抗撞 · 過彎超穩',
    stats: { maxSpeed: 13.7, accel: 1.02, driftCharge: 52, grip: 1.16, impact: 0.55 },
    start: '各位同學，安全帶繫好，出發囉！',
    overtook: '有沒有想偶～',
    passed: '你們會喜歡我的早安圖嗎？',
    boost: '老當益壯，衝啊！',
    hit: '哎唷喂，差點翻車！',
    finish: '各位辛苦了，早安順心！',
    voice: 'Grandpa', // Same system voice as the recorded lines, where the device has it.
    pitch: .84,
  },
  '89-man': {
    name: '8+9 男',
    icon: '🧢',
    accent: '#b5261e',
    perk: '極速最高 · 直線霸主',
    stats: { maxSpeed: 14.9, accel: 1.12, driftCharge: 48, grip: 0.96, impact: 1.0 },
    start: '別擋路喔，今天這條街我包了！',
    overtook: '椅子才塑膠啦！',
    passed: '你當我塑膠喔？',
    boost: '全油門啦，看我尾燈！',
    hit: '誰放的三角錐啦！',
    finish: '輕鬆啦，這條街我坐鎮！',
    voice: 'Reed', // Same system voice as the recorded lines, where the device has it.
    pitch: .88,
  },
  '89-woman': {
    name: '8+9 妹',
    icon: '🤳',
    accent: '#f0508f',
    perk: '甩尾集氣 +28% · 靈活切彎',
    stats: { maxSpeed: 14.0, accel: 1.05, driftCharge: 67, grip: 1.06, impact: 0.9 },
    start: '開拍囉，大家看鏡頭！',
    overtook: '哥～你退後一點，我要入鏡。',
    passed: '哥～～～你不是說要等我？',
    retook: '哥～剛剛那段刪掉，現在重拍。',
    boost: '濾鏡開起來，衝呀！',
    hit: '欸！不要弄壞我的妝啦！',
    finish: '完美收工，記得幫我按讚喔！',
    voice: 'Shelley', // Same system voice as the recorded lines, where the device has it.
    pitch: 1.16,
  },
};

export const defaultDriver = '89-man';

export function driverId(value) {
  return typeof value === 'string' && Object.hasOwn(drivers, value) ? value : defaultDriver;
}

// Display ranges span the roster with headroom, so the weakest driver still shows a bar.
const ratingRanges = [
  ['極速', 'maxSpeed', 13.4, 14.9],
  ['集氣', 'driftCharge', 42, 67],
  ['抓地', 'grip', .9, 1.16],
  ['抗撞', 'impact', 1.1, .55], // Lower impact means a sturdier chair.
];

export function driverRatings(id) {
  const { stats } = drivers[driverId(id)];
  return ratingRanges.map(([label, key, low, high]) => {
    const ratio = (stats[key] - low) / (high - low);
    return { label, value: Math.max(1, Math.min(5, Math.round(1 + ratio * 4))) };
  });
}

export function detectPasses(order, progress, position, opponents, trackLength) {
  const passes = [];
  for (const opponent of opponents) {
    const { slot, distance, active, position: otherPosition } = opponent;
    if (!active || distance >= 3) {
      order.delete(slot);
      continue;
    }
    const gap = (progress - distance) * trackLength;
    // Roughly a chair length of clearance avoids triggering on a side-by-side tie.
    if (Math.abs(gap) < .85) continue;
    const side = Math.sign(gap);
    const previous = order.get(slot);
    const overtook = side > 0;
    const near = Math.abs(gap) < 8 && position.distanceToSquared(otherPosition) < 64;
    if (previous && previous.side !== side && near) {
      passes.push({ overtook, retook: overtook && previous.lost, gap: Math.abs(gap) });
      order.set(slot, { side, lost: !overtook });
    } else {
      order.set(slot, { side, lost: previous?.lost ?? false });
    }
  }
  return passes.sort((a, b) => a.gap - b.gap);
}
