import { afterEach, describe, expect, it } from 'vitest';
import type { SeasonsCardDef } from '@bgx/protocol/games/seasons';
import { createRng } from '../../random.js';
import { seasons, type SeasonsState } from './engine.js';
import { cardById, registerCards, unregisterCards } from './cards/registry.js';
import { validateCardPool } from './cards/support.js';

const DIY_ID = 9001;
const example: SeasonsCardDef = {
  id: DIY_ID, nameZh: 'DIY 测试卡', nameEn: 'DIY test card', type: 'magic_item',
  cost: { water: 0, air: 0, fire: 0, earth: 0, crystal: 0 },
  points: 2, desc: '进场时获得 6 水晶。',
  effect: { trigger: 'on_summon', triggers: ['on_summon'], type: 'gain_crystals', amount: 6 },
};
afterEach(() => unregisterCards([DIY_ID]));

describe('existing DIY registration contract', () => {
  it('registers a data-only card that reuses an existing handler and enters a custom pool', () => {
    registerCards([example]);
    expect(validateCardPool([example])).toEqual([]);
    const state = seasons.setup(2, {
      customDeck: [...Array.from({ length: 12 }, (_, i) => i + 1), DIY_ID].join(','),
    }, createRng('diy-registry'));
    const all = [...state.deck, ...state.players.flatMap((player) => player.draftHand)];
    expect(all.filter((card) => card.i === DIY_ID)).toHaveLength(2);
    expect(cardById(DIY_ID)).toEqual(example);
  });
  for (const blocked of [false, true]) it(`reuses ordinary timing, crystal suppression and undo (blocked=${blocked})`, () => {
    registerCards([example]);
    const setup = seasons.setup(2, {}, createRng('diy-summon'));
    const state: SeasonsState = {
      ...setup, phase: 'play', turnOwner: 0, currentPicker: 0, pendingChoice: null, pendingQueue: [],
      players: setup.players.map((player, seat) => ({
        ...player, gauge: 5, crystals: 10, hand: seat === 0 ? [{ i: DIY_ID, u: 99901 }] : [],
        played: seat === 0 ? [{ i: 6, u: 99006 }, ...(blocked ? [{ i: 88, u: 99088 }] : [])] : [], cardMarks: {},
      })),
    };
    const result = seasons.reduce(state, 0, { type: 'summon', cardUid: 99901 },
      { now: 0, rng: createRng('diy-action') });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.crystals).toBe(blocked ? 10 : 19);
    const undone = seasons.reduce(result.state, 0, { type: 'undo' },
      { now: 0, rng: createRng('diy-undo') });
    expect(undone.ok).toBe(true);
    if (undone.ok) {
      expect(undone.state.players[0]!.crystals).toBe(10);
      expect(undone.state.players[0]!.hand).toContainEqual({ i: DIY_ID, u: 99901 });
    }
  });
  it('rejects an unknown effect key instead of treating an unsupported DIY card as functional', () => {
    const unsupported = { ...example, effect: { ...example.effect!, type: 'not_registered' } };
    registerCards([unsupported]);
    expect(validateCardPool([unsupported]).some((issue) => issue.cardId === DIY_ID)).toBe(true);
    expect(() => seasons.setup(2, {
      customDeck: [...Array.from({ length: 12 }, (_, i) => i + 1), DIY_ID].join(','),
    }, createRng('diy-reject'))).toThrow(/卡池校验失败/);
  });
});
