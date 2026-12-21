/**
 * 公开 Elo 排行榜。
 *
 * 只读取 player_ratings 里已经结算过的真人账号；默认每个游戏取前 5 名，
 * 独立榜单页可以一次取到 500 名（当前全部玩家规模之上）。
 * 榜单不暴露私密对局，也不参与任何结算逻辑。
 */
import type { EloLeaderboard, EloLeaderboardEntry } from '@bgx/protocol';
import { db } from './db.js';
import { listGames } from './games/registry.js';

export const DEFAULT_LEADERBOARD_LIMIT = 5;
const MAX_LEADERBOARD_LIMIT = 500;

/** 把调用方传入的名次数量收敛到 1..500；非法值回落到默认 5。 */
export function normalizeLeaderboardLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_LEADERBOARD_LIMIT;
  return Math.max(1, Math.min(MAX_LEADERBOARD_LIMIT, Math.trunc(limit)));
}

/**
 * 每个已注册游戏一个榜单（按注册表展示顺序），没有结算过真人局也返回空榜。
 * 排序：Elo 高者在前；同分时局数多者在前，再按昵称/userId 稳定排序。
 */
export function listLeaderboards(limit = DEFAULT_LEADERBOARD_LIMIT): EloLeaderboard[] {
  const top = normalizeLeaderboardLimit(limit);
  const games = (() => {
    try {
      return listGames().map((game) => ({ id: game.id, name: game.name }));
    } catch {
      return [] as Array<{ id: string; name: string }>;
    }
  })();

  const topRows = db.prepare(
    `SELECT r.user_id, u.name, r.rating, r.games, r.wins, r.losses, r.draws
       FROM player_ratings r
       JOIN users u ON u.id = r.user_id
      WHERE r.game_id = ?
        AND r.games > 0
        AND r.user_id NOT LIKE 'bot:%'
      ORDER BY r.rating DESC, r.games DESC, u.name COLLATE NOCASE ASC, r.user_id ASC
      LIMIT ?`,
  );
  const countRow = db.prepare(
    `SELECT COUNT(*) AS total
       FROM player_ratings
      WHERE game_id = ?
        AND games > 0
        AND user_id NOT LIKE 'bot:%'`,
  );

  return games.map((game) => {
    const entries = topRows.all(game.id, top) as Array<Record<string, unknown>>;
    const counted = countRow.get(game.id) as { total: number } | undefined;
    return {
      gameId: game.id,
      gameName: game.name,
      total: Number(counted?.total ?? 0),
      entries: entries.map(
        (row): EloLeaderboardEntry => ({
          userId: String(row.user_id),
          name: String(row.name),
          rating: Math.round(Number(row.rating)),
          games: Number(row.games),
          wins: Number(row.wins),
          losses: Number(row.losses),
          draws: Number(row.draws),
        }),
      ),
    };
  });
}
