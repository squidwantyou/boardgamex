import type { GameEvent, RandomSource } from '@bgx/protocol';
import {
  YATZY_CATEGORIES,
  YATZY_LOWER,
  YATZY_UPPER,
  YATZY_UPPER_BONUS,
  YATZY_UPPER_BONUS_TARGET,
  type YatzyAction,
  type YatzyCategory,
  type YatzyGameView,
  type YatzyOptions,
} from '@bgx/protocol/games/yatzy';
import type { GameEngine, ReduceResult } from '../types.js';

export interface YatzyState {
  dice: number[];
  held: boolean[];
  /** 本回合已经掷了几次，1–3 */
  rollsUsed: number;
  /** 当前回合，1–15；填满后固定为 15 */
  round: number;
  scores: Partial<Record<YatzyCategory, number>>;
  /** 每个已填格子当时掷出的五颗骰子，用于终局战绩图；旧状态没有该字段 */
  diceByCategory: Partial<Record<YatzyCategory, number[]>>;
  finished: boolean;
}

const DICE_COUNT = 5;
const MAX_ROLLS = 3;

function rollDice(rng: RandomSource): number[] {
  return Array.from({ length: DICE_COUNT }, () => rng.int(6) + 1);
}

function countsOf(dice: readonly number[]): number[] {
  const counts = new Array<number>(7).fill(0);
  for (const die of dice) counts[die] += 1;
  return counts;
}

function sum(dice: readonly number[]): number {
  return dice.reduce((total, die) => total + die, 0);
}

/** 单个格子的得分；未满足条件返回 0（Yatzy 规则允许填 0）。 */
export function scoreCategory(category: YatzyCategory, dice: readonly number[]): number {
  const counts = countsOf(dice);

  switch (category) {
    case 'ones':
    case 'twos':
    case 'threes':
    case 'fours':
    case 'fives':
    case 'sixes': {
      const face = YATZY_UPPER.indexOf(category) + 1;
      return counts[face] * face;
    }
    case 'onePair': {
      for (let face = 6; face >= 1; face -= 1) {
        if (counts[face] >= 2) return face * 2;
      }
      return 0;
    }
    case 'twoPairs': {
      // 必须是两个不同点数的对子：四条 + 单张不能拆成两对。
      const pairs = [6, 5, 4, 3, 2, 1].filter((face) => counts[face] >= 2);
      return pairs.length >= 2 ? (pairs[0] + pairs[1]) * 2 : 0;
    }
    case 'threeOfAKind': {
      for (let face = 6; face >= 1; face -= 1) {
        if (counts[face] >= 3) return face * 3;
      }
      return 0;
    }
    case 'fourOfAKind': {
      for (let face = 6; face >= 1; face -= 1) {
        if (counts[face] >= 4) return face * 4;
      }
      return 0;
    }
    case 'smallStraight': {
      return [1, 2, 3, 4, 5].every((face) => counts[face] >= 1) ? 15 : 0;
    }
    case 'largeStraight': {
      return [2, 3, 4, 5, 6].every((face) => counts[face] >= 1) ? 20 : 0;
    }
    case 'fullHouse': {
      // 严格 3+2；五同点不算葫芦。
      const triples = [6, 5, 4, 3, 2, 1].filter((face) => counts[face] === 3);
      const pairs = [6, 5, 4, 3, 2, 1].filter((face) => counts[face] === 2);
      return triples.length === 1 && pairs.length === 1 ? sum(dice) : 0;
    }
    case 'chance':
      return sum(dice);
    case 'yatzy':
      return counts.some((count) => count === 5) ? 50 : 0;
  }
}

export function upperSubtotalOf(scores: Partial<Record<YatzyCategory, number>>): number {
  return YATZY_UPPER.reduce((total, category) => total + (scores[category] ?? 0), 0);
}

export function upperBonusOf(scores: Partial<Record<YatzyCategory, number>>): number {
  return upperSubtotalOf(scores) >= YATZY_UPPER_BONUS_TARGET ? YATZY_UPPER_BONUS : 0;
}

export function totalOf(scores: Partial<Record<YatzyCategory, number>>): number {
  const upper = upperSubtotalOf(scores);
  const lower = YATZY_LOWER.reduce((total, category) => total + (scores[category] ?? 0), 0);
  return upper + upperBonusOf(scores) + lower;
}

function filledCount(scores: Partial<Record<YatzyCategory, number>>): number {
  return YATZY_CATEGORIES.filter((category) => scores[category] !== undefined).length;
}

function fail(code: string, message: string): ReduceResult<YatzyState> {
  return { ok: false, code, message };
}

