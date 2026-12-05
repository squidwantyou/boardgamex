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
  type YatzyPlayerView,
} from '@bgx/protocol/games/yatzy';
import type { GameEngine, ReduceResult } from '../types.js';

export interface YatzyPlayerState {
  dice: number[];
  held: boolean[];
  /** 本回合已经掷了几次，1–3 */
  rollsUsed: number;
  scores: Partial<Record<YatzyCategory, number>>;
  /** 每个已填格子当时掷出的五颗骰子，用于终局战绩图；旧状态没有该字段 */
  diceByCategory: Partial<Record<YatzyCategory, number[]>>;
}

export interface YatzyState {
  /** 当前共享回合，1–15；所有人填完后一起进入下一轮 */
  round: number;
  /** 按座位顺序排列；单人局长度为 1，多人局 2–4 */
  players: YatzyPlayerState[];
  finished: boolean;
}

/**
 * 旧版单人局的状态形状。线上可能还有进行中/已结束的旧对局，
 * view/profile 读到它们时不能崩，所以统一归一化成一名玩家。
 */
interface LegacyYatzyState {
  dice: number[];
  held: boolean[];
  rollsUsed: number;
  round: number;
  scores: Partial<Record<YatzyCategory, number>>;
  diceByCategory?: Partial<Record<YatzyCategory, number[]>>;
  finished: boolean;
}

type StoredYatzyState = YatzyState | LegacyYatzyState;

const DICE_COUNT = 5;
const MAX_ROLLS = 3;
const MAX_ROUNDS = 15;
const MAX_PLAYERS = 4;

function normalize(state: StoredYatzyState): YatzyState {
  if ('players' in state && Array.isArray(state.players)) return state as YatzyState;
  const legacy = state as LegacyYatzyState;
  return {
    round: legacy.round,
    finished: legacy.finished,
    players: [
      {
        dice: legacy.dice,
        held: legacy.held,
        rollsUsed: legacy.rollsUsed,
        scores: legacy.scores,
        diceByCategory: legacy.diceByCategory ?? {},
      },
    ],
  };
}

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

function initialPlayer(rng: RandomSource): YatzyPlayerState {
  return {
    dice: rollDice(rng),
    held: new Array<boolean>(DICE_COUNT).fill(false),
    rollsUsed: 1,
    scores: {},
    diceByCategory: {},
  };
}

function allFilled(players: readonly YatzyPlayerState[]): boolean {
  return players.every((player) => filledCount(player.scores) === YATZY_CATEGORIES.length);
}

function totalsOf(players: readonly YatzyPlayerState[]): number[] {
  return players.map((player) => totalOf(player.scores));
}

/** 唯一最高分才算胜者；平局返回 null（个人主页记平局）。 */
function winnerOf(players: readonly YatzyPlayerState[]): number | null {
  if (players.length < 2) return null;
  const totals = totalsOf(players);
  const best = Math.max(...totals);
  const leaders = totals
    .map((total, seat) => ({ total, seat }))
    .filter((entry) => entry.total === best);
  return leaders.length === 1 ? leaders[0].seat : null;
}

function rankingsOf(players: readonly YatzyPlayerState[]): Array<{
  seat: number;
  rank: number;
  score: number;
}> {
  const rows = totalsOf(players)
    .map((score, seat) => ({ seat, score }))
    .sort((a, b) => b.score - a.score || a.seat - b.seat);

  let rank = 1;
  return rows.map((row, index) => {
    if (index > 0 && row.score < rows[index - 1].score) rank = index + 1;
    return { ...row, rank };
  });
}

function playerView(
  player: YatzyPlayerState,
  seat: number,
  round: number,
  globalFinished: boolean,
): YatzyPlayerView {
  const filled = filledCount(player.scores);
  const finished = filled === YATZY_CATEGORIES.length;
  const waiting = !finished && !globalFinished && filled >= round;
  const active = !finished && !waiting && !globalFinished;

  const scores = Object.fromEntries(
    YATZY_CATEGORIES.map((category) => [category, player.scores[category] ?? null]),
  ) as Record<YatzyCategory, number | null>;

  const diceByCategory = Object.fromEntries(
    YATZY_CATEGORIES.map((category) => [
      category,
      player.diceByCategory?.[category]?.slice() ?? null,
    ]),
  ) as Record<YatzyCategory, number[] | null>;

  const potential = Object.fromEntries(
    YATZY_CATEGORIES.map((category) => [
      category,
      active && player.scores[category] === undefined
        ? scoreCategory(category, player.dice)
        : null,
    ]),
  ) as Record<YatzyCategory, number | null>;

  return {
    seat,
    dice: active ? player.dice.slice() : [],
    held: active ? player.held.slice() : new Array<boolean>(DICE_COUNT).fill(false),
    rollsUsed: active ? player.rollsUsed : MAX_ROLLS,
    rollsLeft: active ? MAX_ROLLS - player.rollsUsed : 0,
    scores,
    diceByCategory,
    potential,
    upperSubtotal: upperSubtotalOf(player.scores),
    upperBonus: upperBonusOf(player.scores),
    upperBonusTarget: YATZY_UPPER_BONUS_TARGET,
    total: totalOf(player.scores),
    finished,
    waiting,
  };
}

