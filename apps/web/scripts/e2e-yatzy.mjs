/**
 * 骰戏（Yatzy）端到端测试：1–4 人、同时行动、标签页/实况数据与个人主页。
 *
 * 本地：
 *   BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
 *     node apps/web/scripts/e2e-yatzy.mjs
 * 线上：
 *   BGX_ORIGIN=https://thinktwice.top BGX_BASE_PATH=/bgx BGX_SOCKET_PATH=/bgx/socket.io \
 *     node apps/web/scripts/e2e-yatzy.mjs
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

const seqByMatch = new Map();

async function joinRoom(socket, matchId) {
  const snapshotPromise = waitFor(socket, 'snapshot', (m) => m?.view?.matchId === matchId);
  socket.emit('join', { t: 'join', matchId });
  const snapshot = (await snapshotPromise).view;
  seqByMatch.set(matchId, Math.max(seqByMatch.get(matchId) ?? 0, snapshot.seq));
  return snapshot;
}

async function act(socket, matchId, action) {
  const expected = (seqByMatch.get(matchId) ?? 0) + 1;
  const updatePromise = waitFor(socket, 'update', (m) => m?.view?.seq >= expected, action.type);
  const actionId = `e2e-yatzy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  socket.emit('action', { t: 'action', matchId, actionId, action });
  const msg = await updatePromise;
  seqByMatch.set(matchId, Math.max(seqByMatch.get(matchId) ?? 0, msg.view.seq));
  return { ...msg.view, events: msg.events };
}

async function expectSocketError(socket, code) {
  return waitFor(socket, 'error', (m) => m?.code === code, code);
}

async function main() {
  const games = (await api('/api/games')).data.games;
  const yatzy = games.find((g) => g.id === 'yatzy');
  check(
    'games 列表包含 1–4 人骰戏',
    !!yatzy && yatzy.name === '骰戏' && yatzy.minPlayers === 1 && yatzy.maxPlayers === 4,
  );

  const host = await api('/api/me');
  check('游客 session 建立', !!host.sid);

  const created = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'yatzy', visibility: 'public' },
  });
  const publicId = created.data.match.id;
  check(
    '公开骰戏房为 1–4 人、等待开始，不再强制私密',
    created.data.match.solo === false &&
      created.data.match.visibility === 'public' &&
      created.data.match.minPlayers === 1 &&
      created.data.match.maxPlayers === 4 &&
      created.data.match.playerCount === 1 &&
      created.data.match.status === 'waiting',
  );
  check(
    '公开骰戏房出现在大厅',
    (await api('/api/matches?status=all')).data.matches.some((m) => m.id === publicId),
  );

  // 第二位玩家入座，而不是旁观。
  const guest = await api('/api/me');
  await api(`/api/matches/${publicId}/join`, { method: 'POST', cookie: guest.sid });
  const hostSocket = await connect(host.sid);
  const guestSocket = await connect(guest.sid);
  const hostWaiting = await joinRoom(hostSocket, publicId);
  const guestWaiting = await joinRoom(guestSocket, publicId);
  check(
    '第二位玩家可以入座等待',
    hostWaiting.you.seat === 0 &&
      guestWaiting.you.seat === 1 &&
      guestWaiting.you.spectator === false &&
      guestWaiting.game === null,
  );

  // 框架要求：除房主外的入座玩家准备后，房主才能开始。
  await api(`/api/matches/${publicId}/ready`, { method: 'POST', cookie: guest.sid, body: { ready: true } });
  await api(`/api/matches/${publicId}/start`, { method: 'POST', cookie: host.sid });
  const hostStarted = await joinRoom(hostSocket, publicId);
  const guestStarted = await joinRoom(guestSocket, publicId);
  check(
    '房主开始后两人都是 active，各自五颗骰子',
    hostStarted.status === 'active' &&
      guestStarted.status === 'active' &&
      hostStarted.game.players.length === 2 &&
      guestStarted.game.players.length === 2 &&
      hostStarted.game.players.every((p) => p.dice.length === 5) &&
      hostStarted.game.players.every((p) => p.total === 0),
  );

  // 两名玩家独立行动。
  let hostView = await act(hostSocket, publicId, { type: 'roll' });
  check('房主重掷后仍可继续', hostView.game.players[0].rollsLeft === 1);
  const kept = hostView.game.players[0].dice[0];
  hostView = await act(hostSocket, publicId, { type: 'hold', index: 0, held: true });
  check('房主保留一颗骰子', hostView.game.players[0].held[0] === true && hostView.game.players[1].held.every((v) => !v));
  hostView = await act(hostSocket, publicId, { type: 'roll' });
  check(
    '房主第三次掷骰保留生效，等待本轮填分',
    hostView.game.players[0].dice[0] === kept &&
      hostView.game.players[0].rollsLeft === 0 &&
      hostView.game.players[1].rollsLeft === 2,
  );

  const guestRoll = await act(guestSocket, publicId, { type: 'roll' });
  check('房主掷骰不影响客人的骰子', guestRoll.game.players[0].rollsUsed === 3 && guestRoll.game.players[1].rollsUsed === 2);

  const hostChanceDice = hostView.game.players[0].dice.slice();
  hostView = await act(hostSocket, publicId, { type: 'score', category: 'chance' });
  check(
    '房主填分后进入等待，客人仍可行动',
    hostView.game.players[0].waiting === true &&
      hostView.game.players[0].dice.length === 0 &&
      hostView.game.players[1].waiting === false &&
      hostView.game.players[1].dice.length === 5 &&
      hostView.game.round === 1,
  );

  const waitingError = expectSocketError(hostSocket, 'waiting_for_others');
  hostSocket.emit('action', {
    t: 'action',
    matchId: publicId,
    actionId: `e2e-yatzy-waiting-${Date.now()}`,
    action: { type: 'roll' },
  });
  check('已填分的玩家不能继续掷骰', (await waitingError).code === 'waiting_for_others');

  const guestChanceDice = hostView.game.players[1].dice.slice();
  const round2 = await act(guestSocket, publicId, { type: 'score', category: 'chance' });
  check(
    '两人都填完后进入第 2 轮，分数与逐格骰面保留',
    round2.game.round === 2 &&
      round2.game.players[0].scores.chance === hostChanceDice.reduce((a, b) => a + b, 0) &&
      round2.game.players[1].scores.chance === guestChanceDice.reduce((a, b) => a + b, 0) &&
      JSON.stringify(round2.game.players[0].diceByCategory.chance) === JSON.stringify(hostChanceDice) &&
      JSON.stringify(round2.game.players[1].diceByCategory.chance) === JSON.stringify(guestChanceDice) &&
      round2.game.players[0].waiting === false &&
      round2.game.players[0].dice.length === 5,
  );

  // 两人交替把剩下 14 格填完。
  const remaining = CATEGORIES.filter((category) => category !== 'chance');
  for (const category of remaining) {
    await act(hostSocket, publicId, { type: 'score', category });
    await act(guestSocket, publicId, { type: 'score', category });
  }
  const finalView = await joinRoom(guestSocket, publicId);
  check(
    '十五轮后对局结束，两人都有完整十五格',
    finalView.status === 'finished' &&
      finalView.game.finished === true &&
      finalView.game.players.length === 2 &&
      finalView.game.players.every((p) => p.finished && Object.values(p.scores).every((v) => v !== null)),
  );

  const finalSummary = (await api(`/api/matches/${publicId}`, { cookie: host.sid })).data.match;
  check('终局摘要保留多人信息', finalSummary.status === 'finished' && finalSummary.playerCount === 2);
  check(
    '终局胜者唯一或平局',
    finalView.winner === null || finalView.winner === 0 || finalView.winner === 1,
  );

  const profile = (await api(`/api/users/${host.data.user.id}`, { cookie: host.sid })).data;
  const record = profile.matches.find((m) => m.matchId === publicId);
  const expectedResult =
    finalView.winner === null ? 'draw' : finalView.winner === 0 ? 'win' : 'loss';
  check(
    '两人局个人主页按胜负平记录，不再算单人',
    record?.solo === false &&
      record?.result === expectedResult &&
      profile.stats.total >= 1 &&
      profile.stats.wins + profile.stats.losses + profile.stats.draws >= 1,
  );

  // 公开房允许第三位旁观者。
  const watcher = await api('/api/me');
  const watcherSocket = await connect(watcher.sid);
  const watched = await joinRoom(watcherSocket, publicId);
  check(
    '公开多人房可以旁观，看到两名玩家',
    watched.you.spectator === true && watched.game.players.length === 2,
  );

  // 四人房：验证 maxPlayers=4 与四个独立面板。
  const four = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'yatzy', visibility: 'public' },
  });
  const fourId = four.data.match.id;
  const guests = [];
  for (let i = 0; i < 3; i += 1) {
    const user = await api('/api/me');
    await api(`/api/matches/${fourId}/join`, { method: 'POST', cookie: user.sid });
    guests.push(user);
  }
  for (const guest of guests) {
    await api(`/api/matches/${fourId}/ready`, { method: 'POST', cookie: guest.sid, body: { ready: true } });
  }
  await api(`/api/matches/${fourId}/start`, { method: 'POST', cookie: host.sid });
  const fourView = await joinRoom(hostSocket, fourId);
  check(
    '四人房开局后有四个独立玩家',
    fourView.game.players.length === 4 &&
      fourView.game.players.every((p) => p.dice.length === 5 && p.total === 0),
  );
  await api(`/api/matches/${fourId}/abort`, { method: 'POST', cookie: host.sid });

  // 单人房：仍可一人开局，个人主页记「单人」。
  const solo = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'yatzy', visibility: 'private' },
  });
  const soloId = solo.data.match.id;
  await api(`/api/matches/${soloId}/start`, { method: 'POST', cookie: host.sid });
  let soloView = await joinRoom(hostSocket, soloId);
  for (const category of CATEGORIES) {
    soloView = await act(hostSocket, soloId, { type: 'score', category });
  }
  check('一人开局仍能填满十五格', soloView.status === 'finished' && soloView.game.players.length === 1);
  const soloProfile = (await api(`/api/users/${host.data.user.id}`, { cookie: host.sid })).data;
  const soloRecord = soloProfile.matches.find((m) => m.matchId === soloId);
  check(
    '一人开局在主页仍记为单人，不计胜负',
    soloRecord?.solo === true && soloRecord?.result === 'solo' && soloProfile.stats.solo >= 1,
  );

  const privateRoom = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'yatzy', visibility: 'private' },
  });
  check(
    '私密骰戏房不出现在大厅',
    !(await api('/api/matches?status=all')).data.matches.some(
      (m) => m.id === privateRoom.data.match.id,
    ),
  );
  await api(`/api/matches/${privateRoom.data.match.id}/abort`, {
    method: 'POST',
    cookie: host.sid,
  });

  const reversi = await api('/api/matches', {
    method: 'POST',
    cookie: host.sid,
    body: { gameId: 'reversi', visibility: 'public' },
  });
  check(
    '既有双人游戏仍是公开、非单人',
    reversi.data.match.solo === false && reversi.data.match.visibility === 'public',
  );
  await api(`/api/matches/${reversi.data.match.id}/abort`, { method: 'POST', cookie: host.sid });

  hostSocket.disconnect();
  guestSocket.disconnect();
  watcherSocket.disconnect();

  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
