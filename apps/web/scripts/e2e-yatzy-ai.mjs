/**
 * 骰戏 AI 对手端到端：创建 2 个 AI 的公开房，AI 自动行动，人类打完 15 轮。
 *
 *   BGX_ORIGIN=http://127.0.0.1:8790 BGX_BASE_PATH= BGX_SOCKET_PATH=/socket.io \
 *     node apps/web/scripts/e2e-yatzy-ai.mjs
 */
import { io } from 'socket.io-client';

const ORIGIN = process.env.BGX_ORIGIN ?? 'http://127.0.0.1:8790';
const BASE_PATH = process.env.BGX_BASE_PATH ?? '';
const SOCKET_PATH = process.env.BGX_SOCKET_PATH ?? '/socket.io';
const BASE = `${ORIGIN}${BASE_PATH}`;
const CATEGORIES = [
  'ones', 'twos', 'threes', 'fours', 'fives', 'sixes',
  'onePair', 'twoPairs', 'threeOfAKind', 'fourOfAKind',
  'smallStraight', 'largeStraight', 'fullHouse', 'chance', 'yatzy',
];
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

function waitUntil(predicate, label, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - started > timeout) return reject(new Error(`timeout waiting ${label}`));
      setTimeout(tick, 100);
    };
    tick();
  });
}

