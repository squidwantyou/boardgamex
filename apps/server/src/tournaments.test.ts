import { randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createAccount, db, getUser, type UserRow } from './db.js';
import { hashPassword } from './password.js';
import { applyAction, getSummary, startMatch } from './matches.js';
import { registerGame } from './games/registry.js';
import type { GamePlugin } from '@bgx/game-kit/server';
import type { GameOptionValues } from '@bgx/protocol';
import {
  addTeam,
  createTournament,
  createTournamentMatch,
  finishTournament,
  getTournamentView,
  registerForTournament,
  setFinalRanks,
  setFixtureResult,
  startTournament,
  subscribeTournamentBus,
} from './tournaments/service.js';

const ADMIN_ID = 'ugtbkV8Ab3IS';

interface TState {
  finished: boolean;
  winner: number | null;
}

const testPlugin: GamePlugin<TState, { done: boolean }, { type: 'finish' }, GameOptionValues> = {
  meta: {
    id: 'test-tourn',
    name: '比赛测试',
    tagline: '测试',
    description: '测试',
    rules: [],
    minPlayers: 2,
    maxPlayers: 2,
    options: [],
  },
  defaultOptions: {},
  optionSchema: z.object({}),
  actionSchema: z.object({ type: z.literal('finish') }),
  actionType: () => 'finish',
  setup: () => ({ finished: false, winner: null }),
  reduce: (_state, seat) => ({
    ok: true,
    state: { finished: true, winner: seat },
    events: [{ type: 'game_over' }],
  }),
  resignable: () => false,
  view: (state) => ({ done: state.finished }),
  finished: (state) => state.finished,
  winner: (state) => state.winner,
  turn: () => null,
  rankings: (state) => {
    const order = state.winner === 0 ? [0, 1] : [1, 0];
    return order.map((seat, index) => ({ seat, rank: index + 1 }));
  },
};

registerGame(testPlugin);
subscribeTournamentBus();

