import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  buildView,
  createMatch,
  getSummary,
  joinMatch,
  setExpectedPlayers,
  setReady,
  setTeams,
  startMatch,
  updateMatchOptions,
} from './matches.js';
import { registerGame } from './games/registry.js';
import type { GamePlugin } from '@bgx/game-kit/server';
import type { GameOptionValues, TeamInfo } from '@bgx/protocol';

interface ModeState {
  finished: boolean;
  winner: number | null;
  order: number[];
  teams: TeamInfo[] | null;
}

type ModeAction = { type: 'finish'; order: number[] };

/** 组队能力由本局选项动态开启的测试游戏：mode=team 时 2v2，solo 时 2–4 人个人赛。 */
const modePlugin: GamePlugin<ModeState, { done: boolean; teams: TeamInfo[] | null }, ModeAction, GameOptionValues> = {
  meta: {
    id: 'test-team-mode',
    name: '动态组队测试',
    tagline: '仅测试',
    description: '仅测试',
    rules: [],
    minPlayers: 2,
    maxPlayers: 4,
    options: [
      {
        id: 'mode',
        label: '对局模式',
        type: 'select',
        default: 'solo',
        choices: [
          { value: 'solo', label: '个人赛' },
          { value: 'team', label: '2v2' },
        ],
      },
    ],
  },
  defaultOptions: { mode: 'solo' },
  optionSchema: z.object({ mode: z.enum(['solo', 'team']) }),
  actionSchema: z.object({ type: z.literal('finish'), order: z.array(z.number().int()) }),
  actionType: () => 'finish',
  teamSizes: (options) => (options.mode === 'team' ? [2, 2] : null),
  setup: (_playerCount, _options, _rng, ctx) => ({
    finished: false,
    winner: null,
    order: [],
    teams: ctx?.teams ?? null,
  }),
  reduce: (_state, _seat, action) => ({
    ok: true,
    state: { finished: true, winner: action.order[0] ?? null, order: action.order, teams: null },
    events: [{ type: 'game_over' }],
  }),
  resignable: () => false,
  view: (state) => ({ done: state.finished, teams: state.teams }),
  finished: (state) => state.finished,
  winner: (state) => state.winner,
  turn: () => null,
  rankings: (state) => state.order.map((seat, index) => ({ seat, rank: index + 1 })),
};

registerGame(modePlugin);

function seatPlayers(count: number) {
  const players = Array.from({ length: count }, (_, index) => createUser(`动态${index}`));
  const summary = createMatch('test-team-mode', players[0]!, 'public', {});
  for (const player of players.slice(1)) {
    joinMatch(summary.id, player);
    setReady(summary.id, player, true);
  }
  return { players, id: summary.id };
}

describe('按选项动态组队', () => {
  it('mode=team 时人数锁定为 2v2 的总人数，并按分队启动', () => {
    const players = ['动态甲', '动态乙', '动态丙', '动态丁'].map((name) => createUser(name));
    const summary = createMatch('test-team-mode', players[0]!, 'public', { mode: 'team' });
    expect(summary.expectedPlayers).toBe(4);
    expect(summary.teamSizes).toEqual([2, 2]);
    for (const player of players.slice(1)) joinMatch(summary.id, player);
    const id = summary.id;

    expect(() => startMatch(id, players[0]!)).toThrowError(/分队/);
    setTeams(id, players[0]!, [
      { name: '红队', seats: [0, 1] },
      { name: '蓝队', seats: [2, 3] },
    ]);
    for (const player of players.slice(1)) setReady(id, player, true);
    startMatch(id, players[0]!);

    const view = buildView(id, players[0]!.id);
    expect(view.teamSizes).toEqual([2, 2]);
    expect(view.you.team).toBe(0);
    expect(view.players.map((player) => player.team)).toEqual([0, 0, 1, 1]);
    expect(view.game.teams).toEqual([
      { id: 0, name: '红队', seats: [0, 1] },
      { id: 1, name: '蓝队', seats: [2, 3] },
    ]);
  });

  it('mode=solo 时人数不锁定、无需分队', () => {
    const { players, id } = seatPlayers(2);
    const summary = getSummary(id)!;
    expect(summary.expectedPlayers).toBe(2);
    expect(summary.teamSizes).toBeNull();

    startMatch(id, players[0]!);
    const view = buildView(id, players[0]!.id);
    expect(view.teamSizes).toBeNull();
    expect(view.you.team).toBeNull();
  });

  it('team 模式拒绝房主改人数', () => {
    const host = createUser('锁定房主');
    const summary = createMatch('test-team-mode', host, 'public', { mode: 'team' });
    expect(() => setExpectedPlayers(summary.id, host, 2)).toThrowError(/组队/);
  });

  it('切换队伍结构会清空旧分队，切回个人赛后人数恢复可调', () => {
    const { players, id } = seatPlayers(4);
    updateMatchOptions(id, players[0]!, { mode: 'team' });
    setTeams(id, players[0]!, [{ seats: [0, 1] }, { seats: [2, 3] }]);
    expect(getSummary(id)!.teams).not.toBeNull();

    // 4 人房切成个人赛：旧分队必须清掉，人数也不再被 2v2 锁定。
    updateMatchOptions(id, players[0]!, { mode: 'solo' });
    const solo = getSummary(id)!;
    expect(solo.teamSizes).toBeNull();
    expect(solo.teams).toBeNull();
    setExpectedPlayers(id, players[0]!, 3);
    expect(getSummary(id)!.expectedPlayers).toBe(3);

    // 再切回 2v2：人数恢复 4，且仍需重新分队。
    updateMatchOptions(id, players[0]!, { mode: 'team' });
    const teamMode = getSummary(id)!;
    expect(teamMode.teams).toBeNull();
    expect(teamMode.teamSizes).toEqual([2, 2]);
    expect(teamMode.expectedPlayers).toBe(4);
  });
});
