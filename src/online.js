import { slots } from './race-grid.js';
import { driverId, drivers } from './drivers.js';
import { P2PRoom } from './p2p-room.js';

const get = id => document.getElementById(id);
const panel = get('online-panel');
const input = get('room-code');
const message = get('room-message');
function say(text, kind = 'info') {
  message.textContent = text;
  message.dataset.kind = kind;
}
let room = null;
let busy = false;
let offset = 0;

async function request(action, payload = {}, keepalive = false) {
  const sentAt = Date.now();
  const response = await fetch('/api/room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
    keepalive,
    signal: AbortSignal.timeout(4500),
  });
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw Object.assign(
      new Error(response.status === 404 ? '此部署未啟用多人房間伺服器，僅支援單人模式。' : '房間伺服器回應異常，請稍後再試。'),
      { status: response.status || 502 },
    );
  }
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  if (data.now) offset = data.now - (sentAt + Date.now()) / 2;
  return data;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {}
  area.remove();
  return ok;
}

function pickBestAddress(addresses) {
  if (!addresses?.length) return null;
  return addresses.find(u => u.includes('//192.168.'))
    || addresses.find(u => u.includes('//10.'))
    || addresses.find(u => /\/\/172\.(1[6-9]|2\d|3[01])\./.test(u))
    || addresses[0];
}

