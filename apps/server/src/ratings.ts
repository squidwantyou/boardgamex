/**
 * Elo 积分（2026-12-07 升级）
 *
 * 规则（产品口径，写死在框架里，游戏插件不需要实现）：
 * - 每个账号在每个游戏里独立计分，初始 1500。
 * - 每局结束、且至少 2 名真人时结算；单人局、与 AI 的对局、中止局不结算。
 * - K = 40。
 * - 多人局按「赢过每一个排名更靠后的玩家」分别结算：对每一对玩家算一次
 *   期望胜率与实际得分（胜 1 / 平 0.5 / 负 0），两两累加。
 *   4 人局全 1500 开局时，第一名约 +60、最后一名约 -60。
 * - 组队局（`matches.teams` 非空，或游戏声明了 `teamSizes`）**整局不结算**：
 *   队伍名次不等于个人名次，简化为一律不计分。
 * - 名次来源：`match_rankings` 优先；老局回落到 `engine.rankings(state)`；
 *   再回落到 `winner_seat`（赢家第 1，其余并列第 2；平局全员并列第 1）。
 * - 结算写入 `match_rating_changes`，它同时是幂等标记：同一局只结算一次。
 */
import type { GameRating, GameRatingHistory, RatingHistoryPoint } from '@bgx/protocol';
import { db, tx } from './db.js';
import { getGame, listGames } from './games/registry.js';

/** 新账号/新游戏的初始分 */
export const BASE_RATING = 1500;
/** Elo K 因子：产品要求固定 40 */
export const K_FACTOR = 40;
/** 防止极端连败把分数打到负数 */
export const MIN_RATING = 100;

const BOT_PREFIX = 'bot:';
const isBot = (userId: string) => userId.startsWith(BOT_PREFIX);

export interface RatingChange {
  userId: string;
  seat: number;
  before: number;
  after: number;
  delta: number;
}

interface RatingMatchRow {
  id: string;
  game_id: string;
  teams: string | null;
  status: string;
  aborted: number;
  state: string;
  winner_seat: number | null;
  winner_known: number;
  started_at: number | null;
  ended_at: number | null;
}

interface SeatRow {
  seat: number;
  user_id: string;
}

export function ratingOf(userId: string, gameId: string): number {
  const row = db
    .prepare('SELECT rating FROM player_ratings WHERE user_id = ? AND game_id = ?')
    .get(userId, gameId) as { rating: number } | undefined;
  return row ? Number(row.rating) : BASE_RATING;
}

function gameNameOf(gameId: string): string {
  try {
    return getGame(gameId).meta.name;
  } catch {
    return gameId;
  }
}

/**
 * 玩家主页用：每个游戏一行 Elo。
 *
 * 没结算过的游戏也返回（分数 1500、局数 0），这样新账号打开主页就能看到
 * 「每个游戏初始 1500」，而不是一片空白。
 */
export function listRatings(userId: string): GameRating[] {
  const rows = db
    .prepare(
      `SELECT game_id, rating, games, wins, losses, draws, updated_at
         FROM player_ratings
        WHERE user_id = ?`,
    )
    .all(userId) as Array<Record<string, unknown>>;
  const byGame = new Map(rows.map((row) => [String(row.game_id), row]));

  const games = (() => {
    try {
      return listGames().map((game) => ({ id: game.id, name: game.name }));
    } catch {
      return [] as Array<{ id: string; name: string }>;
    }
  })();
  for (const row of rows) {
    const gameId = String(row.game_id);
    if (!games.some((game) => game.id === gameId)) {
      games.push({ id: gameId, name: gameNameOf(gameId) });
    }
  }

  return games.map((game) => {
    const row = byGame.get(game.id);
    return {
      gameId: game.id,
      gameName: game.name,
      rating: row ? Math.round(Number(row.rating)) : BASE_RATING,
      games: row ? Number(row.games) : 0,
      wins: row ? Number(row.wins) : 0,
      losses: row ? Number(row.losses) : 0,
      draws: row ? Number(row.draws) : 0,
      updatedAt: row ? Number(row.updated_at) : 0,
    };
  });
}

