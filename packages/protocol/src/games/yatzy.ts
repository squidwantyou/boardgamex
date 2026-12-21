import { z } from 'zod';
import type { GameCatalog } from '../index.js';
import {
  YATZY_SEASON_INFO,
  yatzyElements,
  yatzySeasonDice,
  yatzySeasons,
  type YatzyElement,
  type YatzySeason,
  type YatzySeasonDie,
} from './yatzy-season-dice.js';

export * from './yatzy-season-dice.js';

export const yatzyClassicVariants = ['scandinavian', 'american'] as const;
export type YatzyClassicVariant = (typeof yatzyClassicVariants)[number];
export const yatzyVariants = [...yatzyClassicVariants, 'seasons'] as const;
export type YatzyVariant = (typeof yatzyVariants)[number];

const YATZY_COMMON_RULES = [
  '骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）：1–4 人同时进行，每人有自己的 5 颗骰子。',
  '开局可加入 1–3 个 AI 对手，并选择计分规则；经典模式还可启用 EX 骰。',
  '每一轮所有人同时行动：各自掷骰、保留、填一格；等所有人都填完这一轮，才一起进入下一轮。',
  '每回合最多掷三次：首掷之后可以重掷任意颗没有保留的骰子。',
  '点一下骰子保留它，再点一下放回；保留的骰子不会被重掷。',
  '每回合必须选一个还没用过的格子填分，可以填 0，填过就不能改。',
] as const;

const YATZY_EX_RULES = [
  'EX 骰（本局启用）：开局时每人额外掷一颗骰子放在供应区。',
  'EX 置换：自己的回合中任何时候，都可以选一颗手上的骰子与供应骰置换，不消耗掷骰次数。',
] as const;

const YATZY_MODE_RULES: Record<YatzyVariant, readonly string[]> = {
  scandinavian: [
    '【斯堪的纳维亚 Yatzy】本局共 15 格。',
    '上区：一点到六点各一格，只累计对应点数的骰子。',
    '上区奖励：上区合计达到 63 分奖励 50 分。',
    '一对：取最大对子。',
    '两对：取两个不同点数对子之和。',
    '三条：按构成点数 ×3。',
    '四条：按构成点数 ×4。',
    '小顺：15 分。',
    '大顺：20 分。',
    '葫芦：严格 3+2，计五颗骰子总和。',
    'Yatzy 五同：50 分。',
    '机会：五颗骰子总和。',
    '结算：上区 + 上区奖励 + 下区。',
  ],
  american: [
    '【北美 Yahtzee】本局共 13 格。',
    '上区：一点到六点各一格，只累计对应点数的骰子。',
    '上区奖励：上区合计达到 63 分奖励 35 分。',
    '三条：按五颗骰子总和计分。',
    '四条：按五颗骰子总和计分。',
    '葫芦：25 分。',
    '小顺：30 分。',
    '大顺：40 分。',
    'Yahtzee 五同：50 分。',
    '机会：五颗骰子总和。',
    '额外五同：Yahtzee 格已填 50 后，再掷出五同，其他格每格额外 +100。',
    'Joker：若 Yahtzee 格与对应点数上区格都已填，五同在葫芦/小顺/大顺格分别按 25/30/40 计分。',
    '结算：上区 + 上区奖励 + 五同奖励 + 下区。',
  ],
  seasons: [
    '【四季骰】开局随机一个季节，本局固定使用该季节原有的 5 颗骰子；每季只有 3 种元素（最富足、次富足、最稀有），不使用 EX 骰。',
    '上区元素：当季 3 种元素各一格，按图标数计分，最富足 ×1、次富足 ×2、最稀有 ×3。',
    '唤能：每个 2 分。',
    '水晶：每个 1 分。',
    '步数：每步 1 分。',
    '抽牌：每张 6 分。',
    '晶化：每个有晶化能力的骰子 3 分。',
    '上区奖励：上区合计达到 90 分奖励 35 分。',
    '三素均衡：当季 3 种元素数量相同且各至少 1 个，35 分。',
    '魔法书：五颗骰子元素总数为 10，20 分。',
    '晶化魔盘：至少 3 颗骰子提供水晶时，各骰水晶数之和 + 2×含水晶骰子数，否则 0 分。',
    '五步同值：25 分。',
    '生命药剂：当季最多的元素图标数 ×4。',
    '无需特权：至少 2 个抽牌骰子、至少 1 个唤能、当季 3 种元素、至少 1 个晶化骰子，20 分。',
    '十五之理：五颗骰子水晶总点数恰好为 15 时，元素图标总数 ×6。',
    '结算：上区 + 上区奖励 + 下区。',
  ],
};

