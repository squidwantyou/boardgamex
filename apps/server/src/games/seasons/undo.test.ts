import { describe, expect, it } from 'vitest';
import type { SeasonsAction } from '@bgx/protocol/games/seasons';
import { seasons, type SeasonsState } from './engine.js';
import { createRng } from '../../random.js';
import { DICE_BY_ELEMENT } from './rules/dice.js';

const ctx = { now: 0, rng: createRng('undo') };
const ref = (i: number, u = 7000 + i) => ({ i, u });
function ready(): SeasonsState {
  const state = seasons.setup(2, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, createRng('undo'));
  return { ...state, phase: 'play', turnOwner: 0, currentPicker: 0, dicePicked: [0, 1],
    pendingChoice: null, pendingCards: null, pendingQueue: [],
    season: { index: 0, dice: [
      { id: 1, letter: 'w', face: 1, pip: 1, rewards: {}, pickedBy: 0 },
      { id: 2, letter: 'w', face: 1, pip: 1, rewards: {}, pickedBy: 1 },
      { id: 3, letter: 'w', face: 1, pip: 1, rewards: {}, pickedBy: null },
    ] },
    players: state.players.map((p) => ({ ...p, hand: [], played: [], cardMarks: {},
      energies: { water: 4, air: 4, fire: 4, earth: 4 }, maxEnergy: 30, gauge: 8,
      crystals: 100, canTransmute: true, badgesUsed: 0, activatedThisTurn: [] })),
  };
}
function act(state: SeasonsState, action: SeasonsAction, seat = 0): SeasonsState {
  const result = seasons.reduce(state, seat, action, ctx);
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result.state;
}
function choose(state: SeasonsState, choice: unknown) { return act(state, { type: 'resolve-choice', choice }); }
function bare(state: SeasonsState) {
  const { undo: _undo, actionSeq: _seq, ...rest } = state;
  return rest;
}

