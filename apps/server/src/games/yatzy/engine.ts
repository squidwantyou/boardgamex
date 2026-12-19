import type { GameEvent, RandomSource } from '@bgx/protocol';
import {
  YATZY_ELEMENT_CATEGORIES,
  YATZY_UPPER,
  YATZY_VARIANT_LABELS,
  YATZY_CATEGORIES,
  YATZY_VARIANT_UPPER_BONUS,
  YATZY_SEASON_INFO,
  yatzyCategoriesFor,
  yatzyElements,
  yatzyElementMultiplier,
  yatzyLowerFor,
  yatzySeasonDice,
  yatzySeasons,
  yatzyUpperBonusTarget,
  yatzyUpperFor,
  type YatzyAction,
  type YatzyCategory,
  type YatzyGameView,
  type YatzyOptions,
  type YatzyPlayerView,
  type YatzySeason,
  type YatzyVariant,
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
  /** EX 供应区的骰子；未启用 EX 时为空 */
  supplyDie?: number | null;
  /** 北美 Yahtzee 累计的额外五同奖励分 */
  yahtzeeBonus?: number;
}

export interface YatzyState {
  /** 当前共享回合；所有人填完后一起进入下一轮 */
  round: number;
  /** 按座位顺序排列；单人局长度为 1，多人局 2–4 */
  players: YatzyPlayerState[];
  finished: boolean;
  /** 计分规则；旧对局缺省为斯堪的纳维亚 Yatzy */
  variant?: YatzyVariant;
  /** 是否启用 EX 骰；旧对局缺省关闭 */
  exDie?: boolean;
  /** 四季骰本局随机到的季节；经典规则为 null */
  season?: YatzySeason | null;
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
const MAX_PLAYERS = 4;
const UPPER_BY_FACE: readonly YatzyCategory[] = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
];

function variantOf(state: { variant?: YatzyVariant }): YatzyVariant {
  return state.variant === 'american' || state.variant === 'seasons'
    ? state.variant
    : 'scandinavian';
}

function seasonOf(state: { variant?: YatzyVariant; season?: YatzySeason | null }): YatzySeason | null {
  return variantOf(state) === 'seasons' ? (state.season ?? 'winter') : null;
}

