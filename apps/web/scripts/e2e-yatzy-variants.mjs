/**
 * 骰戏：北美 Yahtzee 计分表 + EX 骰端到端检查（单人房，无需等其他人准备）。
 *
 *   BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
 *     node apps/web/scripts/e2e-yatzy-variants.mjs
 */
import { io } from 'socket.io-client';

const ORIGIN = process.env.BGX_ORIGIN ?? 'http://127.0.0.1:8790';
const BASE_PATH = process.env.BGX_BASE_PATH ?? '';
const SOCKET_PATH = process.env.BGX_SOCKET_PATH ?? '/socket.io';
const BASE = `${ORIGIN}${BASE_PATH}`;
const AMERICAN_CATEGORIES = [
  'ones', 'twos', 'threes', 'fours', 'fives', 'sixes',
  'threeOfAKind', 'fourOfAKind', 'fullHouse',
  'smallStraight', 'largeStraight', 'yatzy', 'chance',
];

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
async function join(socket, matchId) {
  const snapshot = (await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting snapshot')), 10000);
    socket.once('snapshot', (message) => {
      clearTimeout(timer);
      resolve(message.view);
    });
    socket.emit('join', { t: 'join', matchId });
  }));
  seq = snapshot.seq;
  return snapshot;
}

async function act(socket, matchId, action) {
  const update = waitFor(socket, 'update', (message) => message.view.seq >= seq + 1, action.type);
  const actionId = `e2e-yatzy-variants-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  socket.emit('action', { t: 'action', matchId, actionId, action });
  const message = await update;
  seq = message.view.seq;
  return { ...message.view, events: message.events };
}

async function expectError(socket, action, code) {
  const error = waitFor(socket, 'error', (message) => message?.code === code, code);
  socket.emit('action', {
    t: 'action',
    matchId: currentMatchId,
    actionId: `e2e-yatzy-variants-err-${Date.now()}`,
    action,
  });
  return error;
}

let currentMatchId = '';

async function main() {
  const host = await api('/api/me');
  const match = (await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: {
      gameId: 'yatzy',
      visibility: 'private',
      options: { variant: 'american', exDie: '1', opponents: '0' },
    },
  })).data.match;
  currentMatchId = match.id;
  await api(`/api/matches/${match.id}/start`, { method: 'POST', cookie: host.sid });

  const socket = await connect(host.sid);
  const started = await join(socket, match.id);
  const player = started.game.players[0];
  check(
    '北美 + EX 开局：13 回合、供应骰有效',
    started.game.variant === 'american' &&
      started.game.exDie === true &&
      started.game.maxRounds === 13 &&
      player.supplyDie >= 1 &&
      player.supplyDie <= 6 &&
      player.dice.length === 5,
  );

  await expectError(socket, { type: 'score', category: 'onePair' }, 'category_unavailable');
  check('北美计分表拒绝斯堪的纳维亚的一对格', true);

  const before = started.game.players[0];
  const beforeSeq = seq;
  const swapped = await act(socket, match.id, { type: 'swap', index: 0 });
  const after = swapped.game.players[0];
  check(
    'EX 置换不消耗掷骰次数，供应骰与手上骰互换',
    swapped.game.players[0].rollsUsed === before.rollsUsed &&
      after.dice[0] === before.supplyDie &&
      after.supplyDie === before.dice[0] &&
      after.held[0] === false &&
      swapped.events.some((event) => event.type === 'swapped') &&
      swapped.seq > beforeSeq,
  );

  let view = await act(socket, match.id, { type: 'score', category: 'ones' });
  check(
    '填分进入下一轮，EX 供应骰跨轮保留',
    view.game.round === 2 &&
      view.game.players[0].supplyDie === after.supplyDie &&
      view.game.players[0].dice.length === 5 &&
      view.game.players[0].scores.ones !== null,
  );

  const remaining = AMERICAN_CATEGORIES.filter((category) => category !== 'ones');
  for (const category of remaining) {
    view = await act(socket, match.id, { type: 'score', category });
  }
  const finalPlayer = view.game.players[0];
  check(
    '北美十三格填满即终局，不含一对/两对',
    view.status === 'finished' &&
      view.game.finished === true &&
      view.game.maxRounds === 13 &&
      AMERICAN_CATEGORIES.every((category) => finalPlayer.scores[category] !== null) &&
      finalPlayer.scores.onePair === null &&
      finalPlayer.scores.twoPairs === null,
  );

  await expectError(socket, { type: 'score', category: 'chance' }, 'match_finished');
  check('终局后不再接受动作', true);

  socket.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