function ensureAdmin(): UserRow {
  const existing = getUser(ADMIN_ID);
  if (existing) return existing;
  db.prepare(
    'INSERT INTO users (id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(ADMIN_ID, '鱿鱼', 'Want_You', hashPassword('password123'), Date.now());
  return getUser(ADMIN_ID)!;
}

function account(): UserRow {
  const username = `t${randomBytes(4).toString('hex')}`;
  return createAccount(username, hashPassword('password123'), username);
}

function finishFixtureAsHost(fixtureId: string, users: UserRow[]): string {
  const admin = ensureAdmin();
  const row = db
    .prepare('SELECT tournament_id FROM tournament_fixtures WHERE id = ?')
    .get(fixtureId) as { tournament_id: string } | undefined;
  if (!row) throw new Error('fixture missing');
  const view = getTournamentView(admin, row.tournament_id);
  const fixture = view.fixtures.find((entry) => entry.id === fixtureId)!;
  if (!fixture.matchId) throw new Error('match not created');
  const summary = getSummary(fixture.matchId)!;
  const host = users.find((user) => user.id === summary.hostId) ?? users[0]!;
  startMatch(fixture.matchId, host);
  applyAction(fixture.matchId, host, { type: 'finish' }, `a_${randomBytes(4).toString('hex')}`);
  return fixture.matchId;
}

describe('比赛功能', () => {
  beforeEach(() => {
    ensureAdmin();
  });

  it('只有管理员能创建比赛；普通用户不是管理员', () => {
    const other = account();
    const admin = ensureAdmin();
    expect(() =>
      createTournament(other, { name: '越权', format: 'single_elimination', defaultGameId: 'test-tourn' }),
    ).toThrow('只有比赛管理员');
    const created = createTournament(admin, {
      name: '权限测试',
      format: 'single_elimination',
      defaultGameId: 'test-tourn',
      autoCreate: false,
    });
    expect(created.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.stage).toBe('registration');
    expect(getTournamentView(other, created.id).isAdmin).toBe(false);
  });

  it('比赛说明保留换行，名称上限 120、说明上限 5000', () => {
    const admin = ensureAdmin();
    const longDescription = `第一行\n第二行\n${'说明'.repeat(900)}`;
    const longName = '赛'.repeat(120);
    const created = createTournament(admin, {
      name: longName,
      description: longDescription,
      format: 'free',
      defaultGameId: 'test-tourn',
      autoCreate: false,
    });
    const view = getTournamentView(admin, created.id);
    expect(view.name).toHaveLength(120);
    expect(view.description).toContain('第一行\n第二行\n');
    expect(view.description.length).toBeGreaterThan(500);
    expect(view.description.startsWith('第一行\n第二行\n说明说明')).toBe(true);
  });

  it('报名必须注册账号；个人单败自动建房、结算后推进决赛并结束', () => {
    const admin = ensureAdmin();
    const users = [account(), account(), account(), account()];
    const t = createTournament(admin, {
      name: '单败自动',
      format: 'single_elimination',
      defaultGameId: 'test-tourn',
      autoCreate: true,
      matchNote: '单败备注',
    });
    expect(() => registerForTournament({ ...users[0]!, username: null }, t.id, null)).toThrow(
      '报名需要注册账号',
    );
    for (const user of users) registerForTournament(user, t.id, null);

    const started = startTournament(admin, t.id);
    expect(started.fixtures).toHaveLength(3);
    const active = started.fixtures.filter((fixture) => fixture.status === 'active');
    expect(active).toHaveLength(2);
    expect(active.every((fixture) => fixture.matchId)).toBe(true);
    const summary = getSummary(active[0]!.matchId!)!;
    expect(summary.note).toBe('单败备注');
    expect(summary.tournament).toMatchObject({
      id: t.id,
      name: '单败自动',
      fixtureId: active[0]!.id,
    });

    for (const fixture of active) finishFixtureAsHost(fixture.id, users);
    const afterSemis = getTournamentView(admin, t.id);
    const finalFixture = afterSemis.fixtures.find((fixture) => fixture.round === 2)!;
    expect(finalFixture.matchId).toBeTruthy();
    finishFixtureAsHost(finalFixture.id, users);
    const ended = finishTournament(admin, t.id);
    expect(ended.stage).toBe('finished');
    expect(ended.finalRanks.length).toBe(4);
    expect(ended.finalRanks[0]!.rank).toBe(1);
  });

  it('手动建房：带比赛代码与场次才能归入比赛；非选手不能代建', () => {
    const admin = ensureAdmin();
    const [u1, u2, u3] = [account(), account(), account()];
    const t = createTournament(admin, {
      name: '单败手动',
      format: 'single_elimination',
      defaultGameId: 'test-tourn',
      autoCreate: false,
    });
    registerForTournament(u1, t.id, null);
    registerForTournament(u2, t.id, null);
    const started = startTournament(admin, t.id);
    const fixture = started.fixtures[0]!;
    expect(fixture.status).toBe('ready');
    expect(fixture.matchId).toBeNull();
    expect(() =>
      createTournamentMatch({
        user: u3,
        gameId: 'test-tourn',
        tournamentCode: t.code!,
        tournamentFixtureId: fixture.id,
      }),
    ).toThrow('只有这场对局的选手可以创建');
    const match = createTournamentMatch({
      user: u1,
      gameId: 'test-tourn',
      tournamentCode: t.code!,
      tournamentFixtureId: fixture.id,
    });
    expect(match.tournament?.id).toBe(t.id);
    expect(match.tournament?.fixtureId).toBe(fixture.id);
    const after = getTournamentView(admin, t.id);
    expect(after.fixtures.find((entry) => entry.id === fixture.id)!.matchId).toBe(match.id);
  });

  it('改判会回滚下游：清空决赛对局并解除比赛关联', () => {
    const admin = ensureAdmin();
    const users = [account(), account(), account(), account()];
    const t = createTournament(admin, {
      name: '改判回滚',
      format: 'single_elimination',
      defaultGameId: 'test-tourn',
      autoCreate: false,
    });
    for (const user of users) registerForTournament(user, t.id, null);
    const started = startTournament(admin, t.id);
    const semis = started.fixtures.filter((fixture) => fixture.round === 1);
    for (const semi of semis) setFixtureResult(admin, t.id, semi.id, semi.home!.key);
    let view = getTournamentView(admin, t.id);
    const finalFixture = view.fixtures.find((fixture) => fixture.round === 2)!;
    expect(finalFixture.status).toBe('ready');
    const finalEntry = view.entries.find((entry) => entry.id === finalFixture.home!.key)!;
    const finalUser = getUser(finalEntry.userId)!;
    const finalMatch = createTournamentMatch({
      user: finalUser,
      gameId: 'test-tourn',
      tournamentCode: t.code!,
      tournamentFixtureId: finalFixture.id,
    });
    expect(getSummary(finalMatch.id)!.tournament?.id).toBe(t.id);

    setFixtureResult(admin, t.id, semis[0]!.id, semis[0]!.away!.key);
    view = getTournamentView(admin, t.id);
    const rolledBack = view.fixtures.find((fixture) => fixture.id === finalFixture.id)!;
    expect(rolledBack.matchId).toBeNull();
    expect(rolledBack.home?.key).toBe(semis[0]!.away!.key);
    expect(getSummary(finalMatch.id)!.tournament ?? null).toBeNull();
  });

  it('自由模式：选手带比赛代码建房，管理员填最终名次后结束', () => {
    const admin = ensureAdmin();
    const [u1, u2] = [account(), account()];
    const t = createTournament(admin, {
      name: '自由模式',
      format: 'free',
      participantType: 'solo',
      defaultGameId: 'test-tourn',
      matchNote: '自由局',
    });
    registerForTournament(u1, t.id, null);
    registerForTournament(u2, t.id, null);
    startTournament(admin, t.id);
    const match = createTournamentMatch({
      user: u1,
      gameId: 'test-tourn',
      tournamentCode: t.code!,
    });
    expect(match.tournament?.id).toBe(t.id);
    expect(match.note).toBe('自由局');
    const view = getTournamentView(admin, t.id);
    const e1 = view.entries.find((entry) => entry.userId === u1.id)!;
    const e2 = view.entries.find((entry) => entry.userId === u2.id)!;
    setFinalRanks(admin, t.id, [
      { key: e1.id, rank: 1, note: '冠军' },
      { key: e2.id, rank: 2, note: '' },
    ]);
    const ended = finishTournament(admin, t.id);
    expect(ended.stage).toBe('finished');
    expect(ended.finalRanks.map((rank) => rank.rank)).toEqual([1, 2]);
    expect(ended.finalRanks[0]!.note).toBe('冠军');
  });

  it('团队擂台：两队按队员顺序车轮战，胜者留台', () => {
    const admin = ensureAdmin();
    const users = [account(), account(), account(), account()];
    const t = createTournament(admin, {
      name: '擂台',
      format: 'team_arena',
      participantType: 'team',
      autoCreate: false,
      defaultGameId: 'test-tourn',
    });
    let view = addTeam(admin, t.id, '甲队');
    view = addTeam(admin, t.id, '乙队');
    const [teamA, teamB] = view.teams;
    registerForTournament(users[0]!, t.id, teamA!.id);
    registerForTournament(users[1]!, t.id, teamA!.id);
    registerForTournament(users[2]!, t.id, teamB!.id);
    registerForTournament(users[3]!, t.id, teamB!.id);
    const started = startTournament(admin, t.id);
    expect(started.fixtures).toHaveLength(1);
    const first = started.fixtures[0]!;
    expect(first.home?.key).toBe(started.entries.find((entry) => entry.userId === users[0]!.id)!.id);
    expect(first.away?.key).toBe(started.entries.find((entry) => entry.userId === users[2]!.id)!.id);

    setFixtureResult(admin, t.id, first.id, first.home!.key);
    view = getTournamentView(admin, t.id);
    expect(view.fixtures).toHaveLength(2);
    const second = view.fixtures[1]!;
    expect(second.home?.key).toBe(first.home!.key);
    expect(second.away?.key).toBe(view.entries.find((entry) => entry.userId === users[3]!.id)!.id);
  });
});
