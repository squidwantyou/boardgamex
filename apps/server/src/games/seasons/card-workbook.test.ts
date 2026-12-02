import { describe, expect, it } from 'vitest';
import { WORKBOOK_CARDS } from '@bgx/protocol/games/seasons-workbook';
import { SEASONS_CARDS } from './cards/base.js';
import { resolveCost } from './rules/play.js';

describe('卡牌基本数据与效果内容.xlsx: suggested text is authoritative', () => {
  it('contains exactly the 94 approved identities, excluding backup artwork', () => {
    expect(SEASONS_CARDS.map((card) => card.id)).toEqual(Array.from({ length: 94 }, (_, i) => i + 1));
    expect(WORKBOOK_CARDS).toHaveLength(94);
  });
  for (const source of WORKBOOK_CARDS) {
    it(`#${source.id} matches its name, printed points, type and effective text`, () => {
      const def = SEASONS_CARDS.find((card) => card.id === source.id)!;
      expect(def.nameZh).toBe(source.name);
      if (source.points !== null) expect(def.points).toBe(source.points);
      expect(def.desc).toBe(source.desc);
      expect(def.type).toBe(source.type === '神仆' ? 'familiar' : 'magic_item');
    });
    for (const count of [2, 3, 4]) it(`#${source.id} has the workbook cost for ${count} players`, () => {
      const def = SEASONS_CARDS.find((card) => card.id === source.id)!;
      expect(resolveCost(def, count)).toEqual(source.costs[count - 2]);
      if (def.id === 31) expect(def.costFlexible).toEqual({ min: 1, max: 4, maxPerType: 1 });
    });
  }
});