describe('turn-local undo', () => {
  it('restores multiple active actions, resource totals and exact logs one at a time', () => {
    const initial = ready();
    const first = act(initial, { type: 'transmute', element: 'water' });
    const second = act(first, { type: 'transmute', element: 'fire' });
    expect(seasons.view(second, 0).canUndo).toBe(true);
    const once = act(second, { type: 'undo' });
    expect(bare(once)).toEqual(bare(first));
    const twice = act(once, { type: 'undo' });
    expect(bare(twice)).toEqual(bare(initial));
    expect(twice.actionSeq).toBeGreaterThan(second.actionSeq);
    expect(seasons.reduce(twice, 0, { type: 'undo' }, ctx).ok).toBe(false);
  });
  it('does not expose private snapshots to any player or spectator', () => {
    const state = act(ready(), { type: 'transmute', element: 'water' });
    for (const viewer of [0, 1, null]) expect(seasons.view(state, viewer)).not.toHaveProperty('undo');
    expect(seasons.view(state, 1).canUndo).toBe(false);
    expect(seasons.reduce(state, 1, { type: 'undo' }, ctx).ok).toBe(false);
  });
  it('failed actions do not consume history', () => {
    const state = act(ready(), { type: 'transmute', element: 'water' });
    expect(seasons.reduce(state, 0, { type: 'activate', cardUid: -1 }, ctx).ok).toBe(false);
    expect(state.undo?.frames).toHaveLength(1);
  });
  it('cancels an activation choice with all its upfront costs and sacrifice restored', () => {
    const initial = ready();
    initial.players[0]!.played = [ref(25)];
    const state = act(initial, { type: 'activate', cardUid: ref(25).u });
    expect(state.pendingChoice).not.toBeNull();
    expect(state.players[0]!.played).toHaveLength(0);
    expect(bare(act(state, { type: 'undo' }))).toEqual(bare(initial));
  });
  it('summon and its own element-choice continuation form one checkpoint', () => {
    const initial = ready();
    initial.players[0]!.hand = [ref(4)];
    const state = act(initial, { type: 'summon', cardUid: ref(4).u });
    expect(state.pendingChoice).not.toBeNull();
    const done = choose(state, { water: 4 });
    expect(done.undo?.frames).toHaveLength(1);
    expect(bare(act(done, { type: 'undo' }))).toEqual(bare(initial));
  });
  for (const [id, abilityKey] of [[34, 'summon'], [66, undefined]] as const) {
    it(`viewing the draw pile with card ${id} clears all prior checkpoints`, () => {
      let state = ready();
      state.players[0]!.played = [ref(id)];
      state = act(state, { type: 'transmute', element: 'water' });
      const beforeCount = state.drawCount ?? 0;
      state = act(state, { type: 'activate', cardUid: ref(id).u, abilityKey });
      expect(state.pendingChoice).not.toBeNull();
      if (id === 66) expect(state.drawCount ?? 0).toBe(beforeCount);
      expect(seasons.view(state, 0).canUndo).toBe(false);
      expect(state.undo).toBeUndefined();
    });
  }
  it('drawing then acting permits undo only as far back as the draw', () => {
    let state = ready();
    state.players[0]!.hand = [ref(2)];
    state = act(state, { type: 'transmute', element: 'water' });
    state = act(state, { type: 'summon', cardUid: ref(2).u });
    expect(state.undo).toBeUndefined();
    state = choose(state, [state.pendingCards![0]!.u]);
    const afterDraw = state;
    state = act(state, { type: 'transmute', element: 'fire' });
    state = act(state, { type: 'undo' });
    expect(bare(state)).toEqual(bare(afterDraw));
    expect(seasons.view(state, 0).canUndo).toBe(false);
  });
  it('automatic die resources create no undo checkpoint', () => {
    let state = ready();
    state.turnOwner = null;
    state.dicePicked = [];
    state.season!.dice = state.season!.dice.map((d) => ({ ...d, pickedBy: null, rewards: { crystals: 3 } }));
    state = act(state, { type: 'draft-dice', dieIndex: 0 });
    state = act(state, { type: 'draft-dice', dieIndex: 1 }, 1);
    expect(state.players[0]!.crystals).toBe(103);
    expect(seasons.view(state, 0).canUndo).toBe(false);
  });
  it('end turn removes every checkpoint', () => {
    let state = act(ready(), { type: 'transmute', element: 'water' });
    state = act(state, { type: 'end-turn' });
    expect(state.undo).toBeUndefined();
    expect(seasons.reduce(state, 0, { type: 'undo' }, ctx).ok).toBe(false);
  });
  it('allows undo before a rival answers, then closes history once the rival has acted', () => {
    const initial = ready();
    initial.players[0]!.hand = [ref(10)];
    initial.players[1]!.played = [ref(1, 9101)];
    const pending = act(initial, { type: 'summon', cardUid: ref(10).u });
    expect(pending.pendingChoice?.choosingSeat).toBe(1);
    expect(seasons.view(pending, 0).canUndo).toBe(true);
    expect(bare(act(pending, { type: 'undo' }))).toEqual(bare(initial));
    const answered = act(pending, { type: 'resolve-choice', choice: { uid: 9101 } }, 1);
    expect(answered.undo).toBeUndefined();
    expect(seasons.view(answered, 0).canUndo).toBe(false);
  });
  it('restores Titan prepayment and the sacrifice together as one operation', () => {
    const initial = ready();
    initial.players[0]!.played = [ref(25)];
    initial.players[1]!.played = [ref(92, 9192)];
    const pending = act(initial, { type: 'activate', cardUid: ref(25).u });
    expect(pending.players[0]!.crystals).toBe(97);
    expect(pending.players[1]!.crystals).toBe(103);
    expect(bare(act(pending, { type: 'undo' }))).toEqual(bare(initial));
  });
});