const YATZY_ALL_RULES: string[] = [
  ...YATZY_COMMON_RULES,
  ...YATZY_MODE_RULES.scandinavian,
  ...YATZY_MODE_RULES.american,
  ...YATZY_MODE_RULES.seasons,
  ...YATZY_EX_RULES,
];

/** 按模式和选项返回本局要展示的规则；四季骰永远不显示 EX 规则。 */
export function yatzyRulesFor(variant: YatzyVariant, exDie = false): string[] {
  return [
    ...YATZY_COMMON_RULES,
    ...YATZY_MODE_RULES[variant],
    ...(variant !== 'seasons' && exDie ? YATZY_EX_RULES : []),
  ];
}

export const yatzyCatalog: GameCatalog = {
  id: 'yatzy',
  name: '骰戏',
  tagline: '五颗骰子，经典计分表与四季骰，一桌人同时开局',
  description:
    '骰戏就是世界流行的快艇骰子（Yatzy，北美常称 Yahtzee）：一到四人同时进行，每人有自己的五颗骰子；每回合最多掷三次。开局可选斯堪的纳维亚 Yatzy、北美 Yahtzee 或四季骰规则；经典规则还可启用 EX 骰。全部格子填满后比总分。',
  minPlayers: 1,
  maxPlayers: 4,
  order: 20,
  rules: YATZY_ALL_RULES,
  options: [
    {
      id: 'opponents',
      label: 'AI 对手',
      description: '开局时加入几个电脑玩家。最多 3 个，和真人一起坐满四人。',
      type: 'select',
      choices: [
        { value: '0', label: '不加 AI' },
        { value: '1', label: '1 个 AI' },
        { value: '2', label: '2 个 AI' },
        { value: '3', label: '3 个 AI' },
      ],
      default: '0',
    },
    {
      id: 'variant',
      label: '计分规则',
      description:
        '斯堪的纳维亚 Yatzy 共 15 格、上区奖励 50；北美 Yahtzee 共 13 格、上区奖励 35，并带额外五同奖励与 Joker；四季骰共 15 格、上区 90 分奖励 35，开局随机一个季节并使用该季原有的 5 颗骰子。',
      type: 'select',
      choices: [
        { value: 'scandinavian', label: '斯堪的纳维亚 Yatzy' },
        { value: 'american', label: '北美 Yahtzee' },
        { value: 'seasons', label: '四季骰（随机季节）' },
      ],
      default: 'scandinavian',
    },
    {
      id: 'exDie',
      label: 'EX 骰',
      description:
        '开局每人额外掷一颗骰子放进供应区；自己的回合中随时可以用手上骰子与它置换，不消耗掷骰次数。仅经典规则生效，四季骰固定不使用 EX 骰。',
      type: 'select',
      choices: [
        { value: '0', label: '不使用' },
        { value: '1', label: '使用 EX 骰' },
      ],
      default: '0',
    },
  ],
};

export const yatzyOptionsSchema = z
  .object({
    opponents: z.enum(['0', '1', '2', '3']),
    variant: z.enum(yatzyVariants),
    exDie: z.enum(['0', '1']),
  })
  .strict();
export type YatzyOptions = z.infer<typeof yatzyOptionsSchema>;

const yatzyCategoryValues = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
  'onePair',
  'twoPairs',
  'threeOfAKind',
  'fourOfAKind',
  'smallStraight',
  'largeStraight',
  'fullHouse',
  'chance',
  'yatzy',
  'elementWater',
  'elementEarth',
  'elementFire',
  'elementAir',
  'stars',
  'crystals',
  'steps',
  'cards',
  'transmute',
  'triad',
  'starCrystal',
  'starCrystalCard',
  'allPips',
  'elementTide',
  'tenElders',
  'fifteenTruth',
] as const;

export const yatzyCategorySchema = z.enum(yatzyCategoryValues);

export type YatzyCategory = z.infer<typeof yatzyCategorySchema>;

/** 经典 15 格（斯堪的纳维亚）。四季骰用独立的季节类别集合，不会混入这里。 */
export const YATZY_CATEGORIES: readonly YatzyCategory[] = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
  'onePair',
  'twoPairs',
  'threeOfAKind',
  'fourOfAKind',
  'smallStraight',
  'largeStraight',
  'fullHouse',
  'chance',
  'yatzy',
];

/** 全部协议的格子（经典 + 四季），用于视图里保持完整 Record。 */
export const YATZY_ALL_CATEGORIES: readonly YatzyCategory[] = yatzyCategoryValues;


