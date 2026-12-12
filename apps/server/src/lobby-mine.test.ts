import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  abortMatch,
  createMatch,
  joinMatch,
  leaveMatch,
  listMatches,
  listMatchesForUser,
  setExpectedPlayers,
  startMatch,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin } from './games/yatzy/index.js';
import { registerHttp } from './http.js';
import { resetPresence } from './presence.js';

registerGame(plugin);

const idsOf = (userId: string) => listMatchesForUser(userId).map((match) => match.id);

describe('大厅「你的对局」：私密房关掉页面也能回来', () => {
  it('私密房只有坐着的人看得到，公开大厅仍然不列', () => {
    const host = createUser('房主');
    const guestUser = createUser('路人');
    const match = createMatch('yatzy', host, 'private', {});

    expect(idsOf(host.id)).toEqual([match.id]);
    expect(idsOf(guestUser.id)).toEqual([]);
    // 大厅的公开列表行为不变：私密房不进去。
    expect(listMatches('all').some((entry) => entry.id === match.id)).toBe(false);
  });

  it('公开房入座后每个座位玩家都能在我的对局里看到', () => {
    const host = createUser('房主');
    const other = createUser('入座者');
    const match = createMatch('yatzy', host, 'public', {});
    setExpectedPlayers(match.id, host, 2);
    joinMatch(match.id, other);

    expect(idsOf(host.id)).toContain(match.id);
    expect(idsOf(other.id)).toContain(match.id);
    const mine = listMatchesForUser(other.id).find((entry) => entry.id === match.id)!;
    expect(mine.playerCount).toBe(2);
    expect(mine.players.map((player) => player.name)).toContain('入座者');
  });

  it('开局后仍然可回到对局，且进行中的排在前面的', () => {
    const host = createUser('房主');
    const waiting = createMatch('yatzy', host, 'private', {});
    const active = createMatch('yatzy', host, 'private', {});
    startMatch(active.id, host);

    const mine = listMatchesForUser(host.id);
    expect(mine.map((entry) => entry.id)).toEqual([active.id, waiting.id]);
    expect(mine.map((entry) => entry.status)).toEqual(['active', 'waiting']);
  });

  it('房间解散后从我的对局里消失', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'private', {});
    expect(idsOf(host.id)).toEqual([match.id]);

    abortMatch(match.id, host);
    expect(idsOf(host.id)).toEqual([]);
  });

  it('等待中退出的人自己不再看到，房主还留着', () => {
    const host = createUser('房主');
    const other = createUser('先走的人');
    const match = createMatch('yatzy', host, 'public', {});
    setExpectedPlayers(match.id, host, 2);
    joinMatch(match.id, other);

    leaveMatch(match.id, other);
    expect(idsOf(other.id)).toEqual([]);
    expect(idsOf(host.id)).toEqual([match.id]);
  });

  it('没坐下的人（旁观）不会出现在我的对局里', () => {
    const host = createUser('房主');
    const watcher = createUser('旁观者');
    const match = createMatch('yatzy', host, 'public', {});
    expect(idsOf(watcher.id)).toEqual([]);
    expect(idsOf(host.id)).toEqual([match.id]);
  });
});

describe('GET /api/matches 附带 mine', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    resetPresence();
    app = Fastify();
    await app.register(cookie);
    await registerHttp(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  async function guest(): Promise<{ id: string; cookie: string }> {
    const res = await app.inject({ method: 'GET', url: '/api/me' });
    const setCookie = res.cookies[0]!;
    return { id: res.json().user.id, cookie: `${setCookie.name}=${setCookie.value}` };
  }

  it('带 cookie 时返回自己坐着的房（含私密），没 cookie 时 mine 为空', async () => {
    const owner = await guest();
    const stranger = await guest();

    const created = await app.inject({
      method: 'POST',
      url: '/api/matches',
      headers: { cookie: owner.cookie },
      payload: { gameId: 'yatzy', visibility: 'private', options: {} },
    });
    expect(created.statusCode).toBe(200);
    const matchId = created.json().match.id as string;

    const ownerList = await app.inject({
      method: 'GET',
      url: '/api/matches',
      headers: { cookie: owner.cookie },
    });
    expect(ownerList.statusCode).toBe(200);
    expect(ownerList.json().mine.map((entry: { id: string }) => entry.id)).toEqual([matchId]);
    // 私密房不会因为「我的对局」泄露到公开列表。
    expect(ownerList.json().matches.some((entry: { id: string }) => entry.id === matchId)).toBe(
      false,
    );

    const strangerList = await app.inject({
      method: 'GET',
      url: '/api/matches',
      headers: { cookie: stranger.cookie },
    });
    expect(strangerList.json().mine).toEqual([]);

    const anonymous = await app.inject({ method: 'GET', url: '/api/matches' });
    expect(anonymous.statusCode).toBe(200);
    expect(anonymous.json().mine).toEqual([]);
  });
});