function normalize(state: StoredYatzyState): YatzyState {
  if ('players' in state && Array.isArray(state.players)) {
    const typed = state as YatzyState;
    const variant = variantOf(typed);
    const season = seasonOf(typed);
    const exDie =
      variant !== 'seasons' &&
      (typed.exDie ??
        typed.players.some((player) => typeof player.supplyDie === 'number'));
    return {
      ...typed,
      variant,
      season,
      exDie,
      players: typed.players.map((player) => ({
        ...player,
        supplyDie: exDie ? (player.supplyDie ?? null) : null,
        yahtzeeBonus: player.yahtzeeBonus ?? 0,
      })),
    };
  }
  const legacy = state as LegacyYatzyState;
  return {
    round: legacy.round,
    finished: legacy.finished,
    variant: 'scandinavian',
    exDie: false,
    season: null,
    players: [
      {
        dice: legacy.dice,
        held: legacy.held,
        rollsUsed: legacy.rollsUsed,
        scores: legacy.scores,
        diceByCategory: legacy.diceByCategory ?? {},
        supplyDie: null,
        yahtzeeBonus: 0,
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

function fiveOfAKindFace(dice: readonly number[]): number | null {
  const counts = countsOf(dice);
  for (let face = 1; face <= 6; face += 1) {
    if (counts[face] === 5) return face;
  }
  return null;
}

/** 北美 Yahtzee 的 Joker 是否生效：五同、Yahtzee 格已填、对应点数上区格也已填。 */
function jokerActive(
  category: YatzyCategory,
  dice: readonly number[],
  scores: Partial<Record<YatzyCategory, number>>,
): boolean {
  if (
    category !== 'fullHouse' &&
    category !== 'smallStraight' &&
    category !== 'largeStraight'
  ) {
    return false;
  }
  const face = fiveOfAKindFace(dice);
  if (face === null) return false;
  return scores.yatzy !== undefined && scores[UPPER_BY_FACE[face - 1]] !== undefined;
}

function hasStraight(counts: readonly number[], faces: readonly number[]): boolean {
  return faces.every((face) => counts[face] >= 1);
}

function scoreAmericanCategory(
  category: YatzyCategory,
  dice: readonly number[],
  scores: Partial<Record<YatzyCategory, number>>,
): number {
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
    case 'onePair':
    case 'twoPairs':
      // 北美 Yahtzee 没有这两格。
      return 0;
    case 'threeOfAKind':
      return counts.some((count) => count >= 3) ? sum(dice) : 0;
    case 'fourOfAKind':
      return counts.some((count) => count >= 4) ? sum(dice) : 0;
    case 'smallStraight':
      if (fiveOfAKindFace(dice) !== null) return jokerActive(category, dice, scores) ? 30 : 0;
      return hasStraight(counts, [1, 2, 3, 4]) ||
        hasStraight(counts, [2, 3, 4, 5]) ||
        hasStraight(counts, [3, 4, 5, 6])
        ? 30
        : 0;
    case 'largeStraight':
      if (fiveOfAKindFace(dice) !== null) return jokerActive(category, dice, scores) ? 40 : 0;
      return hasStraight(counts, [1, 2, 3, 4, 5]) || hasStraight(counts, [2, 3, 4, 5, 6])
        ? 40
        : 0;
    case 'fullHouse': {
      if (fiveOfAKindFace(dice) !== null) {
        return jokerActive(category, dice, scores) ? 25 : 0;
      }
      const triples = [6, 5, 4, 3, 2, 1].filter((face) => counts[face] === 3);
      const pairs = [6, 5, 4, 3, 2, 1].filter((face) => counts[face] === 2);
      return triples.length === 1 && pairs.length === 1 ? 25 : 0;
    }
    case 'chance':
      return sum(dice);
    case 'yatzy':
      return fiveOfAKindFace(dice) !== null ? 50 : 0;
    default:
      return 0;
  }
}

export interface SeasonFaceStats {
  water: number;
  earth: number;
  fire: number;
  air: number;
  summon: number;
  transmute: number;
  card: number;
  crystals: number;
  /** 6 水晶骰面的数量（“六圆晶”/“十全老人”判断用）。 */
  crystalSix: number;
  /** 属于 6 水晶、抽牌或晶化能力的骰面数量（“六圆晶”要求五颗全是这些面）。 */
  specialFaces: number;
  pips: number[];
}

export function seasonFaceStats(season: YatzySeason, dice: readonly number[]): SeasonFaceStats {
  const stats: SeasonFaceStats = {
    water: 0,
    earth: 0,
    fire: 0,
    air: 0,
    summon: 0,
    transmute: 0,
    card: 0,
    crystals: 0,
    crystalSix: 0,
    specialFaces: 0,
    pips: [],
  };
  const diceDefs = yatzySeasonDice(season);
  for (let index = 0; index < DICE_COUNT; index += 1) {
    const face = diceDefs[index]?.faces[(dice[index] ?? 1) - 1];
    if (!face) continue;
    const rewards = face.rewards;
    if (rewards.summon) stats.summon += 1;
    if (rewards.transmute) stats.transmute += 1;
    if (rewards.card) stats.card += 1;
    if (rewards.crystals === 6) stats.crystalSix += 1;
    if (rewards.crystals === 6 || rewards.card || rewards.transmute) stats.specialFaces += 1;
    stats.crystals += rewards.crystals ?? 0;
    stats.water += rewards.water ?? 0;
    stats.earth += rewards.earth ?? 0;
    stats.fire += rewards.fire ?? 0;
    stats.air += rewards.air ?? 0;
    stats.pips.push(face.pip);
  }
  return stats;
}

function seasonElementCount(stats: SeasonFaceStats, category: YatzyCategory): number {
  for (const element of yatzyElements) {
    if (YATZY_ELEMENT_CATEGORIES[element] === category) return stats[element];
  }
  return 0;
}

/** 从已经汇总的骰面奖励计算一个四季骰格子的分数。 */
export function scoreSeasonCategoryFromStats(
  category: YatzyCategory,
  stats: SeasonFaceStats,
  season: YatzySeason,
): number {
  if (Object.values(YATZY_ELEMENT_CATEGORIES).includes(category)) {
    return seasonElementCount(stats, category) * yatzyElementMultiplier(season, category);
  }
  const pipsTotal = stats.pips.reduce((total, pip) => total + pip, 0);
  switch (category) {
    case 'stars':
      return stats.summon * 4;
    case 'crystals':
      return stats.crystals * 2;
    case 'steps':
      return pipsTotal * 2;
    case 'cards':
      return stats.card * 15;
    case 'transmute':
      return stats.transmute * 5;
    case 'triad': {
      const info = YATZY_SEASON_INFO[season];
      const active = [info.element, info.secondaryElement, info.scarceElement];
      const counts = active.map((element) => stats[element]);
      return counts[0] > 0 && counts.every((count) => count === counts[0]) ? 35 : 0;
    }
    case 'starCrystal':
      return yatzyElements.reduce((total, element) => total + stats[element], 0) === 10
        ? 20
        : 0;
    case 'starCrystalCard':
      return stats.specialFaces === DICE_COUNT &&
        stats.crystalSix > 0 &&
        stats.card > 0 &&
        stats.transmute > 0
        ? 40
        : 0;
    case 'allPips':
      return stats.pips.length === DICE_COUNT &&
        stats.pips.every((pip) => pip === stats.pips[0])
        ? 40
        : 0;
    case 'elementTide': {
      const info = YATZY_SEASON_INFO[season];
      const active = [info.element, info.secondaryElement, info.scarceElement];
      return Math.max(...active.map((element) => stats[element])) * 4;
    }
    case 'tenElders': {
      const info = YATZY_SEASON_INFO[season];
      const active = [info.element, info.secondaryElement, info.scarceElement];
      const pips = new Set(stats.pips);
      return [1, 2, 3].every((pip) => pips.has(pip)) &&
        active.every((element) => stats[element] >= 1) &&
        stats.crystalSix > 0 &&
        stats.card > 0 &&
        stats.transmute > 0 &&
        stats.summon > 0
        ? 50
        : 0;
    }
    case 'fifteenTruth':
      return stats.crystals === 15
        ? yatzyElements.reduce((total, element) => total + stats[element], 0) * 6
        : 0;
    default:
      return 0;
  }
}

/** 四季骰计分：骰子点数数组是五个位置的骰面编号（1–6），不是点数。 */
export function scoreSeasonCategory(
  category: YatzyCategory,
  dice: readonly number[],
  season: YatzySeason,
): number {
  return scoreSeasonCategoryFromStats(category, seasonFaceStats(season, dice), season);
}

/** 单个格子的得分（不含额外五同奖励）；未满足条件返回 0（规则允许填 0）。 */
export function scoreCategory(
  category: YatzyCategory,
  dice: readonly number[],
  variant: YatzyVariant = 'scandinavian',
  scores: Partial<Record<YatzyCategory, number>> = {},
  season: YatzySeason | null = null,
): number {
  if (variant === 'seasons') return scoreSeasonCategory(category, dice, season ?? 'winter');
  if (variant === 'american') return scoreAmericanCategory(category, dice, scores);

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
    default:
      return 0;
  }
}

/** 北美 Yahtzee 的额外五同奖励：Yahtzee 格已经填了 50，再掷出五同每格 +100。 */
export function yahtzeeBonusOf(
  dice: readonly number[],
  scores: Partial<Record<YatzyCategory, number>>,
  variant: YatzyVariant = 'scandinavian',
): number {
  if (variant !== 'american') return 0;
  return fiveOfAKindFace(dice) !== null && scores.yatzy === 50 ? 100 : 0;
}

export function upperSubtotalOf(
  scores: Partial<Record<YatzyCategory, number>>,
  variant: YatzyVariant = 'scandinavian',
  season: YatzySeason | null = null,
): number {
  return yatzyUpperFor(variant, season).reduce(
    (total, category) => total + (scores[category] ?? 0),
    0,
  );
}

export function upperBonusOf(
  scores: Partial<Record<YatzyCategory, number>>,
  variant: YatzyVariant = 'scandinavian',
  season: YatzySeason | null = null,
): number {
  return upperSubtotalOf(scores, variant, season) >= yatzyUpperBonusTarget(variant)
    ? YATZY_VARIANT_UPPER_BONUS[variant]
    : 0;
}

export function lowerTotalOf(
  scores: Partial<Record<YatzyCategory, number>>,
  variant: YatzyVariant = 'scandinavian',
  season: YatzySeason | null = null,
): number {
  return yatzyLowerFor(variant, season).reduce(
    (total, category) => total + (scores[category] ?? 0),
    0,
  );
}

export function totalOf(
  scores: Partial<Record<YatzyCategory, number>>,
  variant: YatzyVariant = 'scandinavian',
  yahtzeeBonus = 0,
  season: YatzySeason | null = null,
): number {
  return (
    upperSubtotalOf(scores, variant, season) +
    upperBonusOf(scores, variant, season) +
    lowerTotalOf(scores, variant, season) +
    yahtzeeBonus
  );
}

function filledCount(
  scores: Partial<Record<YatzyCategory, number>>,
  variant: YatzyVariant,
  season: YatzySeason | null,
): number {
  return yatzyCategoriesFor(variant, season).filter(
    (category) => scores[category] !== undefined,
  ).length;
}

function fail(code: string, message: string): ReduceResult<YatzyState> {
  return { ok: false, code, message };
}

function freshTurn(rng: RandomSource): Pick<YatzyPlayerState, 'dice' | 'held' | 'rollsUsed'> {
  return {
    dice: rollDice(rng),
    held: new Array<boolean>(DICE_COUNT).fill(false),
    rollsUsed: 1,
  };
}

function initialPlayer(rng: RandomSource, supplyDie: number | null): YatzyPlayerState {
  return {
    ...freshTurn(rng),
    scores: {},
    diceByCategory: {},
    supplyDie,
    yahtzeeBonus: 0,
  };
}

function allFilled(
  players: readonly YatzyPlayerState[],
  variant: YatzyVariant,
  season: YatzySeason | null,
): boolean {
  return players.every(
    (player) =>
      filledCount(player.scores, variant, season) ===
      yatzyCategoriesFor(variant, season).length,
  );
}

function totalsOf(
  players: readonly YatzyPlayerState[],
  variant: YatzyVariant,
  season: YatzySeason | null,
): number[] {
  return players.map((player) =>
    totalOf(player.scores, variant, player.yahtzeeBonus ?? 0, season),
  );
}

/** 唯一最高分才算胜者；平局返回 null（个人主页记平局）。 */
function winnerOf(
  players: readonly YatzyPlayerState[],
  variant: YatzyVariant,
  season: YatzySeason | null,
): number | null {
  if (players.length < 2) return null;
  const totals = totalsOf(players, variant, season);
  const best = Math.max(...totals);
  const leaders = totals
    .map((total, seat) => ({ total, seat }))
    .filter((entry) => entry.total === best);
  return leaders.length === 1 ? leaders[0].seat : null;
}

function rankingsOf(
  players: readonly YatzyPlayerState[],
  variant: YatzyVariant,
  season: YatzySeason | null,
): Array<{
  seat: number;
  rank: number;
  score: number;
}> {
  const rows = totalsOf(players, variant, season)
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
  variant: YatzyVariant,
  exDie: boolean,
  season: YatzySeason | null,
): YatzyPlayerView {
  const categories = yatzyCategoriesFor(variant, season);
  const filled = filledCount(player.scores, variant, season);
  const finished = filled === categories.length;
  const waiting = !finished && !globalFinished && filled >= round;
  const active = !finished && !waiting && !globalFinished;
  const yahtzeeBonus = player.yahtzeeBonus ?? 0;
  // 经典规则保持旧版 15 格视图（北美多出的 pair 格为 null），四季只返回当季 15 格。
  const viewCategories = variant === 'seasons' ? categories : YATZY_CATEGORIES;

  const scores = Object.fromEntries(
    viewCategories.map((category) => [category, player.scores[category] ?? null]),
  ) as Record<YatzyCategory, number | null>;

  const diceByCategory = Object.fromEntries(
    viewCategories.map((category) => [
      category,
      player.diceByCategory?.[category]?.slice() ?? null,
    ]),
  ) as Record<YatzyCategory, number[] | null>;

  const potential = Object.fromEntries(
    viewCategories.map((category) => [
      category,
      active &&
      categories.includes(category) &&
      player.scores[category] === undefined
        ? scoreCategory(category, player.dice, variant, player.scores, season)
        : null,
    ]),
  ) as Record<YatzyCategory, number | null>;

  return {
    seat,
    dice: active ? player.dice.slice() : [],
    held: active ? player.held.slice() : new Array<boolean>(DICE_COUNT).fill(false),
    supplyDie: exDie ? (player.supplyDie ?? null) : null,
    rollsUsed: active ? player.rollsUsed : MAX_ROLLS,
    rollsLeft: active ? MAX_ROLLS - player.rollsUsed : 0,
    scores,
    diceByCategory,
    potential,
    potentialYahtzeeBonus: active ? yahtzeeBonusOf(player.dice, player.scores, variant) : 0,
    upperSubtotal: upperSubtotalOf(player.scores, variant, season),
    upperBonus: upperBonusOf(player.scores, variant, season),
    upperBonusValue: YATZY_VARIANT_UPPER_BONUS[variant],
    upperBonusTarget: yatzyUpperBonusTarget(variant),
    yahtzeeBonus,
    lowerTotal: lowerTotalOf(player.scores, variant, season),
    total: totalOf(player.scores, variant, yahtzeeBonus, season),
    finished,
    waiting,
  };
}

export const yatzy: GameEngine<YatzyState, YatzyGameView, YatzyAction, YatzyOptions> = {
  setup(playerCount, options, rng): YatzyState {
    if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > MAX_PLAYERS) {
      throw new Error(`骰戏支持 1–${MAX_PLAYERS} 名玩家`);
    }
    const variant = variantOf(options ?? {});
    const exDie = variant !== 'seasons' && options?.exDie === '1';
    const season =
      variant === 'seasons' ? yatzySeasons[rng.int(yatzySeasons.length)] : null;
    return {
      round: 1,
      finished: false,
      variant,
      exDie,
      season,
      players: Array.from({ length: playerCount }, () =>
        initialPlayer(rng, exDie ? rng.int(6) + 1 : null),
      ),
    };
  },

  reduce(state, seat, action, ctx): ReduceResult<YatzyState> {
    const current = normalize(state);
    const variant = variantOf(current);
    const season = seasonOf(current);
    const categories = yatzyCategoriesFor(variant, season);
    if (current.finished || allFilled(current.players, variant, season)) {
      return fail('game_over', '这局已经结束了');
    }
    if (seat < 0 || seat >= current.players.length) {
      return fail('not_your_turn', '这个座位没有玩家');
    }

    const player = current.players[seat];
    const filled = filledCount(player.scores, variant, season);
    if (filled === categories.length) {
      return fail('game_over', '你的格子已经填完了');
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

    if (action.type === 'swap') {
      if (!current.exDie) {
        return fail('ex_die_disabled', '这一局没有启用 EX 骰');
      }
      if (typeof player.supplyDie !== 'number') {
        return fail('no_supply_die', '供应区没有骰子');
      }
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= player.dice.length) {
        return fail('bad_action', '没有这颗骰子');
      }
      const dice = player.dice.slice();
      const held = player.held.slice();
      const oldDie = dice[action.index];
      dice[action.index] = player.supplyDie;
      // 置换进来的是一颗新骰子，不沿用原来的保留状态。
      held[action.index] = false;
      const players = current.players.slice();
      players[seat] = { ...player, dice, held, supplyDie: oldDie };
      return {
        ok: true,
        state: { ...current, players },
        events: [
          {
            type: 'swapped',
            seat,
            index: action.index,
            die: player.supplyDie,
            supplyDie: oldDie,
          },
        ],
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
      if (!categories.includes(category)) {
        return fail('category_unavailable', `${YATZY_VARIANT_LABELS[variant]}没有这一格`);
      }
      if (player.scores[category] !== undefined) {
        return fail('category_taken', '这个格子已经填过了');
      }

      const points = scoreCategory(category, player.dice, variant, player.scores, season);
      const bonus = yahtzeeBonusOf(player.dice, player.scores, variant);
      const yahtzeeBonus = (player.yahtzeeBonus ?? 0) + bonus;
      const scores = { ...player.scores, [category]: points };
      // 先留一份本回合的骰面，再进入下一轮；这是战绩图逐格骰形的唯一来源。
      const diceByCategory = { ...player.diceByCategory, [category]: player.dice.slice() };
      const players = current.players.slice();
      players[seat] = { ...player, scores, diceByCategory, yahtzeeBonus };

      const counts = players.map((entry) => filledCount(entry.scores, variant, season));
      const done = counts.every((count) => count === categories.length);
      const roundDone = counts.every((count) => count >= current.round);
      const scoredEvent: GameEvent = {
        type: 'scored',
        seat,
        category,
        points,
        yahtzeeBonus: bonus,
        total: totalOf(scores, variant, yahtzeeBonus, season),
        waiting: !done && !roundDone,
      };

      if (done) {
        const totals = totalsOf(players, variant, season);
        return {
          ok: true,
          state: { ...current, players, finished: true, round: categories.length },
          events: [
            scoredEvent,
            {
              type: 'game_over',
              winner: winnerOf(players, variant, season),
              totals,
              level: 'major',
            },
          ],
        };
      }

      if (roundDone) {
        const nextPlayers = players.map((entry) => ({
          ...entry,
          ...freshTurn(ctx.rng),
          scores: entry.scores,
          diceByCategory: entry.diceByCategory,
          supplyDie: entry.supplyDie,
          yahtzeeBonus: entry.yahtzeeBonus,
        }));
        return {
          ok: true,
          state: {
            ...current,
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
    const variant = variantOf(current);
    const season = seasonOf(current);
    const finished = current.finished || allFilled(current.players, variant, season);
    return {
      variant,
      exDie: current.exDie === true,
      season,
      round: current.round,
      maxRounds: yatzyCategoriesFor(variant, season).length,
      players: current.players.map((player, seat) =>
        playerView(
          player,
          seat,
          current.round,
          finished,
          variant,
          current.exDie === true,
          season,
        ),
      ),
      finished,
    };
  },

  finished(state) {
    const current = normalize(state);
    return current.finished || allFilled(current.players, variantOf(current), seasonOf(current));
  },
  // 单人局没有对手；多人局只有唯一最高分算胜者，平局返回 null。
  winner: (state) => {
    const current = normalize(state);
    return winnerOf(current.players, variantOf(current), seasonOf(current));
  },
  // 所有人同时行动，没有先后手。
  turn: () => null,
  rankings(state) {
    const current = normalize(state);
    const variant = variantOf(current);
    const season = seasonOf(current);
    if (!current.finished && !allFilled(current.players, variant, season)) return [];
    return rankingsOf(current.players, variant, season);
  },
};
