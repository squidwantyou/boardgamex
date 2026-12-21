import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { z } from 'zod';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { registerHttp } from './http.js';
import { listLeaderboards, normalizeLeaderboardLimit } from './leaderboards.js';
import { createUser, db } from './db.js';
import { registerGame } from './games/registry.js';
import type { GamePlugin } from '@bgx/game-kit/server';
import type { GameOptionValues } from '@bgx/protocol';

function makePlugin(id: string) {
  const plugin: GamePlugin<{ done: boolean }, { done: boolean }, { type: 'noop' }, GameOptionValues> = {
    meta: {
      id,
      name: `榜单测试 ${id}`,
      tagline: '仅测试',
      description: '仅测试',
      rules: [],
      minPlayers: 2,
      maxPlayers: 4,
      options: [],
    },
    defaultOptions: {},
    optionSchema: z.record(z.union([z.string(), z.array(z.string())])),
    actionSchema: z.object({ type: z.literal('noop') }),
    actionType: () => 'noop',
    setup: () => ({ done: false }),
    reduce: (state) => ({ ok: true, state, events: [] }),
    resignable: () => false,
    view: (state) => state,
    finished: (state) => state.done,
    winner: () => null,
    turn: () => null,
  };
  return plugin;
}

registerGame(makePlugin('lb-test-a'));
registerGame(makePlugin('lb-test-b'));
registerGame(makePlugin('lb-test-c'));

function putRating(
  userId: string,
  gameId: string,
  rating: number,
  games: number,
  wins = 0,
  losses = 0,
  draws = 0,
): void {
  db.prepare(
    `INSERT INTO player_ratings (user_id, game_id, rating, games, wins, losses, draws, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(userId, gameId, rating, games, wins, losses, draws, 1_700_000_000_000);
}

describe('公开 Elo 排行榜（反馈 #167）', () => {
  let app: FastifyInstance;
  const people = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name) => createUser(name));

  beforeAll(async () => {
    const [a, b, c, d, e, f, g] = people;
    putRating(a!.id, 'lb-test-a', 1620, 10, 7, 2, 1);
    putRating(b!.id, 'lb-test-a', 1580, 8, 5, 3, 0);
    putRating(c!.id, 'lb-test-a', 1580, 9, 6, 3, 0);
    putRating(d!.id, 'lb-test-a', 1520, 3, 2, 1, 0);
    putRating(e!.id, 'lb-test-a', 1480, 4, 2, 2, 0);
    putRating(f!.id, 'lb-test-a', 1440, 5, 2, 3, 0);
    putRating(g!.id, 'lb-test-b', 1550, 1, 1, 0, 0);

    app = Fastify();
    await app.register(cookie);
    await registerHttp(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('按注册表返回每个游戏，Elo 降序、同分按局数降序并截断前 5', () => {
    const boards = listLeaderboards();
    expect(boards.map((board) => board.gameId)).toEqual(['lb-test-a', 'lb-test-b', 'lb-test-c']);

    const [a, b, c] = boards;
    expect(a!.total).toBe(6);
    expect(a!.entries.map((entry) => entry.name)).toEqual(['A', 'C', 'B', 'D', 'E']);
    expect(a!.entries.map((entry) => entry.rating)).toEqual([1620, 1580, 1580, 1520, 1480]);
    expect(a!.entries[0]).toMatchObject({ games: 10, wins: 7, losses: 2, draws: 1 });
    expect(b!.total).toBe(1);
    expect(b!.entries.map((entry) => entry.name)).toEqual(['G']);
    expect(c).toEqual({ gameId: 'lb-test-c', gameName: '榜单测试 lb-test-c', total: 0, entries: [] });
  });

  it('HTTP 返回榜单，支持 limit 且总数不随截断变化', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/leaderboards' });
    expect(res.statusCode).toBe(200);
    const boards = res.json().boards as ReturnType<typeof listLeaderboards>;
    expect(boards[0]!.entries).toHaveLength(5);
    expect(boards[0]!.total).toBe(6);

    const small = await app.inject({ method: 'GET', url: '/api/leaderboards?limit=2' });
    expect(small.statusCode).toBe(200);
    const smallA = (small.json().boards as ReturnType<typeof listLeaderboards>)[0]!;
    expect(smallA.entries.map((entry) => entry.name)).toEqual(['A', 'C']);
    expect(smallA.total).toBe(6);

    expect(normalizeLeaderboardLimit(999)).toBe(500);
    expect(normalizeLeaderboardLimit(Number.NaN)).toBe(5);
  });
});
