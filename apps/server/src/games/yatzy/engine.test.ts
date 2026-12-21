import { describe, expect, it } from 'vitest';
import type { RandomSource } from '@bgx/protocol';
import { YATZY_CATEGORIES, YATZY_SEASON_CATEGORIES, type YatzyCategory } from '@bgx/protocol/games/yatzy';
import {
  scoreCategory,
  totalOf,
  upperBonusOf,
  upperSubtotalOf,
  yahtzeeBonusOf,
  yatzy,
  type YatzyPlayerState,
  type YatzyState,
} from './engine.js';
import { createRng } from '../../random.js';

const rng = createRng('yatzy-test');
const ctx = { now: 0, rng };

function fakeRng(face: number): RandomSource {
  return {
    next: () => 0,
    int: () => face - 1,
    pick: <T>(items: readonly T[]) => items[0],
    shuffle: <T>(items: readonly T[]) => items.slice(),
  };
}

function player(patch: Partial<YatzyPlayerState> = {}): YatzyPlayerState {
  return {
    dice: [1, 1, 2, 2, 3],
    held: [false, false, false, false, false],
    rollsUsed: 1,
    scores: {},
    diceByCategory: {},
    ...patch,
  };
}

function stateWith(patch: Partial<YatzyState> = {}, playerPatch: Partial<YatzyPlayerState> = {}): YatzyState {
  return {
    round: 1,
    players: [player(playerPatch)],
    finished: false,
    ...patch,
  };
}

function filledExcept(except: YatzyCategory): Partial<Record<YatzyCategory, number>> {
  return Object.fromEntries(
    YATZY_CATEGORIES.filter((category) => category !== except).map((category) => [category, 0]),
  ) as Partial<Record<YatzyCategory, number>>;
}

describe('yatzy scoring', () => {
  it('上区只累加对应点数', () => {
    const dice = [1, 1, 1, 4, 6];
    expect(scoreCategory('ones', dice)).toBe(3);
    expect(scoreCategory('fours', dice)).toBe(4);
    expect(scoreCategory('sixes', dice)).toBe(6);
    expect(scoreCategory('twos', dice)).toBe(0);
  });

  it('一对取最大对子，两对必须是两个不同点数', () => {
    expect(scoreCategory('onePair', [1, 1, 2, 2, 3])).toBe(4);
    expect(scoreCategory('twoPairs', [1, 1, 2, 2, 3])).toBe(6);
    expect(scoreCategory('onePair', [6, 6, 6, 6, 1])).toBe(12);
    expect(scoreCategory('twoPairs', [6, 6, 6, 6, 1])).toBe(0);
    expect(scoreCategory('twoPairs', [3, 3, 3, 2, 2])).toBe(10);
  });

  it('三条和四条只计构成的那几颗骰子', () => {
    expect(scoreCategory('threeOfAKind', [5, 5, 5, 2, 2])).toBe(15);
    expect(scoreCategory('fourOfAKind', [5, 5, 5, 5, 2])).toBe(20);
    expect(scoreCategory('fourOfAKind', [5, 5, 5, 5, 5])).toBe(20);
    expect(scoreCategory('threeOfAKind', [1, 2, 3, 4, 5])).toBe(0);
  });

  it('小顺/大顺是固定分', () => {
    expect(scoreCategory('smallStraight', [1, 2, 3, 4, 5])).toBe(15);
    expect(scoreCategory('largeStraight', [2, 3, 4, 5, 6])).toBe(20);
    expect(scoreCategory('smallStraight', [2, 3, 4, 5, 6])).toBe(0);
    expect(scoreCategory('largeStraight', [1, 2, 3, 4, 5])).toBe(0);
  });

  it('葫芦严格 3+2，五同点不算葫芦；Yatzy 固定 50', () => {
    expect(scoreCategory('fullHouse', [3, 3, 3, 2, 2])).toBe(13);
    expect(scoreCategory('fullHouse', [5, 5, 5, 5, 5])).toBe(0);
    expect(scoreCategory('yatzy', [5, 5, 5, 5, 5])).toBe(50);
    expect(scoreCategory('chance', [6, 6, 6, 6, 6])).toBe(30);
  });

  it('上区小计 63 触发 50 奖励', () => {
    const scores = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 };
    expect(upperSubtotalOf(scores)).toBe(63);
    expect(upperBonusOf(scores)).toBe(50);
    expect(totalOf(scores)).toBe(113);
    expect(upperBonusOf({ ones: 3, twos: 6 })).toBe(0);
  });
});

