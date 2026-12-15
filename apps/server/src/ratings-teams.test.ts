import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser, db, setUserBio } from './db.js';
import {
  applyAction,
  buildView,
  createMatch,
  getSummary,
  joinMatch,
  leaveMatch,
  reorderSeats,
  setReady,
  setTeams,
  startMatch,
} from './matches.js';
import { getGame, registerGame } from './games/registry.js';
import { getPlayerProfile } from './profiles.js';
import { BASE_RATING, settleMatchRatings } from './ratings.js';
import type { GamePlugin } from '@bgx/game-kit/server';
import type { GameOptionValues } from '@bgx/protocol';

interface TestState {
  finished: boolean;
  winner: number | null;
  order: number[];
}

type TestAction = { type: 'finish'; order: number[] };

function makePlugin(id: string, extra: { teamSizes?: number[]; min?: number; max?: number } = {}) {
  const plugin: GamePlugin<TestState, { done: boolean }, TestAction, GameOptionValues> = {
    meta: {
      id,
      name: `测试游戏 ${id}`,
      tagline: '仅测试',
      description: '仅测试',
      rules: [],
      minPlayers: extra.min ?? 2,
      maxPlayers: extra.max ?? 4,
      ...(extra.teamSizes ? { teamSizes: extra.teamSizes } : {}),
      options: [],
    },
    defaultOptions: {},
    optionSchema: z.record(z.union([z.string(), z.array(z.string())])),
    actionSchema: z.object({ type: z.literal('finish'), order: z.array(z.number().int()) }),
    actionType: () => 'finish',
    setup: () => ({ finished: false, winner: null, order: [] }),
    reduce: (_state, _seat, action) => ({
      ok: true,
      state: { finished: true, winner: action.order[0] ?? null, order: action.order },
      events: [{ type: 'game_over' }],
    }),
    resignable: () => false,
    view: (state) => ({ done: state.finished }),
    finished: (state) => state.finished,
    winner: (state) => state.winner,
    turn: () => null,
    rankings: (state) => state.order.map((seat, index) => ({ seat, rank: index + 1 })),
  };
  return plugin;
}

registerGame(makePlugin('test-elo'));
registerGame(makePlugin('test-team', { teamSizes: [2, 2] }));
registerGame(makePlugin('test-solo', { min: 1, max: 1 }));

function settleOrder(
  matchId: string,
  user: ReturnType<typeof createUser>,
  order: number[],
) {
  // 让 order 里的第一个座位赢；reduce 由引擎按 order 定义名次。
  return applyAction(matchId, user, { type: 'finish', order }, `a-${matchId}-${user.id}`);
}

function quickMatch(gameId: string, players: ReturnType<typeof createUser>[]) {
  const summary = createMatch(gameId, players[0]!, 'public', {});
  for (const player of players.slice(1)) {
    joinMatch(summary.id, player);
    setReady(summary.id, player, true);
  }
  startMatch(summary.id, players[0]!);
  return summary.id;
}