describe('die draw badge before any hidden card is revealed', () => {
  function offer() {
    let state = ready();
    state.turnOwner = null;
    state.dicePicked = [];
    state.season!.dice = state.season!.dice.map((d, i) => ({ ...d, pickedBy: null, rewards: i === 0 ? { card: true } : {} }));
    state = act(state, { type: 'draft-dice', dieIndex: 0 });
    return act(state, { type: 'draft-dice', dieIndex: 1 }, 1);
  }
  it('asks before drawing, with no candidate cards visible to anyone', () => {
    const state = offer();
    expect(state.pendingChoice?.key).toBe('die_draw_bonus');
    expect(state.pendingCards).toBeNull();
    expect(state.drawCount ?? 0).toBe(0);
    for (const seat of [0, 1, null]) expect(seasons.view(state, seat).pendingChoice?.options.cards).toBeUndefined();
  });
  it('declining draws one card which may be kept or discarded', () => {
    for (const keep of [true, false]) {
      let state = choose(offer(), 'normal');
      const card = state.pendingCards![0]!;
      expect(state.pendingCards).toHaveLength(1);
      state = choose(state, keep ? [card.u] : []);
      expect(state.players[0]!.hand.includes(card)).toBe(keep);
      expect(state.discard.includes(card)).toBe(!keep);
      expect(state.players[0]!.badgesUsed).toBe(0);
    }
  });
  it('using the badge draws exactly two and forces exactly one kept', () => {
    let state = choose(offer(), 'bonus');
    const cards = [...state.pendingCards!];
    expect(cards).toHaveLength(2);
    expect(state.drawCount).toBe(2);
    expect(state.players[0]!.badgesUsed).toBe(1);
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: [] }, ctx).ok).toBe(false);
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: cards.map((c) => c.u) }, ctx).ok).toBe(false);
    state = choose(state, [cards[1]!.u]);
    expect(state.players[0]!.hand).toEqual([cards[1]]);
    expect(state.discard).toContainEqual(cards[0]);
    expect(state.undo).toBeUndefined();
  });
});

describe('public card markers and dice reference', () => {
  it('enforces the rulebook maximum summoning gauge of 15', () => {
    let state = ready();
    state.players[0]!.gauge = 14;
    state.players[0]!.hand = [ref(1)];
    state = act(state, { type: 'summon', cardUid: ref(1).u });
    expect(state.players[0]!.gauge).toBe(15);
    state = act(state, { type: 'use-badge', badgeType: 3 });
    expect(state.players[0]!.gauge).toBe(15);
  });
  it('each season die exposes its authoritative six faces', () => {
    for (const [letter, element] of [['w', 'water'], ['s', 'earth'], ['u', 'fire'], ['f', 'air']] as const) {
      const state = ready();
      state.season!.dice = Array.from({ length: 5 }, (_, i) => ({
        id: i + 1, letter, face: 1, pip: 1, rewards: {}, pickedBy: null,
      }));
      for (const die of seasons.view(state, 0).dice) {
        expect(die.faces).toHaveLength(6);
        expect(die.faces).toEqual(DICE_BY_ELEMENT[element].find((d) => d.id === die.id)!.faces
          .map((face) => ({ face: face.roll, pip: face.pip, rewards: face.rewards })));
      }
    }
  });
  it('shows lock and Raven tokens on the actual target, not just the source', () => {
    const state = ready();
    state.players[0]!.played = [ref(68), ref(89)];
    state.players[0]!.cardMarks = { [ref(68).u]: { ravenOriginalId: 68, ravenTarget: 9001 } };
    state.players[1]!.played = [ref(1, 9001), ref(10, 9010)];
    state.players[1]!.cardMarks = { 9010: { lockSource: ref(89).u } };
    const targets = seasons.view(state, 0).players[1]!.played;
    expect(targets.find((c) => c.u === 9001)?.ravenTokens).toBe(1);
    expect(targets.find((c) => c.u === 9010)?.lockedBy).toBe(ref(89).u);
  });
  it('accumulates repeated identical Jewel tokens without making them spendable', () => {
    let state = ready();
    state.players[0]!.played = [ref(62)];
    state.players[0]!.energies.water = 10;
    for (let n = 0; n < 3; n++) {
      state.players[0]!.activatedThisTurn = [];
      state = act(state, { type: 'activate', cardUid: ref(62).u });
      state = choose(state, { element: 'water' });
    }
    const jewel = seasons.view(state, 0).players[0]!.played[0]!;
    expect(jewel.jewelElements).toEqual(['water', 'water', 'water']);
    expect(jewel.jewels).toBe(3);
    expect(jewel.stored).toBeUndefined();
    expect(state.players[0]!.energies.water).toBe(1);
  });
});