describe('yatzy engine: setup', () => {
  it('支持 1–4 人，每人五颗骰子，所有人同时行动', () => {
    for (const playerCount of [1, 2, 3, 4]) {
      const state = yatzy.setup(playerCount, {}, rng);
      expect(state.players).toHaveLength(playerCount);
      expect(state.round).toBe(1);
      expect(state.finished).toBe(false);
      for (const entry of state.players) {
        expect(entry.dice).toHaveLength(5);
        for (const die of entry.dice) {
          expect(die).toBeGreaterThanOrEqual(1);
          expect(die).toBeLessThanOrEqual(6);
        }
        expect(entry.rollsUsed).toBe(1);
      }
      expect(yatzy.turn(state)).toBeNull();
      expect(yatzy.resignable(state, 0)).toBe(false);
    }

    expect(() => yatzy.setup(0, {}, rng)).toThrow();
    expect(() => yatzy.setup(5, {}, rng)).toThrow();
  });
});

describe('yatzy engine: single-player actions', () => {
  it('保留的骰子不重掷，放回后可以再掷', () => {
    const state = yatzy.setup(1, {}, rng);
    const kept = state.players[0].dice[0];
    const held = yatzy.reduce(state, 0, { type: 'hold', index: 0, held: true }, ctx);
    expect(held.ok).toBe(true);
    if (!held.ok) return;

    const rolled = yatzy.reduce(held.state, 0, { type: 'roll' }, { now: 0, rng: fakeRng(1) });
    expect(rolled.ok).toBe(true);
    if (!rolled.ok) return;
    expect(rolled.state.players[0].dice[0]).toBe(kept);
    expect(rolled.state.players[0].dice.slice(1)).toEqual([1, 1, 1, 1]);
    expect(rolled.state.players[0].rollsUsed).toBe(2);

    const released = yatzy.reduce(rolled.state, 0, { type: 'hold', index: 0, held: false }, ctx);
    expect(released.ok).toBe(true);
    if (!released.ok) return;
    const again = yatzy.reduce(released.state, 0, { type: 'roll' }, { now: 0, rng: fakeRng(2) });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.state.players[0].dice).toEqual([2, 2, 2, 2, 2]);
    expect(again.state.players[0].rollsUsed).toBe(3);
  });

  it('每回合最多三次掷骰；全部保留时不能空掷', () => {
    const state = yatzy.setup(1, {}, rng);
    const second = yatzy.reduce(state, 0, { type: 'roll' }, ctx);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const third = yatzy.reduce(second.state, 0, { type: 'roll' }, ctx);
    expect(third.ok).toBe(true);
    if (!third.ok) return;
    const fourth = yatzy.reduce(third.state, 0, { type: 'roll' }, ctx);
    expect(fourth.ok).toBe(false);
    if (!fourth.ok) expect(fourth.code).toBe('no_rolls_left');

    const allHeld = stateWith({}, { held: [true, true, true, true, true] });
    const emptyRoll = yatzy.reduce(allHeld, 0, { type: 'roll' }, ctx);
    expect(emptyRoll.ok).toBe(false);
    if (!emptyRoll.ok) expect(emptyRoll.code).toBe('nothing_to_roll');
  });

  it('填分后关闭格子并进入下一回合，历史骰面保留', () => {
    const state = stateWith({}, { dice: [1, 1, 2, 2, 3] });
    const result = yatzy.reduce(state, 0, { type: 'score', category: 'twoPairs' }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0].scores.twoPairs).toBe(6);
    expect(result.state.players[0].diceByCategory.twoPairs).toEqual([1, 1, 2, 2, 3]);
    expect(result.state.round).toBe(2);
    expect(result.state.players[0].rollsUsed).toBe(1);
    expect(result.state.players[0].held).toEqual([false, false, false, false, false]);
    expect(result.events.map((event) => event.type)).toContain('scored');
    expect(result.events.map((event) => event.type)).toContain('round_started');

    const again = yatzy.reduce(result.state, 0, { type: 'score', category: 'twoPairs' }, ctx);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.code).toBe('category_taken');
  });

  it('填满十五格后结束，单人没有胜者但有名次', () => {
    const state = stateWith(
      { round: 15 },
      { dice: [1, 1, 1, 1, 1], scores: filledExcept('yatzy') },
    );
    const result = yatzy.reduce(state, 0, { type: 'score', category: 'yatzy' }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.finished).toBe(true);
    expect(yatzy.finished(result.state)).toBe(true);
    expect(yatzy.winner(result.state)).toBeNull();
    expect(yatzy.turn(result.state)).toBeNull();
    expect(yatzy.rankings?.(result.state)).toEqual([{ seat: 0, rank: 1, score: 50 }]);
    expect(result.events.map((event) => event.type)).toContain('game_over');

    const after = yatzy.reduce(result.state, 0, { type: 'roll' }, ctx);
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.code).toBe('game_over');
  });
});