/** 玩家主页用：每局结束后的 Elo 变化（matchId → 变化）。 */
export function ratingChangesForUser(
  userId: string,
): Map<string, { before: number; after: number; delta: number }> {
  const rows = db
    .prepare(
      'SELECT match_id, before, after, delta FROM match_rating_changes WHERE user_id = ?',
    )
    .all(userId) as Array<Record<string, unknown>>;
  const map = new Map<string, { before: number; after: number; delta: number }>();
  for (const row of rows) {
    map.set(String(row.match_id), {
      before: Number(row.before),
      after: Number(row.after),
      delta: Number(row.delta),
    });
  }
  return map;
}

/** 个人主页 Elo 走势：每游戏只保留最近这么多个结算点，避免主页数据随对局无限增长。 */
export const RATING_HISTORY_PER_GAME = 30;

/**
 * 玩家在各游戏的近期 Elo 走势（按结算时间升序）。没有结算记录的游戏不出现；
 * 只取 match_rating_changes，不暴露对局 id/对手等私密房信息。
 */
export function ratingHistoryForUser(
  userId: string,
  perGame: number = RATING_HISTORY_PER_GAME,
): GameRatingHistory[] {
  const rows = db
    .prepare(
      `SELECT game_id, before, after, delta, created_at
         FROM match_rating_changes
        WHERE user_id = ?
        ORDER BY created_at ASC, match_id ASC`,
    )
    .all(userId) as Array<Record<string, unknown>>;

  const byGame = new Map<string, RatingHistoryPoint[]>();
  for (const row of rows) {
    const gameId = String(row.game_id);
    const point: RatingHistoryPoint = {
      at: Number(row.created_at),
      rating: Number(row.after),
      delta: Number(row.delta),
    };
    const list = byGame.get(gameId);
    if (list) list.push(point);
    else byGame.set(gameId, [point]);
  }

  const nameOf = (gameId: string): string => {
    try {
      return getGame(gameId).meta.name;
    } catch {
      return gameId;
    }
  };

  return [...byGame.entries()]
    .map(([gameId, points]) => ({
      gameId,
      gameName: nameOf(gameId),
      points: points.slice(-Math.max(1, perGame)),
    }))
    .sort((a, b) => (b.points[b.points.length - 1]?.at ?? 0) - (a.points[a.points.length - 1]?.at ?? 0));
}

/** 每个座位的名次；返回 null 表示这局没有可用的名次信息。 */
function rankBySeat(
  matchId: string,
  row: RatingMatchRow,
  engine: ReturnType<typeof getGame>,
  state: unknown,
): Map<number, number> | null {
  const stored = db
    .prepare('SELECT seat, rank FROM match_rankings WHERE match_id = ?')
    .all(matchId) as Array<{ seat: number; rank: number }>;
  if (stored.length) {
    return new Map(stored.map((entry) => [Number(entry.seat), Number(entry.rank)]));
  }

  if (engine.rankings) {
    try {
      const entries = engine.rankings(state as never);
      if (entries.length) {
        return new Map(entries.map((entry) => [entry.seat, entry.rank]));
      }
    } catch {
      // 老状态与当前引擎不兼容时退回 winner 口径，不让整局结算失败。
    }
  }

  if (row.winner_known) {
    if (row.winner_seat === null) return null; // 平局：调用方按全员并列处理
    const map = new Map<number, number>();
    const seats = db
      .prepare('SELECT seat FROM match_seats WHERE match_id = ?')
      .all(matchId) as Array<{ seat: number }>;
    for (const seat of seats) {
      map.set(Number(seat.seat), Number(seat.seat) === row.winner_seat ? 1 : 2);
    }
    return map;
  }

  try {
    const winner = engine.winner(state as never);
    const map = new Map<number, number>();
    const seats = db
      .prepare('SELECT seat FROM match_seats WHERE match_id = ?')
      .all(matchId) as Array<{ seat: number }>;
    for (const seat of seats) {
      const index = Number(seat.seat);
      map.set(index, winner === null ? 1 : index === winner ? 1 : 2);
    }
    return map;
  } catch {
    return null;
  }
}