function initialRound(rng: RandomSource): Pick<YatzyState, 'dice' | 'held' | 'rollsUsed'> {
  return {
    dice: rollDice(rng),
    held: new Array<boolean>(DICE_COUNT).fill(false),
    rollsUsed: 1,
  };
}

export const yatzy: GameEngine<YatzyState, YatzyGameView, YatzyAction, YatzyOptions> = {
  setup(playerCount, _options, rng): YatzyState {
    if (playerCount !== 1) throw new Error('Yatzy 是单人游戏，只支持一名玩家');
    return {
      ...initialRound(rng),
      round: 1,
      scores: {},
      diceByCategory: {},
      finished: false,
    };
  },

  reduce(state, seat, action, ctx): ReduceResult<YatzyState> {
    if (state.finished) return fail('game_over', '这局已经结束了');
    if (seat !== 0) return fail('not_your_turn', '这不是你的对局');

    if (action.type === 'hold') {
      const held = state.held.slice();
      held[action.index] = action.held;
      return {
        ok: true,
        state: { ...state, held },
        events: [{ type: 'held', index: action.index, held: action.held }],
      };
    }

    if (action.type === 'roll') {
      if (state.rollsUsed >= MAX_ROLLS) {
        return fail('no_rolls_left', '本回合已经没有重掷机会');
      }
      if (state.held.every(Boolean)) {
        return fail('nothing_to_roll', '五颗骰子都被保留了，先放回至少一颗再掷');
      }
      const dice = state.dice.map((die, index) =>
        state.held[index] ? die : ctx.rng.int(6) + 1,
      );
      const rollsUsed = state.rollsUsed + 1;
      return {
        ok: true,
        state: { ...state, dice, rollsUsed },
        events: [{ type: 'rolled', dice, rollsUsed }],
      };
    }

    if (action.type === 'score') {
      const { category } = action;
      if (state.scores[category] !== undefined) {
        return fail('category_taken', '这个格子已经填过了');
      }

      const points = scoreCategory(category, state.dice);
      const scores = { ...state.scores, [category]: points };
      // 先留一份本回合的骰面，再进入下一回合；这是战绩图逐格骰形的唯一来源。
      const diceByCategory = { ...state.diceByCategory, [category]: state.dice.slice() };
      if (filledCount(scores) === YATZY_CATEGORIES.length) {
        const total = totalOf(scores);
        return {
          ok: true,
          state: { ...state, scores, diceByCategory, finished: true, round: 15 },
          events: [
            { type: 'scored', category, points, total },
            { type: 'game_over', total, level: 'major' },
          ],
        };
      }

      // 填完一格立刻进入下一回合，自动掷出新的五颗骰子。
      const next = initialRound(ctx.rng);
      return {
        ok: true,
        state: {
          ...state,
          ...next,
          round: state.round + 1,
          scores,
          diceByCategory,
        },
        events: [
          { type: 'scored', category, points, total: totalOf(scores) },
          { type: 'rolled', dice: next.dice, rollsUsed: next.rollsUsed },
        ],
      };
    }

    return fail('bad_action', '不认识的动作');
  },

  resignable: () => false,

  view(state, _viewerSeat, _active): YatzyGameView {
    const emptyScores = Object.fromEntries(
      YATZY_CATEGORIES.map((category) => [category, state.scores[category] ?? null]),
    ) as Record<YatzyCategory, number | null>;

    const diceByCategory = Object.fromEntries(
      YATZY_CATEGORIES.map((category) => [
        category,
        state.diceByCategory?.[category]?.slice() ?? null,
      ]),
    ) as Record<YatzyCategory, number[] | null>;

    const potential = Object.fromEntries(
      YATZY_CATEGORIES.map((category) => [
        category,
        !state.finished && state.scores[category] === undefined
          ? scoreCategory(category, state.dice)
          : null,
      ]),
    ) as Record<YatzyCategory, number | null>;

    return {
      dice: state.dice.slice(),
      held: state.held.slice(),
      rollsUsed: state.rollsUsed,
      rollsLeft: state.finished ? 0 : MAX_ROLLS - state.rollsUsed,
      round: state.round,
      scores: emptyScores,
      diceByCategory,
      potential,
      upperSubtotal: upperSubtotalOf(state.scores),
      upperBonus: upperBonusOf(state.scores),
      upperBonusTarget: YATZY_UPPER_BONUS_TARGET,
      total: totalOf(state.scores),
      finished: state.finished,
    };
  },

  finished: (state) => state.finished,
  // 单人挑战没有对手，完成即结束；分数只用于名次/个人纪录，不产生胜者。
  winner: () => null,
  turn: (state) => (state.finished ? null : 0),
  rankings: (state) => {
    if (!state.finished) return [];
    return [{ seat: 0, rank: 1, score: totalOf(state.scores) }];
  },
};