describe('Elo 结算', () => {
  it('2 人局：赢家 +20，输家 -20，初始 1500', () => {
    const a = createUser('甲');
    const b = createUser('乙');
    const id = quickMatch('test-elo', [a, b]);
    settleOrder(id, a, [0, 1]);

    const profile = getPlayerProfile(a.id, a.id);
    const rating = profile.ratings.find((entry) => entry.gameId === 'test-elo')!;
    expect(rating.rating).toBe(1520);
    expect(rating.games).toBe(1);
    expect(rating.wins).toBe(1);
    expect(profile.matches[0]!.ratingDelta).toBe(20);

    const loser = getPlayerProfile(b.id, b.id);
    expect(loser.ratings.find((entry) => entry.gameId === 'test-elo')!.rating).toBe(1480);
    expect(loser.matches[0]!.ratingDelta).toBe(-20);
  });

  it('4 人局按名次两两结算：+60/+20/-20/-60，且只结算一次', () => {
    const players = ['一', '二', '三', '四'].map((name) => createUser(name));
    const id = quickMatch('test-elo', players);
    settleOrder(id, players[0]!, [0, 1, 2, 3]);

    const deltas = players.map(
      (player) => getPlayerProfile(player.id, player.id).matches[0]!.ratingDelta,
    );
    expect(deltas).toEqual([60, 20, -20, -60]);

    // 幂等：重复调用不会再加分。
    expect(settleMatchRatings(id)).toEqual([]);
    expect(
      getPlayerProfile(players[0]!.id, null).ratings.find(
        (entry) => entry.gameId === 'test-elo',
      )!.rating,
    ).toBe(1560);
  });

  it('平局：所有人同分变化（这里 rank 全 1）', () => {
    const a = createUser('平甲');
    const b = createUser('平乙');
    const id = quickMatch('test-elo', [a, b]);
    // 手动写平局：winner_known=1 且 winner_seat=NULL
    db.prepare(
      "UPDATE matches SET status = 'finished', winner_seat = NULL, winner_known = 1, ended_at = ? WHERE id = ?",
    ).run(Date.now(), id);
    const changes = settleMatchRatings(id);
    expect(changes.map((change) => change.delta)).toEqual([0, 0]);
  });

  it('单人局/中止局不结算', () => {
    const solo = createUser('独');
    const id = createMatch('test-solo', solo, 'public', {}).id;
    startMatch(id, solo);
    settleOrder(id, solo, [0]);
    const soloRating = getPlayerProfile(solo.id, solo.id).ratings.find(
      (entry) => entry.gameId === 'test-solo',
    )!;
    expect(soloRating.rating).toBe(BASE_RATING);
    expect(soloRating.games).toBe(0);
  });
});

describe('房主调整座位顺序', () => {
  it('按 userId 重排，座位号连续', () => {
    const a = createUser('房');
    const b = createUser('乙');
    const c = createUser('丙');
    const id = createMatch('test-elo', a, 'public', {}).id;
    joinMatch(id, b);
    joinMatch(id, c);

    reorderSeats(id, a, [c.id, a.id, b.id]);
    const summary = getSummary(id)!;
    expect(summary.players.map((player) => player.userId)).toEqual([c.id, a.id, b.id]);
    expect(summary.hostId).toBe(a.id);
  });

  it('非房主/缺人/重复座位都会被拒绝', () => {
    const a = createUser('房2');
    const b = createUser('乙2');
    const id = createMatch('test-elo', a, 'public', {}).id;
    joinMatch(id, b);

    expect(() => reorderSeats(id, b, [b.id, a.id])).toThrowError(/只有房主/);
    expect(() => reorderSeats(id, a, [a.id])).toThrowError(/座位/);
    expect(() => reorderSeats(id, a, [a.id, a.id])).toThrowError(/座位/);
  });
});

describe('组队接口（框架层）', () => {
  it('支持组队的游戏人数固定为各队之和', () => {
    const a = createUser('队甲');
    const summary = createMatch('test-team', a, 'public', {});
    expect(summary.expectedPlayers).toBe(4);
  });

  it('分好队才能开局，开局后 view 带 teams，玩家带 team', () => {
    const players = ['甲', '乙', '丙', '丁'].map((name) => createUser(name));
    const summary = createMatch('test-team', players[0]!, 'public', {});
    for (const player of players.slice(1)) joinMatch(summary.id, player);

    expect(() => startMatch(summary.id, players[0]!)).toThrowError(/分队/);

    setTeams(summary.id, players[0]!, [
      { name: '红队', seats: [0, 1] },
      { name: '蓝队', seats: [2, 3] },
    ]);
    for (const player of players.slice(1)) setReady(summary.id, player, true);
    startMatch(summary.id, players[0]!);

    const view = buildView(summary.id, players[0]!.id);
    expect(view.teams).toEqual([
      { id: 0, name: '红队', seats: [0, 1] },
      { id: 1, name: '蓝队', seats: [2, 3] },
    ]);
    expect(view.you.team).toBe(0);
    expect(view.players.map((player) => player.team)).toEqual([0, 0, 1, 1]);
  });

  it('队伍人数不对会被拒绝；玩家离席会清空分队', () => {
    const a = createUser('队房');
    const b = createUser('队乙');
    const id = createMatch('test-team', a, 'public', {}).id;
    joinMatch(id, b);

    expect(() => setTeams(id, a, [{ seats: [0] }, { seats: [1] }])).toThrowError(/队伍/);

    const c = createUser('队丙');
    const d = createUser('队丁');
    joinMatch(id, c);
    joinMatch(id, d);
    setTeams(id, a, [{ seats: [0, 1] }, { seats: [2, 3] }]);
    expect(getSummary(id)!.teams).not.toBeNull();

    leaveMatch(id, d);
    expect(getSummary(id)!.teams).toBeNull();
  });
});

