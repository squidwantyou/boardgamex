import type { PlayerProfile, ProfileMatch, ProfileResult, Visibility } from '@bgx/protocol';
import { db } from './db.js';
import { AppError } from './errors.js';
import { getGame } from './games/registry.js';
import { relationOf } from './friends.js';
import { isUserOnline } from './presence.js';
import { listRatings, ratingChangesForUser, ratingHistoryForUser } from './ratings.js';

interface UserProfileRow {
  id: string;
  name: string;
  username: string | null;
  bio: string | null;
  created_at: number;
}

interface ProfileMatchRow {
  id: string;
  game_id: string;
  status: 'waiting' | 'active' | 'finished';
  visibility: Visibility;
  aborted: number;
  state: string;
  winner_seat: number | null;
  winner_known: number;
  seq: number;
  created_at: number;
  started_at: number | null;
  ended_at: number | null;
  my_seat: number;
}

interface SeatNameRow {
  seat: number;
  user_id: string;
  name: string;
}

function gameNameOf(gameId: string): string {
  try {
    return getGame(gameId).meta.name;
  } catch {
    return gameId;
  }
}

/** 已完整结束且游戏插件声明了 replay 才开放回放；与 replayIndex 的门槛一致。 */
function replayAvailable(gameId: string, status: string, aborted: number, startedAt: number | null): boolean {
  if (status !== 'finished' || aborted || startedAt === null) return false;
  try {
    return Boolean(getGame(gameId).replay);
  } catch {
    return false;
  }
}

/**
 * 结算结果优先取状态里的 winner；旧数据解析失败时按平局展示，不阻断整个主页。
 */
function winnerOf(row: ProfileMatchRow): number | null {
  if (row.status !== 'finished') return null;
  // 中止 / 解散局没有赢家：状态里可能还留着进行中的棋盘，不能拿 engine.winner 猜。
  if (row.aborted) return null;
  // 新局在结束时已把 winner 落到列上；平局同样标记 known（seat=NULL），
  // 只有本次迁移前的老数据/中止局才回退解析 state。
  if (row.winner_known) return row.winner_seat === null ? null : Number(row.winner_seat);
  try {
    const engine = getGame(row.game_id);
    const state = JSON.parse(row.state) as unknown;
    return engine.winner(state as never);
  } catch {
    return null;
  }
}


const SEAT_CHUNK = 400;

