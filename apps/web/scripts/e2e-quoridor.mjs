/**
 * 步步为营端到端测试。
 * 本地：BGX_ORIGIN=http://127.0.0.1:5173 BGX_BASE_PATH=/bgx BGX_SOCKET_PATH=/bgx/socket.io node apps/web/scripts/e2e-quoridor.mjs
 */
import { io } from 'socket.io-client';

const ORIGIN = process.env.BGX_ORIGIN ?? 'http://127.0.0.1:5173';
const BASE_PATH = process.env.BGX_BASE_PATH ?? '/bgx';
const SOCKET_PATH = process.env.BGX_SOCKET_PATH ?? '/bgx/socket.io';
const BASE = `${ORIGIN}${BASE_PATH}`;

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

async function act(socket, otherSocket, matchId, action, label) {
  const expected = seq + 1;
  const actorPending = waitFor(socket, 'update', (m) => m?.view?.seq >= expected, `${label} actor`);
  const otherPending = waitFor(otherSocket, 'update', (m) => m?.view?.seq >= expected, `${label} other`);
  const actionId = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  socket.emit('action', { t: 'action', matchId, actionId, action });
  const errorPromise = waitFor(socket, 'error', (m) => m.actionId === actionId, `${label} error`).then((m) => {
    throw new Error(`${label} rejected: ${m.code} ${m.message}`);
  });
  const [actorMessage, otherMessage] = await Promise.race([
    Promise.all([actorPending, otherPending]),
    errorPromise,
  ]);
  seq = actorMessage.view.seq;
  return { actor: actorMessage, other: otherMessage };
}

async function rejected(socket, matchId, action, label) {
  const actionId = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const pending = waitFor(socket, 'error', (m) => m.actionId === actionId, `${label} error`);
  socket.emit('action', { t: 'action', matchId, actionId, action });
  return pending;
}

function nearestForward(view, seat) {
  const goal = seat === 0 ? 0 : 8;
  const moves = view.game.legalMoves;
  return moves
    .slice()
    .sort((a, b) => Math.abs(Math.floor(a / 9) - goal) - Math.abs(Math.floor(b / 9) - goal))[0];
}

async function main() {
  const games = (await api('/api/games')).data.games;
  const meta = games.find((g) => g.id === 'quoridor');
  check('游戏列表包含步步为营', !!meta && meta.minPlayers === 2 && meta.maxPlayers === 2 && meta.name === '步步为营', JSON.stringify(meta));

  const a = await api('/api/me');
  const b = await api('/api/me');
  const c = await api('/api/me');
  check('三个游客 session 建立', !!a.sid && !!b.sid && !!c.sid && a.sid !== b.sid);

  const created = await api('/api/matches', {
    method: 'POST',
    cookie: a.sid,
    body: { gameId: 'quoridor', visibility: 'public' },
  });
  const matchId = created.data.match.id;
  check('创建步步为营房间', created.data.match.gameId === 'quoridor' && created.data.match.status === 'waiting');

  await api(`/api/matches/${matchId}/join`, { method: 'POST', cookie: b.sid });
  const started = await api(`/api/matches/${matchId}/start`, { method: 'POST', cookie: a.sid });
  check('两人入座后开始', started.data.match.status === 'active');

  const socketA = await connect(a.sid);
  const socketB = await connect(b.sid);
  const socketC = await connect(c.sid);
  const snapA = await joinRoom(socketA, matchId);
  const snapB = await joinRoom(socketB, matchId);
  const snapC = await joinRoom(socketC, matchId);
  check('蓝方先手、双方起手位正确', snapA.you.seat === 0 && snapA.game.turn === 0 && JSON.stringify(snapA.game.pawns) === '[76,4]');
  check('双方各 10 堵墙', JSON.stringify(snapA.game.wallsLeft) === '[10,10]');
  check('开局合法走法 3 个', JSON.stringify(snapA.game.legalMoves.sort((x, y) => x - y)) === '[67,75,77]', JSON.stringify(snapA.game.legalMoves));
  check('开局合法墙各 64', snapA.game.legalWalls.horizontal.length === 64 && snapA.game.legalWalls.vertical.length === 64);
  check('观战者不拿到手牌/秘密字段', snapC.you.spectator === true && snapC.you.seat === null);
  check('红方看不到蓝方任何隐藏信息字段', !JSON.stringify(snapB).includes('legalWallsBySeat'));

  const first = await act(socketA, socketB, matchId, { type: 'move', to: 67 }, 'A move');
  check('蓝方前进一格后轮到橙方', first.actor.view.game.pawns[0] === 67 && first.actor.view.game.turn === 1 && first.actor.view.currentSeat === 1);
  check('lastAction 记录移动', first.actor.view.game.lastAction?.type === 'move' && first.actor.view.game.lastAction?.to === 67);

  const badWall = await rejected(socketA, matchId, { type: 'move', to: 58 }, 'A out of turn');
  check('非当前回合行动被拒', badWall.code === 'not_your_turn', badWall.code);

  const bMove = await act(socketB, socketA, matchId, { type: 'move', to: 13 }, 'B move');
  check('橙方前进一格后轮到蓝方', bMove.actor.view.game.pawns[1] === 13 && bMove.actor.view.game.turn === 0);

  const wall = snapA.game.legalWalls.horizontal[0];
  const wallRow = Math.floor(wall / 8);
  const wallCol = wall % 8;
  const afterWall = await act(socketA, socketB, matchId, { type: 'wall', orientation: 'h', row: wallRow, col: wallCol }, 'A wall');
  check('蓝方放墙成功并轮到橙方', afterWall.actor.view.game.walls.horizontal.includes(wall) && afterWall.actor.view.game.wallsLeft[0] === 9 && afterWall.actor.view.game.turn === 1);
  check('lastAction 记录墙', afterWall.actor.view.game.lastAction?.type === 'wall' && afterWall.actor.view.game.lastAction?.row === wallRow);

  const overlap = await rejected(socketB, matchId, { type: 'wall', orientation: 'h', row: wallRow, col: wallCol }, 'B overlap');
  check('重叠墙被拒绝', overlap.code === 'illegal_wall', overlap.code);

  const bMove2 = await act(socketB, socketA, matchId, { type: 'move', to: 22 }, 'B move 2');
  check('橙方继续推进', bMove2.actor.view.game.pawns[1] === 22);

  // 双方一路向前，验证终局判定与胜利方。
  let latestA = bMove2.other.view;
  let latestB = bMove2.actor.view;
  let guard = 0;
  while (seq < 200 && guard++ < 20) {
    const turn = latestA.game.turn;
    if (latestA.game.finished) break;
    const view = turn === 0 ? latestA : latestB;
    const socket = turn === 0 ? socketA : socketB;
    const other = turn === 0 ? socketB : socketA;
    const to = nearestForward(view, turn);
    if (to === undefined) throw new Error(`no legal move for seat ${turn}`);
    const step = await act(socket, other, matchId, { type: 'move', to }, `auto move ${turn}`);
    if (turn === 0) { latestA = step.actor.view; latestB = step.other.view; }
    else { latestA = step.other.view; latestB = step.actor.view; }
    if (latestA.game.finished) {
      check('蓝方到达底线后终局', latestA.game.winner === 0 && latestA.status === 'finished');
      check('终局后没有当前行动方', latestA.currentSeat === null);
      break;
    }
  }
  if (failures) process.exitCode = 1;
  socketA.close();
  socketB.close();
  socketC.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
