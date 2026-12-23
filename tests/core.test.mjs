import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectPasses, driverId, driverRatings, drivers, defaultDriver } from '../src/drivers.js';
import { slots, gridPosition, aiProgress, aiFinishTime } from '../src/race-grid.js';
import { roomMiddleware } from '../src/room-server.js';

function vec(x, z) {
  return {
    x,
    z,
    distanceToSquared(other) {
      return (this.x - other.x) ** 2 + (this.z - other.z) ** 2;
    },
  };
}

describe('drivers', () => {
  it('validates driver IDs and falls back to default', () => {
    assert.equal(driverId('chuan-uncle'), 'chuan-uncle');
    assert.equal(driverId('unknown'), defaultDriver);
    assert.equal(driverId(null), defaultDriver);
    assert.equal(driverId('toString'), defaultDriver);
  });

  it('rates every driver from 1 to 5 in the same order as their stats', () => {
    const rating = (id, label) => driverRatings(id).find(entry => entry.label === label).value;
    for (const id of Object.keys(drivers)) {
      for (const { value } of driverRatings(id)) assert(Number.isInteger(value) && value >= 1 && value <= 5);
    }
    assert(rating('89-man', '極速') > rating('chuan-uncle', '極速'));
    assert(rating('89-woman', '集氣') > rating('89-man', '集氣'));
    // The uncle takes the least impact, so he must show the most toughness.
    assert(rating('chuan-uncle', '抗撞') > rating('89-man', '抗撞'));
    assert.deepEqual(driverRatings('unknown'), driverRatings(defaultDriver));
  });

  it('detects overtake, being passed, and retake near opponent', () => {
    const order = new Map();
    const trackLength = 200;
    const opp = [{ slot: 1, distance: 0.5, active: true, position: vec(0, 0) }];

    // Start behind opponent
    assert.deepEqual(detectPasses(order, 0.48, vec(0, -4), opp, trackLength), []);
    // Overtake opponent within 8m
    const overtook = detectPasses(order, 0.51, vec(0, 2), opp, trackLength);
    assert.equal(overtook.length, 1);
    assert.equal(overtook[0].overtook, true);
    assert.equal(overtook[0].retook, false);

    // Get passed by opponent
    const passed = detectPasses(order, 0.49, vec(0, -2), opp, trackLength);
    assert.equal(passed.length, 1);
    assert.equal(passed[0].overtook, false);

    // Retake opponent
    const retook = detectPasses(order, 0.51, vec(0, 2), opp, trackLength);
    assert.equal(retook.length, 1);
    assert.equal(retook[0].overtook, true);
    assert.equal(retook[0].retook, true);
  });
});

describe('race-grid', () => {
  it('computes monotonically increasing AI progress capped at 3 laps', () => {
    const length = 215;
    for (const slot of slots) {
      const p0 = aiProgress(slot, 0, length);
      const p1 = aiProgress(slot, 1, length);
      const p5 = aiProgress(slot, 5, length);
      assert.equal(p0, gridPosition(slot).start);
      assert(p1 > p0);
      assert(p5 > p1);
      const finishSec = aiFinishTime(slot, length) / 1000;
      assert.equal(aiProgress(slot, finishSec + 0.01, length), 3);
    }
  });
});

describe('room-server', () => {
  function createCaller() {
    const mw = roomMiddleware();
    return async function call(body, method = 'POST') {
      const payload = typeof body === 'string' ? body : JSON.stringify(body);
      const req = {
        url: '/api/room',
        method,
        socket: { localPort: 5173 },
        destroyed: false,
        destroy() { this.destroyed = true; },
        async *[Symbol.asyncIterator]() { yield Buffer.from(payload); },
      };
      let status = 0;
      let data = null;
      const res = {
        headersSent: false,
        writeHead(s) { status = s; this.headersSent = true; },
        end(d) { data = JSON.parse(d); },
      };
      await mw(req, res, () => { status = 404; });
      return { status, data, req };
    };
  }

  it('supports create, join, start, sync, lobby, and leave lifecycle', async () => {
    const call = createCaller();
    const host = await call({ action: 'create', driver: 'chuan-uncle', name: '  阿明老大  ' });
    assert.equal(host.status, 200);
    assert.equal(host.data.slot, 0);
    assert.equal(host.data.host, 0);
    assert.equal(host.data.players[0].name, '阿明老大');

    const guest = await call({ action: 'join', code: host.data.code, driver: '89-woman', name: '1234567890123456' });
    assert.equal(guest.status, 200);
    assert.equal(guest.data.slot, 1);
    assert.equal(guest.data.players.length, 2);
    assert.equal(guest.data.players[1].name, '123456789012');

    // Non-host cannot start
    const badStart = await call({ action: 'start', code: host.data.code, token: guest.data.token });
    assert.equal(badStart.status, 409);

    // Host starts race
    const started = await call({ action: 'start', code: host.data.code, token: host.data.token });
    assert.equal(started.status, 200);
    assert.equal(started.data.race, 1);
    assert(started.data.startAt > 0);

    // Host returns to lobby
    const lobby = await call({ action: 'lobby', code: host.data.code, token: host.data.token });
    assert.equal(lobby.status, 200);
    assert.equal(lobby.data.startAt, 0);

    // Leave cleans up member
    const left = await call({ action: 'leave', code: host.data.code, token: guest.data.token });
    assert.equal(left.status, 200);
  });

  it('rejects oversized payloads and destroys request stream', async () => {
    const call = createCaller();
    const res = await call('x'.repeat(5000));
    assert.equal(res.status, 413);
    assert.equal(res.req.destroyed, true);
  });
});
