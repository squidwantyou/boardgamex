import { EventEmitter } from 'node:events';
import type {
  FriendEntry,
  FriendLists,
  FriendNotice,
  FriendRelation,
  FriendRequestEntry,
} from '@bgx/protocol';
import { db, getUser, tx } from './db.js';
import { AppError } from './errors.js';
import { isUserOnline } from './presence.js';

/** 好友关系写两条有向边，查询时只扫 user_id 索引。 */
function areFriends(a: string, b: string): boolean {
  const row = db
    .prepare('SELECT 1 AS ok FROM friends WHERE user_id = ? AND friend_id = ?')
    .get(a, b) as { ok: number } | undefined;
  return Boolean(row);
}

function requestExists(from: string, to: string): boolean {
  const row = db
    .prepare('SELECT 1 AS ok FROM friend_requests WHERE from_id = ? AND to_id = ?')
    .get(from, to) as { ok: number } | undefined;
  return Boolean(row);
}

/**
 * 好友动态通知（B46）：与 B45 的邀请一样只做一次性实时提醒，不落库、不排队。
 * 接收方不在线就收不到，下次打开好友页读取的仍是最新状态。
 */
export const friendBus = new EventEmitter();

function emitNotice(
  toUserId: string,
  kind: FriendNotice['kind'],
  from: { id: string; name: string },
): void {
  friendBus.emit('friend', {
    toUserId,
    notice: { kind, fromId: from.id, fromName: from.name, createdAt: Date.now() },
  });
}

function requireUser(userId: string): { id: string; name: string; username: string | null; bio: string | null } {
  const user = getUser(userId);
  if (!user) throw new AppError('user_not_found', '玩家不存在', 404);
  return user;
}

function befriend(a: string, b: string, at: number): void {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)',
  );
  insert.run(a, b, at);
  insert.run(b, a, at);
  db.prepare(
    'DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)',
  ).run(a, b, b, a);
}

export function relationOf(viewerId: string | null, targetId: string): FriendRelation {
  if (!viewerId) return 'none';
  if (viewerId === targetId) return 'self';
  if (areFriends(viewerId, targetId)) return 'friends';
  if (requestExists(targetId, viewerId)) return 'incoming';
  if (requestExists(viewerId, targetId)) return 'outgoing';
  return 'none';
}

/* --------------------------- 申请限流 --------------------------- */
// 只为「新申请」计数，重复点同一按钮不会消耗额度；进程重启后清零，足够挡住误触/脚本。
const REQUEST_WINDOW_MS = 60 * 60 * 1000;
const REQUEST_MAX_PER_WINDOW = 30;
const requestLog = new Map<string, { count: number; resetAt: number }>();

function noteRequest(userId: string, now: number): void {
  const entry = requestLog.get(userId);
  if (!entry || entry.resetAt <= now) {
    requestLog.set(userId, { count: 1, resetAt: now + REQUEST_WINDOW_MS });
    return;
  }
  entry.count += 1;
  if (entry.count > REQUEST_MAX_PER_WINDOW) {
    throw new AppError('friend_request_rate_limited', '好友申请太频繁，请稍后再试', 429);
  }
}

/** 发送申请；对方已申请我时直接成为好友（双向同意不必再点一次）。 */
export function sendFriendRequest(fromId: string, toId: string): FriendRelation {
  if (fromId === toId) throw new AppError('cannot_add_self', '不能加自己为好友', 400);
  requireUser(toId);

  if (areFriends(fromId, toId)) return 'friends';
  const from = requireUser(fromId);

  if (requestExists(toId, fromId)) {
    tx(() => befriend(fromId, toId, Date.now()));
    // 对方先申请过我：这次点申请等于当场通过，提醒先申请人。
    emitNotice(toId, 'accepted', from);
    return 'friends';
  }
  if (requestExists(fromId, toId)) return 'outgoing';

  const now = Date.now();
  noteRequest(fromId, now);
  db.prepare('INSERT INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)').run(
    fromId,
    toId,
    now,
  );
  emitNotice(toId, 'request', from);
  return 'outgoing';
}

export function acceptFriendRequest(viewerId: string, fromId: string): FriendRelation {
  if (viewerId === fromId) throw new AppError('cannot_add_self', '不能加自己为好友', 400);
  if (!requestExists(fromId, viewerId)) {
    throw new AppError('friend_request_not_found', '没有收到这条好友申请', 404);
  }
  const viewer = requireUser(viewerId);
  tx(() => befriend(viewerId, fromId, Date.now()));
  emitNotice(fromId, 'accepted', viewer);
  return 'friends';
}

/** 拒绝申请；已经不存在时也返回成功，避免前端重复点击报错。 */
export function declineFriendRequest(viewerId: string, fromId: string): void {
  // 没有这条申请时静默成功（前端重复点击），也不推通知，免得凭空提醒。
  if (!requestExists(fromId, viewerId)) return;
  db.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?').run(fromId, viewerId);
  emitNotice(fromId, 'declined', requireUser(viewerId));
}

/** 解除好友：两条边一起删，并清掉两人之间可能残留的申请。 */
export function removeFriend(viewerId: string, friendId: string): void {
  const wasFriend = areFriends(viewerId, friendId);
  tx(() => {
    db.prepare(
      'DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
    ).run(viewerId, friendId, friendId, viewerId);
    db.prepare(
      'DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)',
    ).run(viewerId, friendId, friendId, viewerId);
  });
  // 只是取消了一条未处理的申请时不提醒对方「解除好友」，只有真的解除过才通知。
  if (wasFriend) emitNotice(friendId, 'removed', requireUser(viewerId));
}

interface FriendRow {
  id: string;
  name: string;
  username: string | null;
  bio: string | null;
  created_at: number;
}

interface RequestRow {
  id: string;
  name: string;
  created_at: number;
}

export function listFriends(viewerId: string): FriendLists {
  const friends = db
    .prepare(
      `SELECT u.id, u.name, u.username, u.bio, f.created_at
         FROM friends f JOIN users u ON u.id = f.friend_id
        WHERE f.user_id = ?`,
    )
    .all(viewerId) as unknown as FriendRow[];

  const entries: FriendEntry[] = friends.map((row) => ({
    id: row.id,
    name: row.name,
    bio: row.bio,
    registered: row.username !== null,
    online: isUserOnline(row.id),
    since: row.created_at,
  }));
  entries.sort(
    (a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'zh-Hans-CN'),
  );

  const incoming = db
    .prepare(
      `SELECT u.id, u.name, r.created_at
         FROM friend_requests r JOIN users u ON u.id = r.from_id
        WHERE r.to_id = ? ORDER BY r.created_at DESC`,
    )
    .all(viewerId) as unknown as RequestRow[];
  const outgoing = db
    .prepare(
      `SELECT u.id, u.name, r.created_at
         FROM friend_requests r JOIN users u ON u.id = r.to_id
        WHERE r.from_id = ? ORDER BY r.created_at DESC`,
    )
    .all(viewerId) as unknown as RequestRow[];

  const toEntry = (row: RequestRow): FriendRequestEntry => ({
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
  });

  return { friends: entries, incoming: incoming.map(toEntry), outgoing: outgoing.map(toEntry) };
}