export function initOnline(game) {
  const roomButtons = [...panel.querySelectorAll('[data-room-action]')];
  let lastContact = 0;
  let mode = 'http'; // 'http' (本機/區網伺服器) or 'p2p' (純前端 WebRTC)
  const p2p = new P2PRoom({
    onUpdate(data) {
      if (mode === 'p2p') receive(data);
    },
    onDisconnect(reason) {
      if (mode !== 'p2p' || !room) return;
      leave(false);
      say(reason, 'error');
    },
  });
  const credentials = () => ({ code: room?.code, token: room?.token, race: room?.race });
  const invite = (base = location.origin) => {
    const url = new URL(location.pathname, base);
    url.searchParams.set('room', room.code);
    return url.href;
  };

  let membersKey = '';
  function renderMembers(players, slot, host) {
    const key = JSON.stringify([slot, host, players.map(p => [p.slot, p.name, p.driver])]);
    if (key === membersKey) return; // The room polls constantly; only redraw on a real change.
    membersKey = key;
    const rows = players.map(player => {
      const driver = drivers[driverId(player.driver)];
      const tags = [player.slot === slot && '你', player.slot === host && '房主'].filter(Boolean);
      return { icon: driver.icon, name: player.name || driver.name, detail: player.name ? driver.name : '', tags };
    });
    while (rows.length < slots.length) rows.push({ icon: '🤖', name: 'AI 補位', detail: '', tags: [], ai: true });
    get('room-members').replaceChildren(...rows.map(row => {
      const item = document.createElement('li');
      item.classList.toggle('ai', Boolean(row.ai));
      const part = (className, text) => {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text;
        item.append(span);
      };
      part('member-icon', row.icon);
      part('member-name', row.name);
      if (row.detail) part('member-driver', row.detail);
      row.tags.forEach(tag => part('tag', tag));
      return item;
    }));
  }

  function render() {
    get('room-setup').hidden = Boolean(room);
    get('room-lobby').hidden = !room;
    if (!room) return;
    const { code, players, slot, host, startAt } = room;
    get('room-display').textContent = code;
    renderMembers(players, slot, host);
    get('room-start').hidden = slot !== host;
    get('room-start').disabled = busy || !!startAt;
    const aiCount = slots.length - players.length;
    const modeTag = room.p2p ? 'P2P 跨網 · ' : '';
    const lineup = aiCount ? `${modeTag}${players.length} 位真人 · 開賽時補 ${aiCount} 位 AI` : `${modeTag}5 位真人已到齊`;
    get('room-hint').textContent = slot === host ? lineup : `${lineup} · 等待房主開賽`;
    const links = ['localhost', '127.0.0.1'].includes(location.hostname) ? room.addresses : [];
    const list = get('room-lan');
    list.replaceChildren(...links.map(base => {
      const url = invite(base);
      const link = document.createElement('a');
      link.href = url;
      link.textContent = url;
      link.onclick = async event => {
        event.preventDefault();
        const ok = await copyText(url);
        say(ok ? `已複製邀請連結：${url}` : `請手動複製：${url}`);
      };
      return link;
    }));
    list.hidden = !links.length;
  }

  function receive(data) {
    const prior = room;
    if (prior?.token === data.token && data.now < prior.now) return;
    room = data;
    lastContact = Date.now();
    game.update(room, Date.now() + offset);
    if (room.startAt) {
      panel.hidden = true;
    } else {
      if (prior?.startAt) game.exit();
      panel.hidden = false;
    }
    render();
    if (!prior && !room.startAt) get('room-copy').focus({ preventScroll: true });
  }

  async function act(action, payload) {
    if (busy) return;
    busy = true;
    roomButtons.forEach(button => { button.disabled = true; });
    say('');
    try {
      const fullPayload = { ...payload, driver: game.driver(), name: game.name() };
      if (action === 'create' || action === 'join') {
        try {
          const data = await request(action, fullPayload);
          mode = 'http';
          receive(data);
        } catch (err) {
          // 靜態部署（如 GitHub Pages）沒有 /api/room，自動切換為純前端 WebRTC P2P
          const fallbackToP2P = !err.status || err.status === 404 || err.status === 405 || err.status === 502;
          if (!fallbackToP2P) throw err;
          say(action === 'create' ? '正在建立 P2P 跨網房間…' : '正在連線至 P2P 房間…');
          mode = 'p2p';
          const data = action === 'create'
            ? await p2p.create(fullPayload)
            : await p2p.join(fullPayload);
          say('');
          receive(data);
        }
      } else if (mode === 'p2p') {
        const data = action === 'start' ? p2p.start(fullPayload) : p2p.lobby();
        receive(data);
      } else {
        receive(await request(action, fullPayload));
      }
    } catch (error) {
      say(error.message || '連不到房間伺服器，請確認網址和網路。', 'error');
      if (action === 'lobby') {
        await leave(false);
        panel.hidden = false;
      }
    } finally {
      busy = false;
      roomButtons.forEach(button => { button.disabled = false; });
      render();
    }
  }

  async function leave(hide = true) {
    const payload = credentials();
    const prevMode = mode;
    room = null;
    if (prevMode === 'p2p') p2p.leave();
    if (payload.token) game.exit();
    panel.hidden = hide;
    render();
    if (prevMode === 'http' && payload.token) await request('leave', payload, true).catch(() => {});
  }

  get('online').onclick = () => { panel.hidden = false; say(''); };
  get('room-close').onclick = () => leave();
  get('room-create').onclick = () => act('create');
  get('room-join').onsubmit = event => {
    event.preventDefault();
    act('join', { code: input.value.trim().toUpperCase() });
  };
  get('room-start').onclick = () => act('start', credentials());
  let copyResetTimer = 0;
  get('room-copy').onclick = async () => {
    if (!room) return;
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    const bestLan = local ? pickBestAddress(room.addresses) : null;
    const url = invite(bestLan || location.origin);
    const ok = await copyText(url);
    if (ok) {
      say(`已複製邀請連結：${url}`);
      const btn = get('room-copy');
      btn.textContent = '已複製 ✓';
      clearTimeout(copyResetTimer);
      copyResetTimer = setTimeout(() => { btn.textContent = '複製邀請連結'; }, 1600);
    } else {
      say(`無法自動複製，請手動複製：${url}`, 'error');
    }
  };

  async function poll() {
    if (room && !busy) {
      const payload = credentials();
      if (mode === 'p2p') {
        p2p.sync({ ...payload, pose: game.pose(), driver: game.driver(), name: game.name() });
      } else {
        try {
          const data = await request('sync', { ...payload, pose: game.pose(), driver: game.driver(), name: game.name() });
          if (room?.token === payload.token && !busy) receive(data);
        } catch (error) {
          if (room?.token === payload.token && (error.status === 404 || Date.now() - lastContact > 9000)) {
            await leave(false);
            say('與房間斷線，請重新加入。', 'error');
          }
        }
      }
    }
    setTimeout(poll, room?.startAt ? 85 : 400);
  }
  poll();
  addEventListener('pagehide', () => {
    if (!room) return;
    if (mode === 'p2p') p2p.leave();
    else request('leave', credentials(), true).catch(() => {});
  });

  const code = new URLSearchParams(location.search).get('room');
  if (code && /^[a-z0-9]{5}$/i.test(code)) {
    input.value = code.toUpperCase();
    panel.hidden = false;
  }

  return { leave, lobby: () => act('lobby', credentials()) };
}