async function main() {
  const games = (await api('/api/games')).data.games;
  const yatzy = games.find((game) => game.id === 'yatzy');
  check('catalog 有 AI 对手选项', !!yatzy?.options?.some((option) => option.id === 'opponents'));

  const host = await api('/api/me');
  const hostCookie = host.sid;

  const created = (await api('/api/matches', {
    method: 'POST',
    cookie: hostCookie,
    body: { gameId: 'yatzy', visibility: 'public', options: { opponents: '2' } },
  })).data.match;
  check('创建 AI 房等待中', created.status === 'waiting' && created.playerCount === 1);

  const started = (await api(`/api/matches/${created.id}/start`, {
    method: 'POST',
    cookie: hostCookie,
    body: {},
  })).data.match;
  check('开局补 2 个 AI，共 3 人', started.playerCount === 3 && started.players.filter((p) => p.bot).length === 2);

  const socket = await connect(hostCookie);
  const snapshot = (await new Promise((resolve) => {
    socket.once('snapshot', resolve);
    socket.emit('join', { t: 'join', matchId: created.id });
  })).view;
  check('快照显示 2 个 AI 座位', snapshot.players.filter((p) => p.bot).length === 2);

  let latest = snapshot;
  socket.on('update', (message) => { if (message.view.matchId === created.id) latest = message.view; });

  await waitUntil(
    () => latest.players.some((p) => p.bot && Object.values(latest.game?.players.find((g) => g.seat === p.seat)?.scores ?? {}).some((v) => v !== null)),
    'AI 首次填分',
  );
  check('AI 自动填了第一格', true);

  for (const [index, category] of CATEGORIES.entries()) {
    await waitUntil(() => latest.game && !latest.game.players[0].waiting && latest.status === 'active', `等待人类第 ${index + 1} 次行动`);
    const updatePromise = waitFor(
      socket,
      'update',
      (message) => message.view.game?.players[0].scores[category] !== null,
      `人类填 ${category}`,
    );
    socket.emit('action', {
      t: 'action',
      matchId: created.id,
      actionId: `e2e-ai-${Date.now()}-${index}`,
      action: { type: 'score', category },
    });
    const message = await updatePromise;
    latest = message.view;
    await waitUntil(
      () => latest.status === 'finished' || (latest.game ? !latest.game.players[0].waiting : false),
      `第 ${index + 1} 轮可再次行动`,
    );
  }

  await waitUntil(() => latest.status === 'finished', 'AI 终局');
  check('AI 打完十五轮并结束', latest.status === 'finished' && latest.game?.players.every((p) => p.finished));
  check(
    'AI 有十五格分数',
    latest.players
      .filter((p) => p.bot)
      .every((p) => Object.values(latest.game?.players.find((g) => g.seat === p.seat)?.scores ?? {}).filter((v) => v !== null).length === 15),
  );

  const profile = (await api(`/api/users/${host.data.user.id}`, { cookie: hostCookie })).data;
  check('主页记录 AI 对局', profile.matches.some((match) => match.matchId === created.id && (match.result === 'win' || match.result === 'loss' || match.result === 'draw')));

  const four = (await api('/api/matches', {
    method: 'POST',
    cookie: hostCookie,
    body: { gameId: 'yatzy', visibility: 'public', options: { opponents: '3' } },
  })).data.match;
  const fourStarted = (await api(`/api/matches/${four.id}/start`, {
    method: 'POST',
    cookie: hostCookie,
    body: {},
  })).data.match;
  check(
    '三名 AI 坐满四人',
    fourStarted.playerCount === 4 && fourStarted.players.filter((p) => p.bot).length === 3,
  );

  // 北美计分表 + EX 骰：验证运行时能加载american表，AI 按 13 格打完。
  const american = (await api('/api/matches', {
    method: 'POST',
    cookie: hostCookie,
    body: {
      gameId: 'yatzy',
      visibility: 'public',
      options: { opponents: '1', variant: 'american', exDie: '1' },
    },
  })).data.match;
  const americanStarted = (await api(`/api/matches/${american.id}/start`, {
    method: 'POST',
    cookie: hostCookie,
    body: {},
  })).data.match;
  check(
    '北美 + EX 的 AI 房补齐 1 个 AI',
    americanStarted.playerCount === 2 && americanStarted.players.filter((p) => p.bot).length === 1,
  );

  const americanSocket = await connect(hostCookie);
  const americanSnapshot = (await new Promise((resolve) => {
    americanSocket.once('snapshot', resolve);
    americanSocket.emit('join', { t: 'join', matchId: american.id });
  })).view;
  let americanLatest = americanSnapshot;
  check(
    '北美 + EX 的 AI 房按 13 回合开局',
    americanSnapshot.game?.variant === 'american' &&
      americanSnapshot.game?.exDie === true &&
      americanSnapshot.game?.maxRounds === 13,
  );
  americanSocket.on('update', (message) => {
    if (message.view.matchId === american.id) americanLatest = message.view;
  });

  await waitUntil(
    () => americanLatest.players.some((p) =>
      p.bot && Object.values(americanLatest.game?.players.find((g) => g.seat === p.seat)?.scores ?? {})
        .some((v) => v !== null)),
    '北美 AI 首次填分',
  );
  for (const [index, category] of AMERICAN_CATEGORIES.entries()) {
    await waitUntil(
      () => americanLatest.game && !americanLatest.game.players[0].waiting && americanLatest.status === 'active',
      `等待人类第 ${index + 1} 次北美行动`,
    );
    const updatePromise = waitFor(
      americanSocket,
      'update',
      (message) => message.view.game?.players[0].scores[category] !== null,
      `人类填北美 ${category}`,
    );
    americanSocket.emit('action', {
      t: 'action',
      matchId: american.id,
      actionId: `e2e-ai-american-${Date.now()}-${index}`,
      action: { type: 'score', category },
    });
    americanLatest = (await updatePromise).view;
    await waitUntil(
      () => americanLatest.status === 'finished' ||
        (americanLatest.game ? !americanLatest.game.players[0].waiting : false),
      `第 ${index + 1} 轮北美可再次行动`,
    );
  }
  await waitUntil(() => americanLatest.status === 'finished', '北美 AI 终局');
  check(
    '北美 + EX AI 打完 13 格且没有一对/两对分数',
    americanLatest.status === 'finished' &&
      americanLatest.game?.players.every((p) => p.finished) &&
      americanLatest.players
        .filter((p) => p.bot)
        .every((p) => {
          const scores = americanLatest.game?.players.find((g) => g.seat === p.seat)?.scores ?? {};
          return AMERICAN_CATEGORIES.filter((category) => scores[category] !== null).length === 13 &&
            scores.onePair === null && scores.twoPairs === null;
        }),
  );
  americanSocket.close();
  socket.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
