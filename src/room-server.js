import { randomInt, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';

import { slots } from './race-grid.js';
import { driverId } from './drivers.js';
const leaseMs = 20_000;
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function roomMiddleware() {
  const rooms = new Map();
  let lastSweep = 0;
  let cachedPort = 0;
  let cachedAddresses = [];
  let addressesCachedAt = 0;

  function getAddresses(port, now) {
    if (port === cachedPort && now - addressesCachedAt < 10_000) return cachedAddresses;
    cachedPort = port;
    addressesCachedAt = now;
    cachedAddresses = [...new Set(Object.values(networkInterfaces()).flat()
      .filter(net => net?.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.'))
      .map(net => `http://${net.address}:${port}`))];
    return cachedAddresses;
  }

  return async (req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/room') return next();
    const reply = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    if (req.method !== 'POST') return reply(405, { error: '請使用 POST。' });

    try {
      const chunks = [];
      let totalBytes = 0;
      for await (const chunk of req) {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        totalBytes += buf.length;
        if (totalBytes > 4096) {
          req.destroy();
          return reply(413, { error: '資料過長。' });
        }
        chunks.push(buf);
      }
      const { action, code, token, race, pose, driver, name } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const now = Date.now();
      if (now - lastSweep >= 1000) {
        lastSweep = now;
        for (const [key, room] of rooms) {
          for (const [id, member] of room.members) {
            if (now - member.seen > leaseMs) room.members.delete(id);
          }
          if (!room.members.size) rooms.delete(key);
        }
      }

      let room = rooms.get(code);
      let member = room?.members.get(token);
      if (action === 'create' || action === 'join') {
        if (action === 'create') {
          if (rooms.size >= 128) return reply(503, { error: '房間已滿，請稍後再試。' });
          let fresh;
          do {
            fresh = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('');
          } while (rooms.has(fresh));
          room = { code: fresh, members: new Map(), startAt: 0, race: 0 };
          rooms.set(fresh, room);
        }
        if (!room) return reply(404, { error: '找不到這個房間。' });
        if (room.startAt) return reply(409, { error: '這間房已開賽，請等房主回到房間。' });
        if (room.members.size >= slots.length) return reply(409, { error: '這間房已滿。' });
        const used = new Set([...room.members.values()].map(p => p.slot));
        const slot = slots.find(i => !used.has(i));
        member = { token: randomUUID(), slot, seen: now, pose: null, finish: null, driver: driverId(driver), name: cleanName(name) };
        room.members.set(member.token, member);
      } else {
        if (!member) return reply(404, { error: '已離開房間，請重新加入。' });
        if (action === 'leave') {
          room.members.delete(token);
          if (!room.members.size) rooms.delete(code);
          return reply(200, {});
        }
        const host = room.members.values().next().value === member;
        if (action === 'start') {
          if (!host || room.startAt) {
            return reply(409, { error: '只有房主可以開始尚未開賽的比賽。' });
          }
          member.driver = driverId(driver ?? member.driver);
          if (name !== undefined) member.name = cleanName(name);
          room.race++;
          room.startAt = now + 3500;
        } else if (action === 'lobby') {
          if (!host) return reply(403, { error: '只有房主可以重開房間。' });
          room.startAt = 0;
          for (const p of room.members.values()) {
            p.pose = null;
            p.finish = null;
          }
        } else if (action === 'sync') {
          if (!room.startAt && driver !== undefined) member.driver = driverId(driver);
          if (!room.startAt && name !== undefined) member.name = cleanName(name);
          if (room.startAt && now >= room.startAt && race === room.race && validPose(pose)) {
            member.pose = pose;
            if (pose[5] === 3 && member.finish === null) member.finish = now - room.startAt;
          }
        } else {
          return reply(400, { error: '無法辨識這個操作。' });
        }
        member.seen = now;
      }

      const addresses = getAddresses(req.socket.localPort, now);
      reply(200, {
        code: room.code,
        slot: member.slot,
        token: member.token,
        host: room.members.values().next().value.slot,
        startAt: room.startAt,
        race: room.race,
        now,
        addresses,
        players: [...room.members.values()].map(({ slot, pose, finish, driver, name }) => ({ slot, pose, finish, driver, name })),
      });
    } catch {
      if (!res.headersSent) reply(400, { error: '連線資料格式有誤。' });
    }
  };
}

function cleanName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12);
}

function validPose(pose) {
  return Array.isArray(pose) && pose.length === 7 && pose.every(Number.isFinite)
    && Math.abs(pose[0]) <= 120 && Math.abs(pose[1]) <= 95
    && pose[3] >= 0 && pose[3] <= 30 && Math.abs(pose[4]) <= 2
    && Number.isInteger(pose[5]) && pose[5] >= 0 && pose[5] <= 3
    && pose[6] >= 0 && pose[6] < 1;
}
