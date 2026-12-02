import type { SeasonsCardDef } from './seasons.js';
import { WORKBOOK_CARDS } from './seasons-workbook.js';

const entries = [
  [91, 'Iguramel the Banisher', 'iguramel', 'on_summon', ['on_summon']],
  [92, 'Crystal Titan', 'crystal_titan', 'activation', ['activation', 'opponent_sacrifice']],
  [93, 'Ragfield’s Orb', 'ragfields_orb', 'on_summon', ['on_summon']],
  [94, 'Speedwall the Escapist', 'speedwall', 'permanent', ['opponent_draw']],
] as const;

export const PROMO_CARDS: readonly SeasonsCardDef[] = entries.map(([id, nameEn, key, trigger, triggers]) => {
  const row = WORKBOOK_CARDS.find((card) => card.id === id)!;
  return {
    id, nameZh: row.name, nameEn, extension: 'promo',
    type: row.type === '神仆' ? 'familiar' : 'magic_item',
    points: row.points ?? 0, cost: { ...row.costs[0] },
    costByPlayers: { '2': { ...row.costs[0] }, '3': { ...row.costs[1] }, '4': { ...row.costs[2] } },
    desc: row.desc,
    effect: { trigger, type: 'custom', typeKey: key, triggers: [...triggers],
      abilities: [{ kind: key }] },
  };
});
