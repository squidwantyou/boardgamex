/**
 * 骰戏（Yatzy）/ 单人模式端到端测试。
 * 本地：BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io node apps/web/scripts/e2e-yatzy.mjs
 */
import { io } from 'socket.io-client';

const ORIGIN = process.env.BGX_ORIGIN ?? 'http://127.0.0.1:8790';
const BASE_PATH = process.env.BGX_BASE_PATH ?? '';
const SOCKET_PATH = process.env.BGX_SOCKET_PATH ?? '/socket.io';
const BASE = `${ORIGIN}${BASE_PATH}`;

const CATEGORIES = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
  'onePair',
  'twoPairs',
  'threeOfAKind',
  'fourOfAKind',
  'smallStraight',
  'largeStraight',
  'fullHouse',
  'chance',
  'yatzy',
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
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitFor(socket, event, predicate = () => true, label = event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting ${label}`)), 8000);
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

async function joinRoom(socket, matchId) {
  const snapshotPromise = waitFor(socket, 'snapshot', (m) => m?.view?.matchId === matchId);
  socket.emit('join', { t: 'join', matchId });
  const snapshot = (await snapshotPromise).view;
  seq = Math.max(seq, snapshot.seq);
  return snapshot;
}

async function act(socket, matchId, action) {
  const expected = seq + 1;
  const updatePromise = waitFor(socket, 'update', (m) => m?.view?.seq >= expected, action.type);
  const actionId = `e2e-yatzy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  socket.emit('action', { t: 'action', matchId, actionId, action });
  return (await updatePromise).view;
}

async function main() {
  const games = (await api('/api/games')).data.games;
  const yatzy = games.find((g) => g.id === 'yatzy');
  check(
    'games 列表包含单人骰戏',
    !!yatzy && yatzy.name === '骰戏' && yatzy.minPlayers === 1 && yatzy.maxPlayers === 1,
  );

  const host = await api('/api/me');
  check('游客 session 建立', !!host.sid);

  const created = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'yatzy', visibility: 'public' },
  });
  const matchId = created.data.match.id;
  check(
    '公开单人房创建为 public，1/1 人，等待开始',
    created.data.match.solo === true &&
      created.data.match.visibility === 'public' &&
      created.data.match.playerCount === 1 &&
      created.data.match.status === 'waiting',
  );

  const listed = (await api('/api/matches?status=all')).data.matches;
  check('公开单人房出现在大厅', listed.some((m) => m.id === matchId));

  const guest = await api('/api/me');
  const guestSocket = await connect(guest.sid);
  const guestWaiting = await joinRoom(guestSocket, matchId);
  check(
    '旁观者可以进入公开单人房等待页',
    guestWaiting.you.spectator === true && guestWaiting.game === null,
  );

  const guestStarted = waitFor(
    guestSocket,
    'update',
    (m) => m?.view?.matchId === matchId && m.view.status === 'active',
    'guest started',
  );
  await api(`/api/matches/${matchId}/start`, { method: 'POST', cookie: host.sid });
  await guestStarted;
  const guestActive = await joinRoom(guestSocket, matchId);
  check(
    '开局后旁观者能收到 active 快照并看到棋盘',
    guestActive.you.spectator === true &&
      guestActive.status === 'active' &&
      guestActive.currentSeat === 0 &&
      guestActive.game.round === 1,
  );

  const started = (await api(`/api/matches/${matchId}`, { cookie: host.sid })).data.match;
  check(
    '房主开始后 active',
    started.status === 'active' && started.startedAt !== null && started.playerCount === 1,
  );

  const socket = await connect(host.sid);
  const snapshot = await joinRoom(socket, matchId);
  check(
    'socket 快照是单人局，回合属于 0 号座，有 5 颗骰',
    snapshot.solo === true &&
      snapshot.you.seat === 0 &&
      snapshot.currentSeat === 0 &&
      snapshot.game.round === 1 &&
      snapshot.game.dice.length === 5,
  );

  let view = await act(socket, matchId, { type: 'roll' });
  check('第一次重掷后用了 2 次、还能再掷 1 次', view.game.rollsUsed === 2 && view.game.rollsLeft === 1);

  view = await act(socket, matchId, { type: 'hold', index: 0, held: true });
  const kept = view.game.dice[0];
  check('可以保留一颗骰子', view.game.held[0] === true);

  view = await act(socket, matchId, { type: 'roll' });
  check(
    '保留的骰子不重掷，第三次后不能再掷',
    view.game.dice[0] === kept && view.game.rollsUsed === 3 && view.game.rollsLeft === 0,
  );

  const errorPromise = waitFor(socket, 'error', (m) => m?.code === 'no_rolls_left', 'no_rolls_left');
  socket.emit('action', {
    t: 'action',
    matchId,
    actionId: `e2e-yatzy-over-${Date.now()}`,
    action: { type: 'roll' },
  });
  const error = await errorPromise;
  check('三次掷骰后拒绝继续重掷', error.code === 'no_rolls_left');

  const chanceDice = view.game.dice.slice();
  view = await act(socket, matchId, { type: 'score', category: 'chance' });
  check(
    '填入机会后进入第 2 回合并自动掷骰',
    typeof view.game.scores.chance === 'number' &&
      JSON.stringify(view.game.diceByCategory.chance) === JSON.stringify(chanceDice) &&
      view.game.round === 2 &&
      view.game.rollsUsed === 1 &&
      view.game.rollsLeft === 2,
  );

  for (const category of CATEGORIES.filter((item) => item !== 'chance')) {
    view = await act(socket, matchId, { type: 'score', category });
  }

  check(
    '十五格填满后结束，单人无胜者',
    view.status === 'finished' &&
      view.game.finished === true &&
      view.winner === null &&
      view.aborted === false,
  );

  const finished = (await api(`/api/matches/${matchId}`, { cookie: host.sid })).data.match;
  check('HTTP 视图保持 solo 标记', finished.solo === true && finished.status === 'finished');

  const profile = (await api(`/api/users/${host.data.user.id}`, { cookie: host.sid })).data;
  const record = profile.matches.find((m) => m.matchId === matchId);
  check(
    '个人主页记为单人，不计胜负',
    record?.result === 'solo' &&
      record?.solo === true &&
      profile.stats.solo === 1 &&
      profile.stats.wins === 0 &&
      profile.stats.losses === 0 &&
      profile.stats.draws === 0,
  );

  const privateMatch = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'yatzy', visibility: 'private' },
  });
  const listedAfterPrivate = (await api('/api/matches?status=all')).data.matches;
  check(
    '私密单人房保持 private 且不出现在大厅',
    privateMatch.data.match.visibility === 'private' &&
      !listedAfterPrivate.some((m) => m.id === privateMatch.data.match.id),
  );
  await api(`/api/matches/${privateMatch.data.match.id}/abort`, {
    method: 'POST',
    cookie: host.sid,
  });

  const multi = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'reversi', visibility: 'public' },
  });
  check(
    '多人游戏仍是公开、非单人',
    multi.data.match.solo === false && multi.data.match.visibility === 'public',
  );
  await api(`/api/matches/${multi.data.match.id}/abort`, { method: 'POST', cookie: host.sid });

  guestSocket.disconnect();
  socket.disconnect();

  if (failures > 0) {
    console.error(`\n${failures} 项失败`);
    process.exit(1);
  }
  console.log('\n全部通过');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