describe('自我介绍', () => {
  it('清洗控制字符、压缩空白、按 100 字截断', () => {
    const user = createUser('简介');
    const saved = setUserBio(user.id, `  hello\n\nworld ${'字'.repeat(120)}  `);
    expect(saved.bio!.startsWith('hello world 字')).toBe(true);
    expect(Array.from(saved.bio!).length).toBe(100);
    expect(setUserBio(user.id, '   ').bio).toBeNull();
  });

  it('主页返回 bio', () => {
    const user = createUser('简介2');
    setUserBio(user.id, '喜欢四季物语');
    expect(getPlayerProfile(user.id, null).user.bio).toBe('喜欢四季物语');
  });
});

describe('初始化检查', () => {
  it('新游戏也能拿到默认 Elo=1500', () => {
    const user = createUser('新人');
    expect(BASE_RATING).toBe(1500);
    const fresh = getPlayerProfile(user.id, null).ratings.find(
      (entry) => entry.gameId === 'test-elo',
    )!;
    expect(fresh.rating).toBe(BASE_RATING);
    expect(fresh.games).toBe(0);
    expect(getGame('test-elo').meta.teamSizes).toBeUndefined();
  });
});

describe('对局里的 Elo 展示', () => {
  it('等待页玩家列表带当前游戏 Elo，终局后带本局变化', () => {
    const a = createUser('分甲');
    const b = createUser('分乙');
    const first = quickMatch('test-elo', [a, b]);
    settleOrder(first, a, [0, 1]);

    const finishedView = buildView(first, a.id);
    expect(finishedView.ratingChanges!.map((change) => change.delta)).toEqual([20, -20]);
    expect(finishedView.ratingChanges![0]!.after).toBe(1520);
    expect(finishedView.players.map((player) => player.rating)).toEqual([1520, 1480]);
    expect(finishedView.players.map((player) => player.ratingDelta)).toEqual([20, -20]);

    const second = createMatch('test-elo', a, 'public', {}).id;
    joinMatch(second, b);
    const waiting = buildView(second, a.id);
    expect(waiting.ratingChanges).toBeNull();
    expect(waiting.players.map((player) => player.rating)).toEqual([1520, 1480]);
    expect(waiting.players.map((player) => player.ratingDelta)).toEqual([null, null]);
  });

  it('组队局结束后不结算 Elo，view 里也没有变化', () => {
    const players = ['团甲', '团乙', '团丙', '团丁'].map((name) => createUser(name));
    const summary = createMatch('test-team', players[0]!, 'public', {});
    for (const player of players.slice(1)) {
      joinMatch(summary.id, player);
      setReady(summary.id, player, true);
    }
    setTeams(summary.id, players[0]!, [{ seats: [0, 1] }, { seats: [2, 3] }]);
    startMatch(summary.id, players[0]!);
    settleOrder(summary.id, players[0]!, [0, 2, 1, 3]);

    const view = buildView(summary.id, players[0]!.id);
    expect(view.status).toBe('finished');
    expect(view.ratingChanges).toBeNull();
    expect(view.players.map((player) => player.ratingDelta)).toEqual([null, null, null, null]);
    expect(settleMatchRatings(summary.id)).toEqual([]);

    for (const player of players) {
      const rating = getPlayerProfile(player.id, player.id).ratings.find(
        (entry) => entry.gameId === 'test-team',
      )!;
      expect(rating.rating).toBe(BASE_RATING);
      expect(rating.games).toBe(0);
    }
  });
});
