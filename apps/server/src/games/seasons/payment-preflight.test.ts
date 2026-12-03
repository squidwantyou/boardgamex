import { describe, expect, it } from 'vitest';
import { ELEMENTS, type Element, type SeasonsAction } from '@bgx/protocol/games/seasons';
import { seasons, type SeasonsState } from './engine.js';
import { createRng } from '../../random.js';

const ctx = { now: 0, rng: createRng('payment-preflight') };
const ref = (i: number, u = 8000 + i) => ({ i, u });
function ready(): SeasonsState {
  const state = seasons.setup(2, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, createRng('payment-preflight'));
  return { ...state, phase: 'play', turnOwner: 0, currentPicker: 0, dicePicked: [0, 1],
    pendingChoice: null, pendingQueue: [], pendingCards: null,
    players: state.players.map((player) => ({ ...player, played: [], hand: [], cardMarks: {},
      energies: { water: 0, fire: 0, air: 0, earth: 0 }, crystals: 20,
      maxEnergy: 30, gauge: 12, activatedThisTurn: [], canTransmute: true })) };
}
function act(state: SeasonsState, action: SeasonsAction): SeasonsState {
  const result = seasons.reduce(state, 0, action, ctx);
  if (!result.ok) throw new Error(result.code + ': ' + result.message);
  return result.state;
}
function unchanged(state: SeasonsState, action: SeasonsAction) {
  const before = structuredClone(state);
  expect(seasons.reduce(state, 0, action, ctx).ok).toBe(false);
  expect(state).toEqual(before);
  expect(state.pendingChoice).toBeNull();
}
describe('explicit summon discounts and sources', () => {
  for (const elements of [['fire', 'water', 'air'], ['fire', 'water', 'air', 'earth']] as Element[][]) {
    for (let first = 0; first < elements.length; first++) for (let second = first + 1; second < elements.length; second++) {
      const pair = [elements[first]!, elements[second]!];
      it(`winter staff pays two earth with ${pair.join('+')} from ${elements.join('+')}`, () => {
        const state = ready();
        state.players[0]!.played = [ref(78)];
        state.players[0]!.hand = [ref(3)];
        for (const element of elements) state.players[0]!.energies[element] = 1;
        const next = act(state, { type: 'summon', cardUid: ref(3).u, discountedElements: [],
          paidSources: pair.map((element) => ({ source: 'reserve', element, slot: 0 })) });
        for (const element of elements) expect(next.players[0]!.energies[element]).toBe(pair.includes(element) ? 0 : 1);
      });
    }
  }
  it('two hands apply ordered discounts to the printed cost, not to the source types', () => {
    const state = ready();
    state.players[0]!.played = [ref(20), ref(20, 8120), ref(78)];
    state.players[0]!.hand = [ref(45)];
    state.players[0]!.energies = { water: 1, air: 0, fire: 3, earth: 0 };
    const next = act(state, { type: 'summon', cardUid: ref(45).u, discountedElements: ['earth', 'earth'],
      paidSources: [{ source: 'reserve', element: 'water', slot: 0 }, { source: 'reserve', element: 'fire', slot: 2 },
        { source: 'reserve', element: 'fire', slot: 0 }, { source: 'reserve', element: 'fire', slot: 1 }] });
    expect(next.players[0]!.energies.fire).toBe(0);
    expect(next.players[0]!.energies.water).toBe(0);
  });
  it('discounting a non-existent cost or too many elements fails atomically', () => {
    const state = ready();
    state.players[0]!.played = [ref(20), ref(20, 8120)];
    state.players[0]!.hand = [ref(3)];
    state.players[0]!.energies.earth = 1;
    unchanged(state, { type: 'summon', cardUid: ref(3).u, discountedElements: ['water'] });
    unchanged(state, { type: 'summon', cardUid: ref(3).u, discountedElements: ['earth', 'earth'] });
  });
  it('Water Amulet sources remain usable together with winter substitutions and discounts', () => {
    const state = ready();
    state.players[0]!.played = [ref(20), ref(78), { ...ref(4), stored: { air: 1 } }];
    state.players[0]!.hand = [ref(3)];
    const next = act(state, { type: 'summon', cardUid: ref(3).u, discountedElements: ['earth'],
      paidSources: [{ source: 'card', cardUid: ref(4).u, element: 'air', slot: 0 }] });
    expect(next.players[0]!.played.find((card) => card.u === ref(4).u)?.stored?.air).toBe(0);
  });
  it('flexible declarations distinguish the discounted color from the paid color', () => {
    const state = ready();
    state.players[0]!.played = [ref(20), ref(20, 8120)];
    state.players[0]!.hand = [ref(31)];
    state.players[0]!.energies.fire = 1;
    const next = act(state, { type: 'summon', cardUid: ref(31).u,
      paidElements: ['water', 'air', 'fire'], discountedElements: ['water', 'air'],
      paidSources: [{ source: 'reserve', element: 'fire', slot: 0 }] });
    expect(next.players[0]!.played.find((card) => card.i === 31)?.paid).toEqual(['water', 'air', 'fire']);
    expect(next.players[0]!.energies.fire).toBe(0);
    expect(next.pendingChoice).not.toBeNull();
  });
});