export const yatzy: GameEngine<YatzyState, YatzyGameView, YatzyAction, YatzyOptions> = {
  setup(playerCount, _options, rng): YatzyState {
    if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > MAX_PLAYERS) {
      throw new Error(`骰戏支持 1–${MAX_PLAYERS} 名玩家`);
    }
    return {
      round: 1,
      finished: false,
      players: Array.from({ length: playerCount }, () => initialPlayer(rng)),
    };
  },

  reduce(state, seat, action, ctx): ReduceResult<YatzyState> {
    const current = normalize(state);
    if (current.finished || allFilled(current.players)) {
      return fail('game_over', '这局已经结束了');
    }
    if (seat < 0 || seat >= current.players.length) {
      return fail('not_your_turn', '这个座位没有玩家');
    }

    const player = current.players[seat];
    const filled = filledCount(player.scores);
    if (filled === YATZY_CATEGORIES.length) {
      return fail('game_over', '你的十五格已经填完了');
    }
    if (filled >= current.round) {
      return fail('waiting_for_others', '你已填分，等待其他玩家完成这一轮');
    }

    if (action.type === 'hold') {
      const held = player.held.slice();
      held[action.index] = action.held;
      const players = current.players.slice();
      players[seat] = { ...player, held };
      return {
        ok: true,
        state: { ...current, players },
        events: [{ type: 'held', seat, index: action.index, held: action.held }],
      };
    }

    if (action.type === 'roll') {
      if (player.rollsUsed >= MAX_ROLLS) {
        return fail('no_rolls_left', '本回合已经没有重掷机会');
      }
      if (player.held.every(Boolean)) {
        return fail('nothing_to_roll', '五颗骰子都被保留了，先放回至少一颗再掷');
      }
      const dice = player.dice.map((die, index) =>
        player.held[index] ? die : ctx.rng.int(6) + 1,
      );
      const rollsUsed = player.rollsUsed + 1;
      const players = current.players.slice();
      players[seat] = { ...player, dice, rollsUsed };
      return {
        ok: true,
        state: { ...current, players },
        events: [{ type: 'rolled', seat, dice, rollsUsed }],
      };
    }

    if (action.type === 'score') {
      const { category } = action;
      if (player.scores[category] !== undefined) {
        return fail('category_taken', '这个格子已经填过了');
      }

      const points = scoreCategory(category, player.dice);
      const scores = { ...player.scores, [category]: points };
      // 先留一份本回合的骰面，再进入下一轮；这是战绩图逐格骰形的唯一来源。
      const diceByCategory = { ...player.diceByCategory, [category]: player.dice.slice() };
      const players = current.players.slice();
      players[seat] = { ...player, scores, diceByCategory };

      const counts = players.map((entry) => filledCount(entry.scores));
      const done = counts.every((count) => count === YATZY_CATEGORIES.length);
      const roundDone = counts.every((count) => count >= current.round);
      const scoredEvent: GameEvent = {
        type: 'scored',
        seat,
        category,
        points,
        total: totalOf(scores),
        waiting: !done && !roundDone,
      };

      if (done) {
        const totals = totalsOf(players);
        return {
          ok: true,
          state: { ...current, players, finished: true, round: MAX_ROUNDS },
          events: [
            scoredEvent,
            {
              type: 'game_over',
              winner: winnerOf(players),
              totals,
              level: 'major',
            },
          ],
        };
      }

      if (roundDone) {
        const nextPlayers = players.map((entry) => ({
          ...entry,
          ...initialPlayer(ctx.rng),
          scores: entry.scores,
          diceByCategory: entry.diceByCategory,
        }));
        return {
          ok: true,
          state: {
            round: current.round + 1,
            players: nextPlayers,
            finished: false,
          },
          events: [
            scoredEvent,
            { type: 'round_started', round: current.round + 1 },
          ],
        };
      }

      return {
        ok: true,
        state: { ...current, players },
        events: [scoredEvent],
      };
    }

    return fail('bad_action', '不认识的动作');
  },

  resignable: () => false,

  view(state, _viewerSeat, _active): YatzyGameView {
    const current = normalize(state);
    const finished = current.finished || allFilled(current.players);
    return {
      round: current.round,
      maxRounds: MAX_ROUNDS,
      players: current.players.map((player, seat) =>
        playerView(player, seat, current.round, finished),
      ),
      finished,
    };
  },

  finished(state) {
    const current = normalize(state);
    return current.finished || allFilled(current.players);
  },
  // 单人局没有对手；多人局只有唯一最高分算胜者，平局返回 null。
  winner: (state) => winnerOf(normalize(state).players),
  // 所有人同时行动，没有先后手。
  turn: () => null,
  rankings(state) {
    const current = normalize(state);
    if (!current.finished && !allFilled(current.players)) return [];
    return rankingsOf(current.players);
  },
};