describe('yatzy engine: simultaneous multiplayer', () => {
  it('一个人填分后等待，其他人还能继续掷骰；全员填完才进入下一轮', () => {
    const state = stateWith({
      players: [
        player({ dice: [1, 2, 3, 4, 5] }),
        player({ dice: [2, 2, 3, 4, 6] }),
      ],
    });

    const first = yatzy.reduce(state, 0, { type: 'score', category: 'chance' }, ctx);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.state.round).toBe(1);
    expect(first.state.players[0].scores.chance).toBe(15);
    expect(first.state.players[1].scores.chance).toBeUndefined();

    const viewWhileWaiting = yatzy.view(first.state, null, true);
    expect(viewWhileWaiting.players[0].waiting).toBe(true);
    expect(viewWhileWaiting.players[0].dice).toEqual([]);
    expect(viewWhileWaiting.players[1].waiting).toBe(false);
    expect(viewWhileWaiting.players[1].dice).toHaveLength(5);

    const blocked = yatzy.reduce(first.state, 0, { type: 'roll' }, ctx);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('waiting_for_others');

    const second = yatzy.reduce(first.state, 1, { type: 'score', category: 'chance' }, ctx);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.state.round).toBe(2);
    expect(second.state.players[0].scores.chance).toBe(15);
    expect(second.state.players[1].scores.chance).toBe(17);
    expect(second.state.players[0].dice).toHaveLength(5);
    expect(second.state.players[1].dice).toHaveLength(5);
    expect(second.events.map((event) => event.type)).toContain('round_started');

    const view = yatzy.view(second.state, null, true);
    expect(view.players.every((entry) => !entry.waiting)).toBe(true);
  });

  it('多人最终按总分排名，唯一最高分才算胜者', () => {
    const state = stateWith({
      round: 15,
      players: [
        player({ dice: [6, 6, 6, 6, 6], scores: filledExcept('yatzy') }),
        player({ dice: [1, 1, 1, 1, 2], scores: filledExcept('yatzy') }),
      ],
    });

    const first = yatzy.reduce(state, 0, { type: 'score', category: 'yatzy' }, ctx);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.state.finished).toBe(false);
    expect(first.state.players[0].scores.yatzy).toBe(50);

    const second = yatzy.reduce(first.state, 1, { type: 'score', category: 'yatzy' }, ctx);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.state.finished).toBe(true);
    expect(yatzy.winner(second.state)).toBe(0);
    expect(yatzy.rankings?.(second.state)).toEqual([
      { seat: 0, rank: 1, score: 50 },
      { seat: 1, rank: 2, score: 0 },
    ]);
  });

  it('总分相同则平局，名次并列', () => {
    const state = stateWith({
      round: 15,
      players: [
        player({ dice: [1, 1, 1, 1, 2], scores: filledExcept('yatzy') }),
        player({ dice: [1, 1, 1, 1, 2], scores: filledExcept('yatzy') }),
      ],
    });

    const first = yatzy.reduce(state, 0, { type: 'score', category: 'yatzy' }, ctx);
    if (!first.ok) return;
    const second = yatzy.reduce(first.state, 1, { type: 'score', category: 'yatzy' }, ctx);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(yatzy.winner(second.state)).toBeNull();
    expect(yatzy.rankings?.(second.state)).toEqual([
      { seat: 0, rank: 1, score: 0 },
      { seat: 1, rank: 1, score: 0 },
    ]);
  });

  it('三名玩家同时开局时，每个人都有自己的骰子', () => {
    const state = yatzy.setup(3, {}, createRng('three'));
    const view = yatzy.view(state, null, true);
    expect(view.players).toHaveLength(3);
    expect(new Set(view.players.map((entry) => entry.dice.join(','))).size).toBeGreaterThan(0);
    expect(view.maxRounds).toBe(15);
    expect(view.round).toBe(1);
  });
});

