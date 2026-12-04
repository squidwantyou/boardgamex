import type { YatzyCategory } from '@bgx/protocol/games/yatzy';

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
};

export const YATZY_SHORT_LABELS: Record<YatzyCategory, string> = {
  ...YATZY_LABELS,
};