/** 一次查出主页所有对局的座位；避免原先「每局一条查询」的 N+1。 */
function seatsFor(matchIds: readonly string[]): Map<string, SeatNameRow[]> {
  const byMatch = new Map<string, SeatNameRow[]>();
  for (let offset = 0; offset < matchIds.length; offset += SEAT_CHUNK) {
    const chunk = matchIds.slice(offset, offset + SEAT_CHUNK);
    if (!chunk.length) continue;
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT s.match_id, s.seat, s.user_id, COALESCE(u.name, s.name) AS name
           FROM match_seats s
           LEFT JOIN users u ON u.id = s.user_id
          WHERE s.match_id IN (${placeholders})
          ORDER BY s.match_id, s.seat ASC`,
      )
      .all(...chunk) as Record<string, unknown>[];
    for (const raw of rows) {
      const matchId = String(raw.match_id);
      const seat: SeatNameRow = {
        seat: Number(raw.seat),
        user_id: String(raw.user_id),
        name: String(raw.name),
      };
      const list = byMatch.get(matchId);
      if (list) list.push(seat);
      else byMatch.set(matchId, [seat]);
    }
  }
  return byMatch;
}

export const PROFILE_HISTORY_DEFAULT_LIMIT = 50;
export const PROFILE_HISTORY_MAX_LIMIT = 200;

export interface ProfileHistoryPage {
  limit?: number;
  offset?: number;
}

function pageNumber(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

/**
 * 玩家主页。私密对局只对参与者本人可见；公开对局任何人都能看。
 * viewerId 为空表示未登录访客。
 * matches 默认只返回最近 50 局（上限 200），stats 仍按全量统计；用 limit/offset 翻页。
 */
export function getPlayerProfile(
  userId: string,
  viewerId: string | null,
  page: ProfileHistoryPage = {},
): PlayerProfile {
  const user = db
    .prepare('SELECT id, name, username, bio, created_at FROM users WHERE id = ?')
    .get(userId) as (Record<string, unknown> & UserProfileRow) | undefined;
  if (!user) throw new AppError('user_not_found', '玩家不存在', 404);

  const viewerSeats = new Set<string>();
  if (viewerId) {
    const rows = db
      .prepare('SELECT match_id FROM match_seats WHERE user_id = ?')
      .all(viewerId) as Array<{ match_id: string }>;
    for (const row of rows) viewerSeats.add(String(row.match_id));
  }

  const rows = db
    .prepare(
      `SELECT m.id, m.game_id, m.status, m.visibility, m.aborted,
              CASE WHEN m.winner_known = 0 AND m.status = 'finished' THEN m.state ELSE '' END AS state,
              m.winner_seat, m.winner_known, m.seq,
              m.created_at, m.started_at, m.ended_at, s.seat AS my_seat
         FROM matches m
         JOIN match_seats s ON s.match_id = m.id
        WHERE s.user_id = ?
        ORDER BY COALESCE(m.ended_at, m.started_at, m.created_at) DESC`,
    )
    .all(userId) as unknown as ProfileMatchRow[];

  const visibleRows = rows.filter(
    (row) => row.visibility !== 'private' || viewerId === userId || viewerSeats.has(row.id),
  );
  const seatsByMatch = seatsFor(visibleRows.map((row) => row.id));
  // Elo 变化按局取一次；没有结算记录的老局返回 null，不假装是 0。
  const ratingChanges = ratingChangesForUser(userId);

  const matches: ProfileMatch[] = [];
  for (const row of visibleRows) {
    // 私密房间的邀请链接就是准入凭证，主页不应把它公开出去；过滤已在上面完成。
    const players = (seatsByMatch.get(row.id) ?? []).map((seat) => ({
      seat: seat.seat,
      userId: seat.user_id,
      name: seat.name,
      ...(seat.user_id.startsWith('bot:') ? { bot: true } : {}),
    }));
    const opponentName =
      players
        .filter((player) => player.seat !== row.my_seat)
        .map((player) => player.name)
        .join('、') || null;

    const winner = winnerOf(row);
    // 单人语义按实际入座人数判断，而不是按游戏元信息：骰戏支持 1–4 人，
    // 一个人开局时仍应记成「单人」，2–4 人则正常记胜负平。
    const solo = players.length === 1;
    let result: ProfileResult;
    if (row.status === 'waiting') result = 'waiting';
    else if (row.status === 'active') result = 'playing';
    // 中止优先于单人/胜负：中途退出或解散的房间不该被展示成「赢/输/和」。
    else if (row.aborted) result = 'aborted';
    else if (solo) result = 'solo';
    else if (winner === null) result = 'draw';
    else result = winner === row.my_seat ? 'win' : 'loss';

    const rating = ratingChanges.get(row.id) ?? null;

    matches.push({
      matchId: row.id,
      gameId: row.game_id,
      gameName: gameNameOf(row.game_id),
      status: row.status,
      visibility: row.visibility,
      aborted: Boolean(row.aborted),
      solo,
      mySeat: Number(row.my_seat),
      result,
      winner,
      createdAt: Number(row.created_at),
      startedAt: row.started_at === null ? null : Number(row.started_at),
      endedAt: row.ended_at === null ? null : Number(row.ended_at),
      moveCount: Number(row.seq),
      players,
      opponentName,
      ratingBefore: rating ? rating.before : null,
      ratingAfter: rating ? rating.after : null,
      ratingDelta: rating ? rating.delta : null,
      replay: replayAvailable(row.game_id, row.status, row.aborted, row.started_at),
    });
  }

  const stats = { total: matches.length, wins: 0, losses: 0, draws: 0, solo: 0, aborted: 0, active: 0 };
  for (const match of matches) {
    if (match.result === 'win') stats.wins += 1;
    else if (match.result === 'loss') stats.losses += 1;
    else if (match.result === 'draw') stats.draws += 1;
    else if (match.result === 'solo') stats.solo += 1;
    else if (match.result === 'aborted') stats.aborted += 1;
    else if (match.result === 'playing') stats.active += 1;
  }

  const limit = Math.min(
    PROFILE_HISTORY_MAX_LIMIT,
    Math.max(1, pageNumber(page.limit, PROFILE_HISTORY_DEFAULT_LIMIT)),
  );
  const offset = pageNumber(page.offset, 0);

  const relation = relationOf(viewerId, userId);
  // 在线状态只给本人和好友看；访客/陌生人恒为 false。
  const online = (relation === 'self' || relation === 'friends') && isUserOnline(userId);

  return {
    user: {
      id: String(user.id),
      name: String(user.name),
      username: user.username === null ? null : String(user.username),
      bio: user.bio === null ? null : String(user.bio),
      createdAt: Number(user.created_at),
    },
    stats,
    ratings: listRatings(userId),
    ratingHistory: ratingHistoryForUser(userId),
    matches: matches.slice(offset, offset + limit),
    relation,
    online,
  };
}