export const YATZY_UPPER: readonly YatzyCategory[] = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
];

export const YATZY_LOWER: readonly YatzyCategory[] = [
  'onePair',
  'twoPairs',
  'threeOfAKind',
  'fourOfAKind',
  'smallStraight',
  'largeStraight',
  'fullHouse',
  'chance',
  'yatzy',
];

/** 北美 Yahtzee 的 13 个格子；`yatzy` 在这里就是五同格（界面标签为 Yahtzee）。 */
export const YATZY_AMERICAN_LOWER: readonly YatzyCategory[] = [
  'threeOfAKind',
  'fourOfAKind',
  'fullHouse',
  'smallStraight',
  'largeStraight',
  'yatzy',
  'chance',
];

export const YATZY_AMERICAN_CATEGORIES: readonly YatzyCategory[] = [
  ...YATZY_UPPER,
  ...YATZY_AMERICAN_LOWER,
];

export const YATZY_VARIANT_CATEGORIES: Record<
  YatzyClassicVariant,
  readonly YatzyCategory[]
> = {
  scandinavian: YATZY_CATEGORIES,
  american: YATZY_AMERICAN_CATEGORIES,
};

export const YATZY_VARIANT_UPPER: Record<
  YatzyClassicVariant,
  readonly YatzyCategory[]
> = {
  scandinavian: YATZY_UPPER,
  american: YATZY_UPPER,
};

export const YATZY_VARIANT_LOWER: Record<
  YatzyClassicVariant,
  readonly YatzyCategory[]
> = {
  scandinavian: YATZY_LOWER,
  american: YATZY_AMERICAN_LOWER,
};

export const YATZY_VARIANT_LABELS: Record<YatzyVariant, string> = {
  scandinavian: '斯堪的纳维亚 Yatzy',
  american: '北美 Yahtzee',
  seasons: '四季骰',
};

/** 元素 → 元素区格子。 */
export const YATZY_ELEMENT_CATEGORIES: Record<YatzyElement, YatzyCategory> = {
  water: 'elementWater',
  earth: 'elementEarth',
  fire: 'elementFire',
  air: 'elementAir',
};

export const YATZY_SEASON_SYMBOL_CATEGORIES: readonly YatzyCategory[] = [
  'stars',
  'crystals',
  'steps',
  'cards',
  'transmute',
];

export const YATZY_SEASON_COMBO_CATEGORIES: readonly YatzyCategory[] = [
  'triad',
  'starCrystal',
  'starCrystalCard',
  'allPips',
  'elementTide',
  'tenElders',
  'fifteenTruth',
];

/** 四季骰下区：7 个组合格（含无需特权、十五之理）。 */
export const YATZY_SEASON_LOWER: readonly YatzyCategory[] = YATZY_SEASON_COMBO_CATEGORIES;

/** 每季上区：3 个元素格（最富足、次富足、最稀有）加 5 个符号格。 */
export const YATZY_SEASON_UPPER: Record<YatzySeason, readonly YatzyCategory[]> = {
  winter: ['elementWater', 'elementAir', 'elementFire', ...YATZY_SEASON_SYMBOL_CATEGORIES],
  spring: ['elementEarth', 'elementWater', 'elementAir', ...YATZY_SEASON_SYMBOL_CATEGORIES],
  summer: ['elementFire', 'elementEarth', 'elementWater', ...YATZY_SEASON_SYMBOL_CATEGORIES],
  autumn: ['elementAir', 'elementFire', 'elementEarth', ...YATZY_SEASON_SYMBOL_CATEGORIES],
};

export const YATZY_SEASON_CATEGORIES: Record<YatzySeason, readonly YatzyCategory[]> = {
  winter: [...YATZY_SEASON_UPPER.winter, ...YATZY_SEASON_LOWER],
  spring: [...YATZY_SEASON_UPPER.spring, ...YATZY_SEASON_LOWER],
  summer: [...YATZY_SEASON_UPPER.summer, ...YATZY_SEASON_LOWER],
  autumn: [...YATZY_SEASON_UPPER.autumn, ...YATZY_SEASON_LOWER],
};

/** 某格的元素区乘数：最富足 ×1、次富足 ×2、最稀有 ×3、其余 0。 */
export function yatzyElementMultiplier(
  season: YatzySeason,
  category: YatzyCategory,
): number {
  const info = YATZY_SEASON_INFO[season];
  const element = yatzyElements.find(
    (candidate) => YATZY_ELEMENT_CATEGORIES[candidate] === category,
  );
  if (!element) return 0;
  if (info.element === element) return 1;
  if (info.secondaryElement === element) return 2;
  if (info.scarceElement === element) return 3;
  return 0;
}

