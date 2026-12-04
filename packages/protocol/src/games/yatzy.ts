import { z } from 'zod';
import type { GameCatalog } from '../index.js';

export const yatzyCatalog: GameCatalog = {
  id: 'yatzy',
  name: '骰戏',
  tagline: '五颗骰子，十五个格子，一个人的十五回合',
  description:
    '骰戏就是世界流行的快艇骰子（Yatzy，北美常称 Yahtzee）：每回合最多掷三次，留下想要的骰子，把点数填进十五个格子之一。上区凑满 63 分有奖励，十五回合后结算总分。',
  minPlayers: 1,
  maxPlayers: 1,
  order: 20,
  rules: [
    '骰戏就是世界流行的「快艇骰子」（Yatzy，北美常称 Yahtzee）：五颗骰子、十五个计分格，一个人也能开局。',
    '每回合最多掷三次：首掷之后可以重掷任意颗没有保留的骰子。',
    '点一下骰子保留它，再点一下放回；保留的骰子不会被重掷。',
    '每回合必须选一个还没用过的格子填分，可以填 0，填过就不能改。',
    '上区（一点到六点）：只加对应点数的骰子；上区小计达到 63 分，额外奖励 50 分。',
    '一对：取点数最大的一对，得该点数 ×2。',
    '两对：两个不同点数的对子之和；四同点加一张散骰不能拆成两对。',
    '三条：三颗同点，得该点数 ×3；五同点也只计三颗。',
    '四条：四颗同点，得该点数 ×4；五同点也只计四颗。',
    '小顺：同时含 1-2-3-4-5，固定 15 分。',
    '大顺：同时含 2-3-4-5-6，固定 20 分。',
    '葫芦：严格三颗同点加一对，得五颗骰子总和；五同点不算葫芦。',
    '机会：五颗骰子点数总和。',
    'Yatzy：五颗同点，固定 50 分。',
    '十五个格子填满后结算：上区 + 奖励 + 下区，总分越高越好。',
  ],
  options: [],
};

export const yatzyOptionsSchema = z.object({}).strict();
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

/** 上区奖励门槛：斯堪的纳维亚 Yatzy 是 63 分 +50。 */
export const YATZY_UPPER_BONUS_TARGET = 63;
export const YATZY_UPPER_BONUS = 50;

export interface YatzyGameView {
  /** 当前五颗骰子，1–6 */
  dice: number[];
  /** 与 dice 等长；true 表示这颗骰子已保留 */
  held: boolean[];
  /** 本回合已经掷了几次（1–3） */
  rollsUsed: number;
  /** 还能重掷几次（0–2） */
  rollsLeft: number;
  /** 当前回合，1–15；结束后固定为 15 */
  round: number;
  /** 已填格子的分数；未填为 null */
  scores: Record<YatzyCategory, number | null>;
  /**
   * 每个已填格子当时实际掷出的五颗骰子；未填或旧对局没有记录时为 null。
   * 战绩图用它还原每一格的骰形，而不是只展示最后一掷。
   */
  diceByCategory: Record<YatzyCategory, number[] | null>;
  /** 以当前骰面立刻填该格能得的分；已填格为 null */
  potential: Record<YatzyCategory, number | null>;
  upperSubtotal: number;
  /** 已经拿到的上区奖励，0 或 50 */
  upperBonus: number;
  upperBonusTarget: number;
  total: number;
  finished: boolean;
}

export type YatzyAction =
  | { type: 'roll' }
  | { type: 'hold'; index: number; held: boolean }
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
  z.object({ type: z.literal('score'), category: yatzyCategorySchema }).strict(),
]);