/**
 * 结算一局。返回本次结算的分数变化；已结算过/不符合条件时返回空数组。
 * 幂等：`match_rating_changes` 有该局记录就直接返回。
 */
export function settleMatchRatings(matchId: string): RatingChange[] {
  const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as
    | (Record<string, unknown> & RatingMatchRow)
    | undefined;
  if (!row) return [];
  if (row.status !== 'finished' || Number(row.aborted) !== 0) return [];
  if (row.started_at === null) return [];

  // 组队局不结算 Elo：队伍内个人名次没有意义，整局不计分（需求 2026-12-08）。
  if (row.teams != null && String(row.teams).trim() !== '') return [];

  const already = db
    .prepare('SELECT 1 AS hit FROM match_rating_changes WHERE match_id = ? LIMIT 1')
    .get(matchId);
  if (already) return [];

  const engine = getGame(String(row.game_id));
  // 声明了 teamSizes 的游戏即使这一局还没分队，也按组队规则处理，避免等待页外的老房间误结算。
  if (engine.meta.teamSizes?.length) return [];

  const seats = db
    .prepare('SELECT seat, user_id FROM match_seats WHERE match_id = ? ORDER BY seat ASC')
    .all(matchId) as unknown as SeatRow[];
  const humans = seats.filter((seat) => !isBot(seat.user_id));
  // 单人/人机局不结算：Elo 只在真人之间有意义。
  if (humans.length < 2) return [];

  let state: unknown = null;
  try {
    state = JSON.parse(String(row.state));
  } catch {
    state = null;
  }
  const ranks = rankBySeat(matchId, row, engine, state);

  const standings = humans.map((seat) => ({
    userId: seat.user_id,
    seat: Number(seat.seat),
    rank: ranks ? (ranks.get(Number(seat.seat)) ?? 2) : 1,
  }));

  const gameId = String(row.game_id);
  const before = new Map<string, number>();
  for (const standing of standings) {
    before.set(standing.userId, ratingOf(standing.userId, gameId));
  }

  // 两两结算：每个对手一场独立的 Elo 对局。
  const deltas = new Map<string, number>();
  for (const standing of standings) deltas.set(standing.userId, 0);
  for (let i = 0; i < standings.length; i += 1) {
    for (let j = i + 1; j < standings.length; j += 1) {
      const a = standings[i]!;
      const b = standings[j]!;
      const scoreA = a.rank === b.rank ? 0.5 : a.rank < b.rank ? 1 : 0;
      const expectedA =
        1 / (1 + Math.pow(10, (before.get(b.userId)! - before.get(a.userId)!) / 400));
      const delta = K_FACTOR * (scoreA - expectedA);
      deltas.set(a.userId, deltas.get(a.userId)! + delta);
      deltas.set(b.userId, deltas.get(b.userId)! - delta);
    }
  }

  const isDraw = !row.winner_known || row.winner_seat === null;
  const changes: RatingChange[] = [];
  for (const standing of standings) {
    const start = before.get(standing.userId)!;
    const raw = start + deltas.get(standing.userId)!;
    const after = Math.max(MIN_RATING, Math.round(raw));
    changes.push({
      userId: standing.userId,
      seat: standing.seat,
      before: start,
      after,
      delta: after - start,
    });
  }

  const now = Date.now();
  tx(() => {
    // 双重检查：事务内再确认一次，避免并发/重入写出两套分数。
    const double = db
      .prepare('SELECT 1 AS hit FROM match_rating_changes WHERE match_id = ? LIMIT 1')
      .get(matchId);
    if (double) return;

    const insertChange = db.prepare(
      `INSERT INTO match_rating_changes
         (match_id, user_id, game_id, before, after, delta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const upsert = db.prepare(
      `INSERT INTO player_ratings
         (user_id, game_id, rating, games, wins, losses, draws, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(user_id, game_id) DO UPDATE SET
         rating = excluded.rating,
         games = player_ratings.games + 1,
         wins = player_ratings.wins + excluded.wins,
         losses = player_ratings.losses + excluded.losses,
         draws = player_ratings.draws + excluded.draws,
         updated_at = excluded.updated_at`,
    );
    for (const change of changes) {
      const won = !isDraw && Number(row.winner_seat) === change.seat;
      const lost = !isDraw && Number(row.winner_seat) !== change.seat;
      insertChange.run(
        matchId,
        change.userId,
        gameId,
        change.before,
        change.after,
        change.delta,
        now,
      );
      upsert.run(
        change.userId,
        gameId,
        change.after,
        won ? 1 : 0,
        lost ? 1 : 0,
        isDraw ? 1 : 0,
        now,
      );
    }
  });

  return changes;
}

/**
 * 启动时补算历史对局（按结束时间从早到晚）。
 * 返回结算的局数；已结算过的局会被幂等检查跳过，所以可以每次启动都跑。
 */
export function backfillRatings(): number {
  const rows = db
    .prepare(
      `SELECT m.id
         FROM matches m
        WHERE m.status = 'finished' AND m.aborted = 0 AND m.started_at IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM match_rating_changes c WHERE c.match_id = m.id
          )
        ORDER BY COALESCE(m.ended_at, m.created_at) ASC, m.created_at ASC`,
    )
    .all() as Array<{ id: string }>;
  let settled = 0;
  for (const row of rows) {
    try {
      if (settleMatchRatings(row.id).length) settled += 1;
    } catch (error) {
      console.error('[bgx] rating backfill failed', { matchId: row.id, error });
    }
  }
  return settled;
}

/**
 * 一次查出多名玩家在某个游戏里的 Elo（缺省 1500）。
 * 等待页/对局中的玩家列表用；AI 座位不查库，由调用方给 null。
 */
export function ratingsForGame(
  gameId: string,
  userIds: readonly string[],
): Map<string, number> {
  const humans = [...new Set(userIds.filter((id) => id && !isBot(id)))];
  const map = new Map<string, number>(humans.map((id) => [id, BASE_RATING]));
  if (!humans.length) return map;

  const placeholders = humans.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT user_id, rating FROM player_ratings
        WHERE game_id = ? AND user_id IN (${placeholders})`,
    )
    .all(gameId, ...humans) as Array<{ user_id: string; rating: number }>;
  for (const row of rows) map.set(String(row.user_id), Math.round(Number(row.rating)));
  return map;
}

/** 一局已经结算出的 Elo 变化（按座位排序）；未结算/组队局返回空数组。 */
export function ratingChangesForMatch(matchId: string): RatingChange[] {
  const rows = db
    .prepare(
      `SELECT c.user_id, c.before, c.after, c.delta, COALESCE(s.seat, 0) AS seat
         FROM match_rating_changes c
         LEFT JOIN match_seats s ON s.match_id = c.match_id AND s.user_id = c.user_id
        WHERE c.match_id = ?
        ORDER BY seat ASC`,
    )
    .all(matchId) as Array<{
    user_id: string;
    before: number;
    after: number;
    delta: number;
    seat: number;
  }>;
  return rows.map((row) => ({
    userId: String(row.user_id),
    seat: Number(row.seat),
    before: Number(row.before),
    after: Number(row.after),
    delta: Number(row.delta),
  }));
}