export function yatzyCategoriesFor(
  variant: YatzyVariant,
  season?: YatzySeason | null,
): readonly YatzyCategory[] {
  if (variant === 'seasons') return YATZY_SEASON_CATEGORIES[season ?? 'winter'];
  return YATZY_VARIANT_CATEGORIES[variant];
}

export function yatzyUpperFor(
  variant: YatzyVariant,
  season?: YatzySeason | null,
): readonly YatzyCategory[] {
  if (variant === 'seasons') return YATZY_SEASON_UPPER[season ?? 'winter'];
  return YATZY_VARIANT_UPPER[variant];
}

export function yatzyLowerFor(
  variant: YatzyVariant,
  season?: YatzySeason | null,
): readonly YatzyCategory[] {
  if (variant === 'seasons') return YATZY_SEASON_LOWER;
  return YATZY_VARIANT_LOWER[variant];
}

export function yatzyUpperBonusTarget(variant: YatzyVariant): number {
  return variant === 'seasons' ? 90 : 63;
}

/** 经典上区奖励门槛 63；四季骰上区奖励门槛 90。 */
export const YATZY_UPPER_BONUS_TARGET = 63;
export const YATZY_UPPER_BONUS = 50;
export const YATZY_SEASON_UPPER_BONUS_TARGET = 90;
export const YATZY_SEASON_UPPER_BONUS = 35;
export const YATZY_VARIANT_UPPER_BONUS: Record<YatzyVariant, number> = {
  scandinavian: 50,
  american: 35,
  seasons: 35,
};

/** 经典规则的各牌型理论最高分（只看该格本身，不含上区奖励）。 */
const YATZY_CLASSIC_MAX: Record<
  YatzyClassicVariant,
  Partial<Record<YatzyCategory, number>>
> = {
  scandinavian: {
    ones: 5,
    twos: 10,
    threes: 15,
    fours: 20,
    fives: 25,
    sixes: 30,
    onePair: 12,
    twoPairs: 22,
    threeOfAKind: 18,
    fourOfAKind: 24,
    smallStraight: 15,
    largeStraight: 20,
    fullHouse: 28,
    chance: 30,
    yatzy: 50,
  },
  american: {
    ones: 5,
    twos: 10,
    threes: 15,
    fours: 20,
    fives: 25,
    sixes: 30,
    threeOfAKind: 30,
    fourOfAKind: 30,
    fullHouse: 25,
    smallStraight: 30,
    largeStraight: 40,
    yatzy: 50,
    chance: 30,
  },
};

function yatzyMaxElementsWithCrystals(
  dice: readonly YatzySeasonDie[],
  targetCrystals: number,
): number {
  let states = new Map<number, number>([[0, 0]]);
  for (const die of dice) {
    const next = new Map<number, number>();
    for (const [crystals, elements] of states) {
      for (const face of die.faces) {
        const totalCrystals = crystals + (face.rewards.crystals ?? 0);
        if (totalCrystals > targetCrystals) continue;
        const totalElements =
          elements + yatzyElements.reduce((total, element) => total + (face.rewards[element] ?? 0), 0);
        const previous = next.get(totalCrystals);
        if (previous === undefined || totalElements > previous) {
          next.set(totalCrystals, totalElements);
        }
      }
    }
    states = next;
  }
  return states.get(targetCrystals) ?? 0;
}

function yatzyMaxCrystalPlate(dice: readonly YatzySeasonDie[]): number {
  let best = 0;
  const walk = (index: number, crystals: number, crystalDice: number): void => {
    if (index === dice.length) {
      if (crystalDice >= 3) best = Math.max(best, crystals + 2 * crystalDice);
      return;
    }
    for (const face of dice[index].faces) {
      const count = face.rewards.crystals ?? 0;
      walk(index + 1, crystals + count, crystalDice + (count > 0 ? 1 : 0));
    }
  };
  walk(0, 0, 0);
  return best;
}

