import {
  YATZY_ELEMENT_CATEGORIES,
  yatzyElementMultiplier,
  type YatzyCategory,
  type YatzySeason,
  type YatzyVariant,
} from '@bgx/protocol/games/yatzy';

/** 计分格的中文名；UI、规则提示和战绩图共用，避免三处文案漂移。 */
export const YATZY_LABELS: Record<YatzyCategory, string> = {
  ones: '一点',
  twos: '二点',
  threes: '三点',
  fours: '四点',
  fives: '五点',
  sixes: '六点',
  onePair: '一对',
  twoPairs: '两对',
  threeOfAKind: '三条',
  fourOfAKind: '四条',
  smallStraight: '小顺',
  largeStraight: '大顺',
  fullHouse: '葫芦',
  chance: '机会',
  yatzy: 'Yatzy',
  elementWater: '水元素',
  elementEarth: '土元素',
  elementFire: '火元素',
  elementAir: '风元素',
  stars: '唤能',
  crystals: '水晶',
  steps: '步数',
  cards: '抽牌',
  transmute: '晶化',
  triad: '三素均衡',
  starCrystal: '魔法书',
  starCrystalCard: '晶化魔盘',
  allPips: '五步同值',
  elementTide: '生命药剂',
  tenElders: '无需特权',
  fifteenTruth: '十五之理',
};

/** 北美规则里五同格叫 Yahtzee。 */
export const YATZY_AMERICAN_LABELS: Record<YatzyCategory, string> = {
  ...YATZY_LABELS,
  yatzy: 'Yahtzee',
};

export const YATZY_SHORT_LABELS: Record<YatzyCategory, string> = {
  ...YATZY_LABELS,
};

export function yatzyLabelsFor(
  variant: YatzyVariant,
  season: YatzySeason | null = null,
): Record<YatzyCategory, string> {
  const base = variant === 'american' ? YATZY_AMERICAN_LABELS : YATZY_LABELS;
  if (variant !== 'seasons' || !season) return base;
  const labels: Record<YatzyCategory, string> = { ...base };
  for (const [element, category] of Object.entries(YATZY_ELEMENT_CATEGORIES)) {
    const multiplier = yatzyElementMultiplier(season, category);
    if (multiplier > 0) {
      labels[category] = `${labels[category]} ×${multiplier}`;
    }
  }
  return labels;
}
