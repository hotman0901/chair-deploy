import { Peer } from 'peerjs';
import { slots } from './race-grid.js';
import { driverId } from './drivers.js';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const PREFIX = 'chairclub-room-';

function cleanName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12);
}

function randomCode() {
  let out = '';
  for (let i = 0; i < 5; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return out;
}

function validPose(pose) {
  return Array.isArray(pose) && pose.length === 7 && pose.every(Number.isFinite)
    && Math.abs(pose[0]) <= 120 && Math.abs(pose[1]) <= 95
    && pose[3] >= 0 && pose[3] <= 35 && Math.abs(pose[4]) <= 2
    && Number.isInteger(pose[5]) && pose[5] >= 0 && pose[5] <= 3
    && pose[6] >= 0 && pose[6] < 1;
}

export class P2PRoom {
  constructor({ onUpdate, onDisconnect }) {
    this.onUpdate = onUpdate;
    this.onDisconnect = onDisconnect;
    this.peer = null;
    this.isHost = false;
    this.code = '';
    this.token = '';
    this.slot = 0;
    this.race = 0;
    this.startAt = 0;
    this.members = new Map(); // host only: token -> { token, slot, driver, name, pose, finish, conn }
    this.hostConn = null;     // guest only
    this.lastBroadcast = 0;
  }

  _snapshotFor(member) {
    return {
      code: this.code,
      slot: member.slot,
      token: member.token,
      host: 0,
      startAt: this.startAt,
      race: this.race,
      now: Date.now(),
      addresses: [],
      p2p: true,
      players: [...this.members.values()].map(({ slot, pose, finish, driver, name }) => ({
        slot, pose, finish, driver, name,
      })),
    };
  }

  _broadcast() {
    if (!this.isHost) return;
    this.lastBroadcast = Date.now();
    const hostMember = this.members.get(this.token);
    if (hostMember) this.onUpdate(this._snapshotFor(hostMember));
    for (const member of this.members.values()) {
      if (member.conn && member.conn.open) {
        try {
          member.conn.send({ type: 'state', data: this._snapshotFor(member) });
        } catch {}
      }
    }
  }

  async create({ driver, name }) {
    this.leave();
    this.isHost = true;
    this.code = randomCode();
    this.token = crypto.randomUUID?.() || String(Math.random()).slice(2);
    this.slot = 0;
    this.race = 0;
    this.startAt = 0;
    this.members.clear();
    this.members.set(this.token, {
      token: this.token,
      slot: 0,
      driver: driverId(driver),
      name: cleanName(name),
      pose: null,
      finish: null,
      conn: null,
    });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('連線至 P2P 伺服器逾時，請稍後再試。')), 9000);
      const peer = new Peer(PREFIX + this.code);
      this.peer = peer;
      peer.once('open', () => {
        clearTimeout(timer);
        resolve();
      });
      peer.once('error', err => {
        clearTimeout(timer);
        reject(new Error(err?.type === 'unavailable-id' ? '房間碼重複，請再按一次建立房間。' : '無法建立 P2P 房間，請檢查網路。'));
      });
      peer.on('connection', conn => this._attachGuest(conn));
    });

    const snap = this._snapshotFor(this.members.get(this.token));
    return snap;
  }

  _attachGuest(conn) {
    let guestToken = null;
    conn.on('data', msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'join') {
        if (this.startAt) {
          conn.send({ type: 'error', message: '這間房已開賽，請等房主回到房間。' });
          setTimeout(() => conn.close(), 120);
          return;
        }
        if (this.members.size >= slots.length) {
          conn.send({ type: 'error', message: '這間房已滿。' });
          setTimeout(() => conn.close(), 120);
          return;
        }
        const used = new Set([...this.members.values()].map(m => m.slot));
        const slot = slots.find(i => !used.has(i));
        guestToken = crypto.randomUUID?.() || String(Math.random()).slice(2);
        const member = {
          token: guestToken,
          slot,
          driver: driverId(msg.driver),
          name: cleanName(msg.name),
          pose: null,
          finish: null,
          conn,
        };
        this.members.set(guestToken, member);
        this._broadcast();
      } else if (msg.type === 'sync' && guestToken) {
        const member = this.members.get(guestToken);
        if (!member) return;
        const now = Date.now();
        if (!this.startAt) {
          if (msg.driver !== undefined) member.driver = driverId(msg.driver);
          if (msg.name !== undefined) member.name = cleanName(msg.name);
        }
        if (this.startAt && now >= this.startAt && msg.race === this.race && validPose(msg.pose)) {
          member.pose = msg.pose;
          if (msg.pose[5] === 3 && member.finish === null) member.finish = now - this.startAt;
        }
        if (now - this.lastBroadcast >= 55) this._broadcast();
      } else if (msg.type === 'leave' && guestToken) {
        this.members.delete(guestToken);
        guestToken = null;
        this._broadcast();
      }
    });
    const drop = () => {
      if (guestToken && this.members.has(guestToken)) {
        this.members.delete(guestToken);
        guestToken = null;
        this._broadcast();
      }
    };
    conn.on('close', drop);
    conn.on('error', drop);
  }

  async join({ code, driver, name }) {
    this.leave();
    this.isHost = false;
    this.code = code.toUpperCase();

    return await new Promise((resolve, reject) => {
      let settled = false;
      const fail = text => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.leave();
        reject(new Error(text));
      };
      const timer = setTimeout(() => fail('找不到這個 P2P 房間，請確認房間碼或房主是否在線。'), 9000);
      const peer = new Peer();
      this.peer = peer;
      peer.once('error', () => fail('找不到這個 P2P 房間，請確認房間碼。'));
      peer.once('open', () => {
        const conn = peer.connect(PREFIX + this.code, { reliable: true });
        this.hostConn = conn;
        conn.once('open', () => {
          conn.send({ type: 'join', driver: driverId(driver), name: cleanName(name) });
        });
        conn.on('data', msg => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'error') {
            fail(msg.message || '無法加入房間。');
            return;
          }
          if (msg.type === 'state' && msg.data) {
            this.token = msg.data.token;
            this.slot = msg.data.slot;
            this.race = msg.data.race;
            this.startAt = msg.data.startAt;
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(msg.data);
            } else {
              this.onUpdate(msg.data);
            }
          }
        });
        conn.on('close', () => {
          if (!settled) fail('房主已關閉連線。');
          else this.onDisconnect('與房主斷線，請重新加入。');
        });
        conn.on('error', () => {
          if (!settled) fail('連線到房主失敗。');
          else this.onDisconnect('與房主斷線，請重新加入。');
        });
      });
    });
  }

  start({ driver, name }) {
    if (!this.isHost) throw new Error('只有房主可以開始比賽。');
    const host = this.members.get(this.token);
    if (host) {
      host.driver = driverId(driver ?? host.driver);
      if (name !== undefined) host.name = cleanName(name);
    }
    this.race++;
    this.startAt = Date.now() + 3500;
    this._broadcast();
    return this._snapshotFor(host);
  }

  lobby() {
    if (!this.isHost) throw new Error('只有房主可以重開房間。');
    this.startAt = 0;
    for (const m of this.members.values()) {
      m.pose = null;
      m.finish = null;
    }
    this._broadcast();
    return this._snapshotFor(this.members.get(this.token));
  }

  sync({ pose, driver, name, race }) {
    if (this.isHost) {
      const host = this.members.get(this.token);
      if (!host) return null;
      const now = Date.now();
      if (!this.startAt) {
        if (driver !== undefined) host.driver = driverId(driver);
        if (name !== undefined) host.name = cleanName(name);
      }
      if (this.startAt && now >= this.startAt && race === this.race && validPose(pose)) {
        host.pose = pose;
        if (pose[5] === 3 && host.finish === null) host.finish = now - this.startAt;
      }
      this._broadcast();
      return this._snapshotFor(host);
    }
    if (this.hostConn?.open) {
      try {
        this.hostConn.send({ type: 'sync', pose, driver, name, race: this.race });
      } catch {}
    }
    return null;
  }

  leave() {
    if (!this.isHost && this.hostConn?.open) {
      try { this.hostConn.send({ type: 'leave' }); } catch {}
    }
    if (this.isHost) {
      for (const m of this.members.values()) {
        try { m.conn?.close(); } catch {}
      }
      this.members.clear();
    }
    try { this.hostConn?.close(); } catch {}
    try { this.peer?.destroy(); } catch {}
    this.hostConn = null;
    this.peer = null;
    this.isHost = false;
    this.code = '';
    this.token = '';
    this.startAt = 0;
  }
}