function yatzySeasonMaxScores(season: YatzySeason): Partial<Record<YatzyCategory, number>> {
  const dice = yatzySeasonDice(season);
  const info = YATZY_SEASON_INFO[season];
  const active = [info.element, info.secondaryElement, info.scarceElement];
  const maxElementIcons = (element: YatzyElement) =>
    dice.reduce(
      (total, die) =>
        total +
        Math.max(...die.faces.map((face) => face.rewards[element] ?? 0)),
      0,
    );
  const maxDiceWith = (predicate: (face: YatzySeasonDie['faces'][number]) => boolean) =>
    dice.filter((die) => die.faces.some(predicate)).length;

  const scores: Partial<Record<YatzyCategory, number>> = {};
  for (const element of yatzyElements) {
    const category = YATZY_ELEMENT_CATEGORIES[element];
    scores[category] = maxElementIcons(element) * yatzyElementMultiplier(season, category);
  }
  scores.stars = maxDiceWith((face) => Boolean(face.rewards.summon)) * 2;
  scores.crystals = dice.reduce(
    (total, die) =>
      total + Math.max(...die.faces.map((face) => face.rewards.crystals ?? 0)),
    0,
  );
  scores.steps =
    dice.reduce((total, die) => total + Math.max(...die.faces.map((face) => face.pip)), 0);
  scores.cards = maxDiceWith((face) => Boolean(face.rewards.card)) * 6;
  scores.transmute = maxDiceWith((face) => Boolean(face.rewards.transmute)) * 3;
  scores.triad = 35;
  scores.starCrystal = 20;
  scores.starCrystalCard = yatzyMaxCrystalPlate(dice);
  scores.allPips = 25;
  scores.elementTide = Math.max(...active.map(maxElementIcons)) * 4;
  scores.tenElders = 20;
  scores.fifteenTruth = yatzyMaxElementsWithCrystals(dice, 15) * 6;
  return scores;
}

/** 某模式（四季骰还需指定季节）的各牌型理论最高分；不支持的牌型不出现。 */
export function yatzyMaxScores(
  variant: YatzyVariant,
  season?: YatzySeason | null,
): Partial<Record<YatzyCategory, number>> {
  if (variant === 'seasons') return yatzySeasonMaxScores(season ?? 'winter');
  return { ...YATZY_CLASSIC_MAX[variant] };
}

export interface YatzyPlayerView {
  /** 座位号，0 起 */
  seat: number;
  /** 当前五颗骰子；已填分等待下一轮或已结束时为空 */
  dice: number[];
  /** 与 dice 等长；true 表示这颗骰子已保留 */
  held: boolean[];
  /** EX 供应区的骰子点数；未启用 EX 骰时为 null */
  supplyDie: number | null;
  /** 本回合已经掷了几次（1–3） */
  rollsUsed: number;
  /** 还能重掷几次（0–2） */
  rollsLeft: number;
  /** 已填格子的分数；未填为 null */
  scores: Record<YatzyCategory, number | null>;
  /**
   * 每个已填格子当时实际掷出的五颗骰子；未填或旧对局没有记录时为 null。
   * 战绩图用它还原每一格的骰形，而不是只展示最后一掷。
   */
  diceByCategory: Record<YatzyCategory, number[] | null>;
  /** 以当前骰面立刻填该格能得的分（不含额外五同奖励）；已填格、等待中或已结束为 null */
  potential: Record<YatzyCategory, number | null>;
  /** 此刻把当前骰面填入任意空格可得的额外五同奖励（0 或 100） */
  potentialYahtzeeBonus: number;
  upperSubtotal: number;
  /** 已经拿到的上区奖励 */
  upperBonus: number;
  upperBonusValue: number;
  upperBonusTarget: number;
  /** 已经累计的额外五同奖励分（北美 Yahtzee，每颗 +100） */
  yahtzeeBonus: number;
  lowerTotal: number;
  total: number;
  /** 这个人的全部格子是否已经填满 */
  finished: boolean;
  /** 本轮已经填分，正在等其他玩家完成本轮 */
  waiting: boolean;
}

export interface YatzyGameView {
  /** 本局采用的计分规则 */
  variant: YatzyVariant;
  /** 是否启用 EX 骰（四季骰固定为 false） */
  exDie: boolean;
  /** 四季骰本局随机到的季节；经典规则为 null */
  season: YatzySeason | null;
  /** 当前共享回合，1–maxRounds；结束后固定为 maxRounds */
  round: number;
  maxRounds: number;
  /** 按座位顺序排列的全部玩家；单人局长度为 1，多人局 2–4 */
  players: YatzyPlayerView[];
  finished: boolean;
}

export type YatzyAction =
  | { type: 'roll' }
  | { type: 'hold'; index: number; held: boolean }
  | { type: 'swap'; index: number }
  | { type: 'score'; category: YatzyCategory };

export const yatzyActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('roll') }).strict(),
  z
    .object({
      type: z.literal('hold'),
      index: z.number().int().min(0).max(4),
      held: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal('swap'), index: z.number().int().min(0).max(4) }).strict(),
  z.object({ type: z.literal('score'), category: yatzyCategorySchema }).strict(),
]);
