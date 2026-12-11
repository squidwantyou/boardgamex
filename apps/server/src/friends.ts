import type { FriendEntry, FriendLists, FriendRelation, FriendRequestEntry } from '@bgx/protocol';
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

  if (requestExists(toId, fromId)) {
    tx(() => befriend(fromId, toId, Date.now()));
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
  return 'outgoing';
}

export function acceptFriendRequest(viewerId: string, fromId: string): FriendRelation {
  if (viewerId === fromId) throw new AppError('cannot_add_self', '不能加自己为好友', 400);
  if (!requestExists(fromId, viewerId)) {
    throw new AppError('friend_request_not_found', '没有收到这条好友申请', 404);
  }
  tx(() => befriend(viewerId, fromId, Date.now()));
  return 'friends';
}

/** 拒绝申请；已经不存在时也返回成功，避免前端重复点击报错。 */
export function declineFriendRequest(viewerId: string, fromId: string): void {
  db.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?').run(fromId, viewerId);
}

/** 解除好友：两条边一起删，并清掉两人之间可能残留的申请。 */
export function removeFriend(viewerId: string, friendId: string): void {
  tx(() => {
    db.prepare(
      'DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
    ).run(viewerId, friendId, friendId, viewerId);
    db.prepare(
      'DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)',
    ).run(viewerId, friendId, friendId, viewerId);
  });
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