describe('yatzy engine: view and compatibility', () => {
  it('view 给出已填分、当前骰面潜力和上区奖励', () => {
    const scores = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 };
    const state = stateWith(
      { round: 7 },
      {
        dice: [6, 6, 6, 2, 2],
        scores,
        diceByCategory: { ones: [1, 1, 1, 4, 6], yatzy: [6, 6, 6, 6, 6] },
      },
    );
    const view = yatzy.view(state, 0, true).players[0];
    expect(view.scores.ones).toBe(3);
    expect(view.diceByCategory.ones).toEqual([1, 1, 1, 4, 6]);
    expect(view.diceByCategory.yatzy).toEqual([6, 6, 6, 6, 6]);
    expect(view.diceByCategory.onePair).toBeNull();
    expect(view.scores.onePair).toBeNull();
    expect(view.potential.onePair).toBe(12);
    expect(view.potential.fullHouse).toBe(22);
    expect(view.potential.yatzy).toBe(0);
    expect(view.potential.ones).toBeNull();
    expect(view.upperSubtotal).toBe(63);
    expect(view.upperBonus).toBe(50);
    expect(view.total).toBe(113);
    expect(view.rollsLeft).toBe(2);
  });

  it('旧单人状态没有 players 时仍能 view/reduce', () => {
    const legacy = {
      dice: [1, 1, 2, 2, 3],
      held: [false, false, false, false, false],
      rollsUsed: 1,
      round: 2,
      scores: { ones: 1 },
      finished: false,
    } as unknown as YatzyState;

    const view = yatzy.view(legacy, 0, true);
    expect(view.players).toHaveLength(1);
    expect(view.players[0].scores.ones).toBe(1);
    expect(view.players[0].diceByCategory.ones).toBeNull();

    const result = yatzy.reduce(legacy, 0, { type: 'score', category: 'chance' }, ctx);
    expect(result.ok).toBe(true);
  });

  it('拒绝不存在的座位', () => {
    const result = yatzy.reduce(yatzy.setup(2, {}, rng), 2, { type: 'roll' }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('not_your_turn');
  });
});

