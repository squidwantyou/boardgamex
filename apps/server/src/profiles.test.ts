import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser, db } from './db.js';
import { getPlayerProfile } from './profiles.js';
import { registerHttp } from './http.js';

function insertFinished(
  id: string,
  hostId: string,
  guestId: string,
  options: {
    at: number;
    visibility?: 'public' | 'private';
    winnerSeat?: number | null;
  },
): void {
  const { at, visibility = 'public', winnerSeat = 0 } = options;
  db.prepare(
    `INSERT INTO matches (id, game_id, host_id, status, visibility, state,
                          winner_seat, winner_known, seq, created_at, started_at, ended_at)
     VALUES (?, 'reversi', ?, 'finished', ?, '', ?, 1, 1, ?, ?, ?)`,
  ).run(id, hostId, visibility, winnerSeat, at, at, at);
  const insertSeat = db.prepare(
    'INSERT INTO match_seats (match_id, seat, user_id, name, joined_at) VALUES (?, ?, ?, ?, ?)',
  );
  insertSeat.run(id, 0, hostId, '房主', at);
  insertSeat.run(id, 1, guestId, '客人', at);
}

describe('个人主页历史对局分页（B48）', () => {
  it('默认只返回最近 50 局，统计仍按全量', () => {
    const host = createUser('分页房主');
    const guest = createUser('分页客人');
    for (let i = 0; i < 55; i += 1) {
      insertFinished(`p-${i}`, host.id, guest.id, { at: 1_700_000_000_000 + i * 1000 });
    }

    const first = getPlayerProfile(host.id, host.id);
    expect(first.matches).toHaveLength(50);
    expect(first.stats.total).toBe(55);
    expect(first.stats.wins).toBe(55);
    expect(first.matches[0]!.matchId).toBe('p-54');
    expect(first.matches[49]!.matchId).toBe('p-5');

    const rest = getPlayerProfile(host.id, host.id, { offset: 50, limit: 50 });
    expect(rest.matches.map((match) => match.matchId)).toEqual(['p-4', 'p-3', 'p-2', 'p-1', 'p-0']);
    expect(rest.stats.total).toBe(55);
    expect(rest.stats.wins).toBe(55);
  });

  it('limit 上限 200、offset 越界为空，且私密对局只对参与者可见', () => {
    const host = createUser('隐私房主');
    const guest = createUser('隐私客人');
    const outsider = createUser('路人');
    for (let i = 0; i < 3; i += 1) {
      insertFinished(`v-${i}`, host.id, guest.id, { at: 1_700_100_000_000 + i * 1000 });
    }
    insertFinished('v-private', host.id, guest.id, {
      at: 1_700_100_009_000,
      visibility: 'private',
    });

    const own = getPlayerProfile(host.id, host.id, { limit: 999 });
    expect(own.matches).toHaveLength(4);
    expect(own.stats.total).toBe(4);

    const visitor = getPlayerProfile(host.id, outsider.id);
    expect(visitor.matches).toHaveLength(3);
    expect(visitor.matches.some((match) => match.matchId === 'v-private')).toBe(false);
    expect(visitor.stats.total).toBe(3);

    const beyond = getPlayerProfile(host.id, host.id, { offset: 100 });
    expect(beyond.matches).toHaveLength(0);
    expect(beyond.stats.total).toBe(4);
  });
});

describe('个人主页 Elo 走势（B49）', () => {
  it('按游戏分组、按结算时间升序、每游戏只留最近 30 个点，且不暴露 matchId', () => {
    const host = createUser('走势房主');
    const guest = createUser('走势客人');
    const base = 1_700_300_000_000;
    for (let i = 0; i < 35; i += 1) {
      insertFinished(`e-${i}`, host.id, guest.id, { at: base + i * 1000 });
      db.prepare(
        `INSERT INTO match_rating_changes (match_id, user_id, game_id, before, after, delta, created_at)
         VALUES (?, ?, 'reversi', ?, ?, ?, ?)`,
      ).run(`e-${i}`, host.id, 1500 + i * 10, 1510 + i * 10, 10, base + i * 1000);
    }
    // 另一个游戏只有一个点：应单独成组
    db.prepare(
      `INSERT INTO match_rating_changes (match_id, user_id, game_id, before, after, delta, created_at)
       VALUES (?, ?, 'yatzy', ?, ?, ?, ?)`,
    ).run('e-0', guest.id, 1500, 1490, -10, base + 999_000);

    const profile = getPlayerProfile(host.id, host.id);
    expect(profile.ratingHistory).toHaveLength(1);
    const reversi = profile.ratingHistory[0]!;
    expect(reversi.gameId).toBe('reversi');
    expect(reversi.gameName).toBe('reversi');
    expect(reversi.points).toHaveLength(30);
    expect(reversi.points[0]).toEqual({ at: base + 5000, rating: 1560, delta: 10 });
    expect(reversi.points[29]).toEqual({ at: base + 34_000, rating: 1850, delta: 10 });
    expect(Object.keys(reversi.points[0]!).sort()).toEqual(['at', 'delta', 'rating']);

    // 客人只在另一游戏有 1 个点：应单独成组
    const guestProfile = getPlayerProfile(guest.id, guest.id);
    expect(guestProfile.ratingHistory.map((entry) => entry.gameId)).toEqual(['yatzy']);
    expect(guestProfile.ratingHistory[0]!.points).toEqual([
      { at: base + 999_000, rating: 1490, delta: -10 },
    ]);
  });
});

describe('GET /api/users/:id 分页参数', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify();
    await app.register(cookie);
    await registerHttp(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('limit/offset 透传，非法值回落默认', async () => {
    const host = createUser('HTTP房主');
    const guest = createUser('HTTP客人');
    for (let i = 0; i < 55; i += 1) {
      insertFinished(`h-${i}`, host.id, guest.id, { at: 1_700_200_000_000 + i * 1000 });
    }

    const res = await app.inject({
      method: 'GET',
      url: `/api/users/${host.id}?limit=10&offset=5`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.matches).toHaveLength(10);
    expect(body.stats.total).toBe(55);
    expect(body.matches[0].matchId).toBe('h-49');

    const fallback = await app.inject({
      method: 'GET',
      url: `/api/users/${host.id}?limit=abc`,
    });
    expect(fallback.json().matches).toHaveLength(50);
  });
});
