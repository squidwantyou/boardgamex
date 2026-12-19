import { z } from 'zod';
import type { GameCatalog } from '../index.js';

export const yatzyCatalog: GameCatalog = {
  id: 'yatzy',
  name: '骰戏',
  tagline: '五颗骰子，两种经典计分表，一桌人同时开局',
  description:
    '骰戏就是世界流行的快艇骰子（Yatzy，北美常称 Yahtzee）：一到四人同时进行，每人有自己的五颗骰子；每回合最多掷三次，把点数填进一个格子。开局可选斯堪的纳维亚 Yatzy 或北美 Yahtzee 计分规则，也可启用 EX 骰。全部格子填满后比总分。',
  minPlayers: 1,
  maxPlayers: 4,
  order: 20,
  rules: [
    '骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）：一到四人同时进行，每人有自己的五颗骰子。',
    '开局设置里可以加入 1–3 个 AI 对手，也可以选择计分规则和是否启用 EX 骰。',
    '每一轮所有人同时行动：各自掷骰、保留、填一格；等所有人都填完这一轮，才一起进入下一轮。',
    '每回合最多掷三次：首掷之后可以重掷任意颗没有保留的骰子。',
    '点一下骰子保留它，再点一下放回；保留的骰子不会被重掷。',
    '每回合必须选一个还没用过的格子填分，可以填 0，填过就不能改。',
    '上区（一点到六点）：只加对应点数的骰子；上区小计达到 63 分触发奖励。',
    '斯堪的纳维亚 Yatzy：共 15 格，上区奖励 50 分。一对取最大对子；两对是两个不同点数的对子之和；三条/四条按构成点数×3/×4；小顺 15、大顺 20；葫芦为严格 3+2 且得五颗总和；Yatzy 五同 50；机会为总和。',
    '北美 Yahtzee：共 13 格，上区奖励 35 分。三条/四条得五颗总和；葫芦 25；小顺 30；大顺 40；Yahtzee 五同 50；机会为总和。',
    '北美 Yahtzee 的额外五同：Yahtzee 格已填 50 后，再掷出五同每格额外 +100；若 Yahtzee 格与对应点数上区格都已填，Joker 规则让五同在葫芦/小顺/大顺格按 25/30/40 计分。',
    'EX 骰：开局时每人额外掷一颗骰子放在供应区；自己的回合中任何时候，都可以选一颗手上的骰子与供应骰置换，不消耗掷骰次数。',
    '全部格子填满后结算：上区 + 上区奖励 + 五同奖励（北美）+ 下区；总分最高者获胜，同分并列。',
  ],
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
        '斯堪的纳维亚 Yatzy 共 15 格、上区奖励 50；北美 Yahtzee 共 13 格、上区奖励 35，并带额外五同奖励与 Joker。',
      type: 'select',
      choices: [
        { value: 'scandinavian', label: '斯堪的纳维亚 Yatzy' },
        { value: 'american', label: '北美 Yahtzee' },
      ],
      default: 'scandinavian',
    },
    {
      id: 'exDie',
      label: 'EX 骰',
      description:
        '开局每人额外掷一颗骰子放进供应区；自己的回合中随时可以用手上骰子与它置换，不消耗掷骰次数。',
      type: 'select',
      choices: [
        { value: '0', label: '不使用' },
        { value: '1', label: '使用 EX 骰' },
      ],
      default: '0',
    },
  ],
};

export const yatzyVariants = ['scandinavian', 'american'] as const;
export type YatzyVariant = (typeof yatzyVariants)[number];

export const yatzyOptionsSchema = z
  .object({
    opponents: z.enum(['0', '1', '2', '3']),
    variant: z.enum(yatzyVariants),
    exDie: z.enum(['0', '1']),
  })
  .strict();
export type YatzyOptions = z.infer<typeof yatzyOptionsSchema>;

export const yatzyCategorySchema = z.enum([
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
]);

export type YatzyCategory = z.infer<typeof yatzyCategorySchema>;

export const YATZY_CATEGORIES: readonly YatzyCategory[] = yatzyCategorySchema.options;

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

export const YATZY_VARIANT_CATEGORIES: Record<YatzyVariant, readonly YatzyCategory[]> = {
  scandinavian: YATZY_CATEGORIES,
  american: YATZY_AMERICAN_CATEGORIES,
};

export const YATZY_VARIANT_UPPER: Record<YatzyVariant, readonly YatzyCategory[]> = {
  scandinavian: YATZY_UPPER,
  american: YATZY_UPPER,
};

export const YATZY_VARIANT_LOWER: Record<YatzyVariant, readonly YatzyCategory[]> = {
  scandinavian: YATZY_LOWER,
  american: YATZY_AMERICAN_LOWER,
};

export const YATZY_VARIANT_LABELS: Record<YatzyVariant, string> = {
  scandinavian: '斯堪的纳维亚 Yatzy',
  american: '北美 Yahtzee',
};

/** 上区奖励门槛：两种规则都是 63 分，但奖励分不同。 */
export const YATZY_UPPER_BONUS_TARGET = 63;
export const YATZY_UPPER_BONUS = 50;
export const YATZY_VARIANT_UPPER_BONUS: Record<YatzyVariant, number> = {
  scandinavian: 50,
  american: 35,
};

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
  /** 是否启用 EX 骰 */
  exDie: boolean;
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