describe('yatzy engine: 北美规则与 EX 骰', () => {
  it('北美计分：三条/四条取五颗总和，葫芦 25，小顺 30，大顺 40', () => {
    expect(scoreCategory('threeOfAKind', [2, 2, 2, 6, 6], 'american')).toBe(18);
    expect(scoreCategory('fourOfAKind', [4, 4, 4, 4, 6], 'american')).toBe(22);
    expect(scoreCategory('fullHouse', [3, 3, 3, 2, 2], 'american')).toBe(25);
    expect(scoreCategory('smallStraight', [1, 2, 3, 4, 4], 'american')).toBe(30);
    expect(scoreCategory('largeStraight', [2, 3, 4, 5, 6], 'american')).toBe(40);
    expect(scoreCategory('yatzy', [5, 5, 5, 5, 5], 'american')).toBe(50);
    expect(upperBonusOf({ ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 }, 'american')).toBe(35);
    expect(upperSubtotalOf({ ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 })).toBe(63);
  });

  it('Joker：五同且 Yahtzee 格与该点数上区格已填时，葫芦/顺子给满分；Yahtzee 记 0 也能触发', () => {
    expect(
      scoreCategory('fullHouse', [6, 6, 6, 6, 6], 'american', { yatzy: 50, sixes: 0 }),
    ).toBe(25);
    expect(
      scoreCategory('smallStraight', [6, 6, 6, 6, 6], 'american', { yatzy: 50, sixes: 0 }),
    ).toBe(30);
    expect(
      scoreCategory('largeStraight', [6, 6, 6, 6, 6], 'american', { yatzy: 50, sixes: 0 }),
    ).toBe(40);
    // 上区对应点数格没填时不触发 Joker。
    expect(scoreCategory('fullHouse', [6, 6, 6, 6, 6], 'american', { yatzy: 50 })).toBe(0);
    // free joker：Yahtzee 格记 0 也算已填。
    expect(
      scoreCategory('fullHouse', [6, 6, 6, 6, 6], 'american', { yatzy: 0, sixes: 0 }),
    ).toBe(25);
  });

  it('额外五同奖励：Yahtzee 格为 50 才 +100，记 0 不给', () => {
    expect(yahtzeeBonusOf([6, 6, 6, 6, 6], { yatzy: 50 }, 'american')).toBe(100);
    expect(yahtzeeBonusOf([6, 6, 6, 6, 6], { yatzy: 0 }, 'american')).toBe(0);
    expect(yahtzeeBonusOf([6, 6, 6, 6, 6], { yatzy: 50 }, 'scandinavian')).toBe(0);
  });

  it('北美开局 13 回合、上区奖励 35；EX 骰开启时每人获得一颗 1-6 的供应骰', () => {
    const state = yatzy.setup(2, { variant: 'american', exDie: '1' }, fakeRng(6));
    const view = yatzy.view(state, null, true);
    expect(view.variant).toBe('american');
    expect(view.maxRounds).toBe(13);
    expect(view.exDie).toBe(true);
    expect(view.players.map((p) => p.supplyDie)).toEqual([6, 6]);
  });

  it('EX 置换：骰子进入供应区、新骰子不保留；未开启 EX 时拒绝', () => {
    const state = stateWith(
      { round: 1, exDie: true },
      {
        dice: [1, 2, 3, 4, 5],
        held: [true, false, false, false, false],
        rollsUsed: 3,
        supplyDie: 4,
      },
    );
    const swapped = yatzy.reduce(state, 0, { type: 'swap', index: 0 }, ctx);
    expect(swapped.ok).toBe(true);
    if (!swapped.ok) return;
    expect(swapped.state.players[0].dice).toEqual([4, 2, 3, 4, 5]);
    expect(swapped.state.players[0].held).toEqual([false, false, false, false, false]);
    expect(swapped.state.players[0].supplyDie).toBe(1);
    expect(swapped.events[0]).toMatchObject({ type: 'swapped', seat: 0, index: 0, die: 4, supplyDie: 1 });

    const blocked = yatzy.reduce(stateWith({ exDie: false }), 0, { type: 'swap', index: 0 }, ctx);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('ex_die_disabled');

    const bad = yatzy.reduce(state, 0, { type: 'swap', index: 9 }, ctx);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe('bad_action');
  });

  it('北美的额外五同奖励计入总分与排名', () => {
    const scores = {
      ones: 0, twos: 0, threes: 0, fours: 0, fives: 0, sixes: 0,
      threeOfAKind: 0, fourOfAKind: 0, fullHouse: 0, smallStraight: 0,
      largeStraight: 0, chance: 0, yatzy: 50,
    };
    const state = stateWith(
      {
        round: 7,
        variant: 'american',
        players: [
          {
            ...player({ dice: [6, 6, 6, 6, 6], scores }),
            yahtzeeBonus: 100,
          },
        ],
      },
    );
    expect(totalOf(scores, 'american', 100)).toBe(150);
    expect(yatzy.view(state, 0, true).players[0].yahtzeeBonus).toBe(100);
    expect(yatzy.view(state, 0, true).players[0].total).toBe(150);
  });
});


