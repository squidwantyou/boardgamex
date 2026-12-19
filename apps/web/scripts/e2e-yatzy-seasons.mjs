/**
 * 骰戏：四季骰端到端检查（单人房，无需等其他人准备）。
 *
 *   BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
 *     node apps/web/scripts/e2e-yatzy-seasons.mjs
 */
import { io } from 'socket.io-client';

const ORIGIN = process.env.BGX_ORIGIN ?? 'http://127.0.0.1:8790';
const BASE_PATH = process.env.BGX_BASE_PATH ?? '';
const SOCKET_PATH = process.env.BGX_SOCKET_PATH ?? '/socket.io';
const BASE = `${ORIGIN}${BASE_PATH}`;
const SYMBOL_CATEGORIES = ['stars', 'crystals', 'steps', 'cards', 'transmute'];
const COMBO_CATEGORIES = ['triad', 'starCrystal', 'starCrystalCard', 'allPips', 'elementTide', 'tenElders', 'fifteenTruth'];
const SEASON_ELEMENTS = {
  winter: ['elementWater', 'elementAir', 'elementFire'],
  spring: ['elementEarth', 'elementWater', 'elementAir'],
  summer: ['elementFire', 'elementEarth', 'elementWater'],
  autumn: ['elementAir', 'elementFire', 'elementEarth'],
};
const MISSING_ELEMENT = {
  winter: 'elementEarth',
  spring: 'elementFire',
  summer: 'elementAir',
  autumn: 'elementWater',
};

let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  ${extra}` : ''}`);
  if (!ok) failures++;
}

async function api(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  const sid = setCookie.find((c) => c.startsWith('bgx_sid='))?.split(';')[0];
  return { data, sid };
}

function connect(cookie) {
  return new Promise((resolve, reject) => {
    const socket = io(ORIGIN, {
      path: SOCKET_PATH,
      transports: ['websocket'],
      extraHeaders: { Cookie: cookie },
      reconnection: false,
    });
    const timer = setTimeout(() => reject(new Error('socket connect timeout')), 10000);
    socket.once('connect', () => { clearTimeout(timer); resolve(socket); });
    socket.once('connect_error', (err) => { clearTimeout(timer); reject(err); });
  });
}

function waitFor(socket, event, predicate = () => true, label = event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting ${label}`)), 10000);
    const handler = (msg) => {
      if (!predicate(msg)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(msg);
    };
    socket.on(event, handler);
  });
}

let seq = 0;
let currentMatchId = '';
async function join(socket, matchId) {
  const snapshot = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting snapshot')), 10000);
    socket.once('snapshot', (message) => {
      clearTimeout(timer);
      resolve(message.view);
    });
    socket.emit('join', { t: 'join', matchId });
  });
  seq = snapshot.seq;
  return snapshot;
}

async function act(socket, matchId, action) {
  const update = waitFor(socket, 'update', (message) => message.view.seq >= seq + 1, action.type);
  socket.emit('action', {
    t: 'action',
    matchId,
    actionId: `e2e-yatzy-seasons-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    action,
  });
  const message = await update;
  seq = message.view.seq;
  return { ...message.view, events: message.events };
}

async function expectError(socket, action, code) {
  const error = waitFor(socket, 'error', (message) => message?.code === code, code);
  socket.emit('action', {
    t: 'action',
    matchId: currentMatchId,
    actionId: `e2e-yatzy-seasons-err-${Date.now()}`,
    action,
  });
  return error;
}

async function main() {
  const host = await api('/api/me');
  const match = (await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: {
      gameId: 'yatzy',
      visibility: 'private',
      options: { variant: 'seasons', opponents: '0' },
    },
  })).data.match;
  currentMatchId = match.id;
  await api(`/api/matches/${match.id}/start`, { method: 'POST', cookie: host.sid });

  const socket = await connect(host.sid);
  const started = await join(socket, match.id);
  const game = started.game;
  const player = game.players[0];
  check(
    '四季骰开局：随机季节、15 格、5 颗骰子、关闭 EX',
    ['winter', 'spring', 'summer', 'autumn'].includes(game.season) &&
      game.variant === 'seasons' &&
      game.maxRounds === 15 &&
      game.exDie === false &&
      player.supplyDie === null &&
      player.dice.length === 5,
  );

  const elements = SEASON_ELEMENTS[game.season];
  const missing = MISSING_ELEMENT[game.season];
  check('当季只开放 3 种元素', elements.length === 3 && !elements.includes(missing));
  check(
    '四季骰没有 EX 供应骰',
    (await expectError(socket, { type: 'swap', index: 0 }, 'ex_die_disabled')) !== undefined,
  );
  check(
    '拒绝当季不存在的元素格',
    (await expectError(socket, { type: 'score', category: missing }, 'category_unavailable')) !== undefined,
  );

  const categories = [...elements, ...SYMBOL_CATEGORIES, ...COMBO_CATEGORIES];
  let view = started;
  for (const category of categories) {
    view = await act(socket, match.id, { type: 'score', category });
  }
  const finalPlayer = view.game.players[0];
  const filled = Object.entries(finalPlayer.scores).filter(([, score]) => score !== null);
  check(
    '四季骰 15 格填满即终局',
    view.status === 'finished' &&
      view.game.finished === true &&
      view.game.maxRounds === 15 &&
      view.game.season === game.season &&
      filled.length === 15 &&
      elements.every((category) => finalPlayer.scores[category] !== null) &&
      !(missing in finalPlayer.scores),
  );
  check('终局后不再接受动作', (await expectError(socket, { type: 'score', category: 'stars' }, 'match_finished')) !== undefined);

  socket.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