describe('preflight before irreversible activation chains', () => {
  for (const [id, abilityKey] of [[32, 'energy_to_crystal'], [32, 'crystal_to_energy'], [16, undefined],
    [5, undefined], [81, undefined], [35, undefined], [47, undefined], [80, undefined], [88, undefined]] as const) {
    it(`rejects insolvent activation ${id}/${abilityKey ?? 'default'} before any change`, () => {
      const state = ready();
      state.players[0]!.played = [ref(id)];
      state.players[0]!.crystals = 0;
      unchanged(state, { type: 'activate', cardUid: ref(id).u, abilityKey });
      const card = seasons.view(state, 0).players[0]!.played[0]!;
      expect(card.activationErrors?.[abilityKey ?? 'default']).toBeTruthy();
      expect(seasons.view(state, 1).players[0]!.played[0]!.activationErrors).toBeUndefined();
    });
  }
  it('Light Tree B and the cauldron accept usable card sources, but not sealed or locked ones', () => {
    for (const id of [32, 35]) {
      const state = ready();
      state.players[0]!.played = [ref(id), { ...ref(4), stored: { fire: 1 } }];
      expect(seasons.reduce(state, 0, { type: 'activate', cardUid: ref(id).u,
        ...(id === 32 ? { abilityKey: 'energy_to_crystal' } : {}) }, ctx).ok).toBe(true);
      state.players[0]!.played[1]!.i = 77;
      unchanged(state, { type: 'activate', cardUid: ref(id).u, ...(id === 32 ? { abilityKey: 'energy_to_crystal' } : {}) });
    }
  });
  it('Light Tree A with exactly three crystals and Dragonsoul with exactly one remain legal', () => {
    const state = ready();
    state.players[0]!.played = [ref(32)];
    state.players[0]!.crystals = 3;
    expect(act(state, { type: 'activate', cardUid: ref(32).u, abilityKey: 'crystal_to_energy' }).players[0]!.crystals).toBe(0);
    state.players[0]!.played = [ref(71), ref(16)];
    state.players[0]!.activatedThisTurn = [String(ref(16).u)];
    state.players[0]!.crystals = 1;
    expect(act(state, { type: 'activate', cardUid: ref(71).u }).players[0]!.crystals).toBe(0);
  });
  it('Dream Potion rejects no legal hand before opening shield substitution or sacrificing', () => {
    const state = ready();
    state.players[0]!.played = [ref(24), ref(63)];
    state.players[0]!.hand = [ref(222), ref(73)];
    state.deck = state.deck.filter((card) => card.i !== 73);
    state.discard = state.discard.filter((card) => card.i !== 73);
    const offered = act(state, { type: 'activate', cardUid: ref(24).u });
    expect(offered.pendingChoice?.key).toBe('dream_unavailable');
    expect(offered.players).toEqual(state.players);
    expect(offered.log).toEqual(state.log);
    const cancelled = act(offered, { type: 'resolve-choice', choice: 'cancel' });
    expect(cancelled.players).toEqual(state.players);
  });
  it('Dream Potion checks capacity after the actual sacrifice, including shield replacement', () => {
    const state = ready();
    state.players[0]!.played = [ref(24), ref(63)];
    state.players[0]!.gauge = 2;
    state.players[0]!.hand = [ref(22)];
    const next = act(state, { type: 'activate', cardUid: ref(24).u });
    expect(next.pendingChoice?.key).toBe('shield_substitute');
  });
  it('Dragon Skull requires three cards and the full tax path, not just the first sacrifice', () => {
    const state = ready();
    state.players[0]!.played = [ref(37), ref(22)];
    unchanged(state, { type: 'activate', cardUid: ref(37).u });
    state.players[0]!.played.push(ref(1));
    state.players[1]!.played = [ref(92, 9192)];
    state.players[0]!.crystals = 6;
    unchanged(state, { type: 'activate', cardUid: ref(37).u });
    state.players[0]!.crystals = 9;
    expect(seasons.reduce(state, 0, { type: 'activate', cardUid: ref(37).u }, ctx).ok).toBe(true);
  });
  it('simultaneous Skull costs cannot be funded by later Shield income', () => {
    const state = ready();
    state.players[0]!.played = [ref(37), ref(63), ref(22)];
    state.players[1]!.played = [ref(92, 9192)];
    state.players[0]!.crystals = 3;
    unchanged(state, { type: 'activate', cardUid: ref(37).u });
    state.players[0]!.crystals = 9;
    const pending = act(state, { type: 'activate', cardUid: ref(37).u });
    expect(seasons.reduce(pending, 0, { type: 'resolve-choice', choice: [ref(22).u] }, ctx).ok).toBe(false);
    const final = act(pending, { type: 'resolve-choice', choice: [ref(63).u, ref(22).u, ref(37).u] });
    expect(final.players[0]!.crystals).toBe(25);
    expect(final.pendingChoice).toBeNull();
    expect(final.players[0]!.played).toHaveLength(0);
  });
  it('discard information clears previous undo history, and subsequent actions get a new boundary', () => {
    let state = ready();
    state.players[0]!.played = [ref(61)];
    state.players[0]!.energies.water = 2;
    state.discard = [ref(22)];
    state = act(state, { type: 'transmute', element: 'water' });
    expect(state.undo?.frames.length).toBe(1);
    state = act(state, { type: 'activate', cardUid: ref(61).u });
    expect(state.pendingCards?.some((card) => card.i === 22)).toBe(true);
    expect(state.undo).toBeUndefined();
    expect(seasons.reduce(state, 0, { type: 'undo' }, ctx).ok).toBe(false);
  });
  it('cannot preflight secret card identities; an all-forbidden chalice draw finishes without a dead choice', () => {
    const state = ready();
    state.players[0]!.played = [{ ...ref(77), stored: { water: 4 } }];
    state.deck = [1, 2, 3, 4].map((n) => ref(56, 9000 + n));
    state.discard = [];
    const offered = act(state, { type: 'activate', cardUid: ref(77).u });
    expect(offered.pendingChoice?.key).toBe('free_summon_unavailable');
    const next = act(offered, { type: 'resolve-choice', choice: 'discard' });
    expect(next.pendingChoice).toBeNull();
    expect(next.discard).toHaveLength(4);
    expect(next.players[0]!.played[0]!.stored?.water).toBe(0);
    expect(next.undo).toBeUndefined();
    expect(next.log.some((entry) => entry.msg.includes('没有合法的免费召唤候选'))).toBe(true);
  });
  it('new setup always starts its public log at one', () => {
    expect(seasons.setup(2, {}, ctx.rng).log[0]?.seq).toBe(1);
  });
});