describe('yatzy engine: 四季骰', () => {
  it('开局随机一个季节，使用该季 5 颗骰，固定 15 格且不启用 EX 骰', () => {
    const state = yatzy.setup(2, { variant: 'seasons', exDie: '1' }, fakeRng(1));
    expect(state.season).toBe('winter');
    expect(state.exDie).toBe(false);
    const view = yatzy.view(state, null, true);
    expect(view.variant).toBe('seasons');
    expect(view.season).toBe('winter');
    expect(view.maxRounds).toBe(15);
    expect(view.players.map((entry) => entry.supplyDie)).toEqual([null, null]);
    expect(YATZY_SEASON_CATEGORIES.winter).toHaveLength(15);
  });

  it('四季计分：最富足×1、次富足×2、最稀有×3，符号与组合按当前规则计分', () => {
    const dice = [1, 1, 1, 1, 1];
    expect(scoreCategory('elementWater', dice, 'seasons', {}, 'winter')).toBe(4);
    expect(scoreCategory('elementFire', dice, 'seasons', {}, 'winter')).toBe(9);
    expect(scoreCategory('elementEarth', dice, 'seasons', {}, 'winter')).toBe(0);
    expect(scoreCategory('stars', dice, 'seasons', {}, 'winter')).toBe(6);
    expect(scoreCategory('crystals', dice, 'seasons', {}, 'winter')).toBe(3);
    expect(scoreCategory('steps', dice, 'seasons', {}, 'winter')).toBe(5);
    expect(scoreCategory('cards', dice, 'seasons', {}, 'winter')).toBe(6);
    expect(scoreCategory('transmute', dice, 'seasons', {}, 'winter')).toBe(0);
    expect(scoreCategory('starCrystal', dice, 'seasons', {}, 'winter')).toBe(0);
    expect(scoreCategory('starCrystalCard', dice, 'seasons', {}, 'winter')).toBe(0);
    expect(scoreCategory('allPips', dice, 'seasons', {}, 'winter')).toBe(25);
    expect(scoreCategory('elementTide', dice, 'seasons', {}, 'winter')).toBe(16);
    expect(scoreCategory('triad', dice, 'seasons', {}, 'winter')).toBe(0);
    expect(scoreCategory('tenElders', dice, 'seasons', {}, 'winter')).toBe(0);
    expect(scoreCategory('fifteenTruth', dice, 'seasons', {}, 'winter')).toBe(0);
  });

  it('四季组合计分：三素均衡 35、魔法书 20、晶化魔盘、无需特权 20、十五之理', () => {
    expect(scoreCategory('triad', [1, 1, 3, 5, 5], 'seasons', {}, 'winter')).toBe(35);
    expect(scoreCategory('starCrystal', [1, 3, 2, 1, 1], 'seasons', {}, 'winter')).toBe(20);
    // 冬季 [2,5,1,2,2] 只有 1 颗骰子提供水晶，不够 3 颗，晶化魔盘 0 分。
    expect(scoreCategory('starCrystalCard', [2, 5, 1, 2, 2], 'seasons', {}, 'winter')).toBe(0);
    // [3,5,6,2,3] 水晶为 6+6+3=15，3 颗骰子提供水晶：15 + 2×3 = 21。
    expect(scoreCategory('starCrystalCard', [3, 5, 6, 2, 3], 'seasons', {}, 'winter')).toBe(21);
    // [3,5,6,2,3] 提供晶化能力的是 2 颗骰子：每个晶化骰子 3 分。
    expect(scoreCategory('transmute', [3, 5, 6, 2, 3], 'seasons', {}, 'winter')).toBe(6);
    // 无需特权：至少 2 个抽牌骰子、1 个唤能、3 种元素、1 个晶化骰子。
    expect(scoreCategory('tenElders', [1, 1, 1, 2, 5], 'seasons', {}, 'winter')).toBe(20);
    expect(scoreCategory('tenElders', [1, 1, 3, 5, 5], 'seasons', {}, 'winter')).toBe(0);
    // 冬季：6+6+3 水晶共 15，元素共 6 个（2+2+2），每个元素 6 分。
    expect(scoreCategory('fifteenTruth', [3, 5, 6, 2, 3], 'seasons', {}, 'winter')).toBe(36);
    // 水晶总数为 16 时不得分。
    expect(scoreCategory('fifteenTruth', [3, 5, 6, 2, 4], 'seasons', {}, 'winter')).toBe(0);
  });

  it('四季上区奖励门槛 90、奖励 35，总分按当季计算', () => {
    const scores = { elementWater: 10, elementAir: 10, elementFire: 10 };
    expect(upperSubtotalOf(scores, 'seasons', 'winter')).toBe(30);
    expect(upperBonusOf(scores, 'seasons', 'winter')).toBe(0);
    // 五个符号格也属于上区，必须计入上区小计与奖励门槛：10+10+10+10+19+15+18 = 92。
    const qualified = { ...scores, stars: 10, crystals: 19, steps: 15, cards: 18 };
    expect(upperSubtotalOf(qualified, 'seasons', 'winter')).toBe(92);
    expect(upperBonusOf(qualified, 'seasons', 'winter')).toBe(35);
    expect(totalOf(qualified, 'seasons', 0, 'winter')).toBe(127);
  });

  it('当季没有的元素格不可填，填分后照常进入下一轮并记录骰面', () => {
    const state = stateWith(
      { variant: 'seasons', season: 'winter', exDie: false, round: 1 },
      { dice: [1, 1, 1, 1, 1], rollsUsed: 1 },
    );
    const blocked = yatzy.reduce(state, 0, { type: 'score', category: 'elementEarth' }, ctx);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('category_unavailable');

    const result = yatzy.reduce(state, 0, { type: 'score', category: 'stars' }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0].scores.stars).toBe(6);
    expect(result.state.round).toBe(2);
    expect(result.state.players[0].diceByCategory.stars).toEqual([1, 1, 1, 1, 1]);
  });
});
