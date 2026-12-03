import { describe, expect, it } from 'vitest';
import type { CardRef, SeasonsAction } from '@bgx/protocol/games/seasons';
import { seasons, type SeasonsState } from './engine.js';
import { createRng } from '../../random.js';

const ref = (i: number, u = 8000 + i): CardRef => ({ i, u });
const ctx = { now: 0, rng: createRng('urmian-cage') };
function ready(): SeasonsState {
  const state = seasons.setup(2, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, createRng('urmian-cage'));
  return {
    ...state, phase: 'play', month: 0, year: 1, seasonIdx: 0, turnOwner: 0, currentPicker: 0,
    dicePicked: [0, 1], pickedThisSeason: [], pendingChoice: null, pendingQueue: [], pendingCards: null,
    log: [], deck: [ref(29, 7029), ref(22, 7022)], discard: [],
    season: { index: 0, dice: [0, 1, 2].map((index) => ({
      id: index + 1, letter: 'w', face: 1, pip: 1, rewards: {}, pickedBy: index < 2 ? index : null,
    })) },
    players: state.players.map((player) => ({
      ...player, drafted: [], draftHand: [], hand: [], played: [], library2: [], library3: [],
      energies: { water: 10, air: 10, fire: 10, earth: 10 }, maxEnergy: 100,
      crystals: 100, gauge: 12, activatedThisTurn: [], cardMarks: {}, organizeDone: true,
    })),
  };
}
function act(state: SeasonsState, action: SeasonsAction, seat = state.turnOwner ?? 0): SeasonsState {
  const result = seasons.reduce(state, seat, action, ctx);
  if (!result.ok) throw new Error(`${action.type}: ${result.code}: ${result.message}`);
  return result.state;
}
function choose(state: SeasonsState, choice: unknown): SeasonsState {
  return act(state, { type: 'resolve-choice', choice }, state.pendingChoice!.choosingSeat);
}
function summon(state: SeasonsState, card: CardRef, seat = 0): SeasonsState {
  return act(state, { type: 'summon', cardUid: card.u }, seat);
}
function armedCage(): SeasonsState {
  const state = ready();
  state.players[0]!.hand = [ref(85)];
  return summon(state, ref(85));
}

describe('feedback #70: real Cage entry and Trap token lifecycle', () => {
  for (const origin of ['normal', 'otus', 'free'] as const) {
    it(`places a visible token when a Cage really enters via ${origin}`, () => {
      let state = ready();
      const cage = ref(85);
      if (origin === 'otus') {
        state.otusPool = [cage];
        state = act(state, { type: 'summon-otus', cardUid: cage.u });
      } else if (origin === 'free') {
        state.players[0]!.played = [ref(24)];
        state.players[0]!.hand = [cage];
        state = act(state, { type: 'activate', cardUid: ref(24).u });
        state = choose(state, { uid: cage.u });
      } else {
        state.players[0]!.hand = [cage];
        state = summon(state, cage);
      }
      expect(state.pendingChoice).toBeNull();
      expect(state.players[0]!.cardMarks?.[cage.u]?.trapArmed).toBe(true);
      expect(state.players[0]!.crystals).toBe(origin === 'free' ? 100 : 98);
      for (const viewer of [0, 1, null]) {
        expect(seasons.view(state, viewer).players[0]!.played.find((card) => card.u === cage.u)?.trapArmed).toBe(true);
      }
      expect(state.log.filter((entry) => entry.msg.includes('布置陷阱标记'))).toHaveLength(1);
    });
  }

  for (const seat of [0, 1]) for (const discard of [false, true]) {
    it(`intercepts seat ${seat}'s next card and settles entry once (discard=${discard})`, () => {
      let state = armedCage();
      state = { ...state, turnOwner: seat, currentPicker: seat };
      state.players[seat]!.hand = [ref(29)];
      state.players[seat]!.played.push(ref(8, 9008 + seat));
      const before = state.players[seat]!.crystals;
      state = summon(state, ref(29), seat);
      expect(state.pendingChoice?.key).toBe('urmian_psychic_cage');
      expect(state.pendingChoice?.choosingSeat).toBe(seat);
      expect(state.players[seat]!.crystals).toBe(before);
      expect(seasons.view(state, null).players[0]!.played.find((card) => card.i === 85)?.trapArmed).toBe(true);
      state = choose(state, { id: discard ? 'discard_summoned' : 'sacrifice_other' });
      if (!discard) state = choose(state, { uid: 9008 + seat });
      expect(state.pendingChoice).toBeNull();
      expect(state.players[seat]!.crystals).toBe(before + (discard ? 0 : 20));
      expect(state.players[seat]!.played.some((card) => card.i === 29)).toBe(!discard);
      expect(state.discard.some((card) => card.i === (discard ? 29 : 8))).toBe(true);
      expect(state.players[0]!.cardMarks?.[ref(85).u]?.trapArmed).not.toBe(true);
      expect(seasons.view(state, null).players[0]!.played.find((card) => card.i === 85)?.trapArmed).not.toBe(true);
      state.players[seat]!.hand = [ref(29, 9929)];
      state = summon(state, ref(29, 9929), seat);
      expect(state.pendingChoice).toBeNull();
      expect(state.players[seat]!.crystals).toBe(before + (discard ? 20 : 40));
    });
  }

  it('keeps summon costs and Leech tax, but cancels Vase, Spring Wand, Magma and entry rewards', () => {
    let state = armedCage();
    state = { ...state, turnOwner: 1, currentPicker: 1 };
    state.players[0]!.played.push(ref(33), ref(72));
    state.players[1]!.played = [ref(6, 9006), ref(30, 9030)];
    state.players[1]!.hand = [ref(22, 9022)];
    const ownerCrystals = state.players[0]!.crystals;
    state = summon(state, ref(22, 9022), 1);
    expect(state.players[1]!.crystals).toBe(79);
    expect(state.players[0]!.crystals).toBe(ownerCrystals + 1);
    expect(state.pendingChoice?.key).toBe('urmian_psychic_cage');
    state = choose(state, 'discard_summoned');
    expect(state.pendingChoice).toBeNull();
    expect(state.players[1]!.crystals).toBe(79);
    expect(state.players[0]!.energies.fire).toBe(10);
    expect(state.players[1]!.energies).toEqual({ water: 10, air: 10, fire: 10, earth: 10 });
  });

  it('also intercepts a Potion of Dreams free entry', () => {
    let state = armedCage();
    state = { ...state, turnOwner: 1, currentPicker: 1 };
    state.players[1]!.played = [ref(24)];
    state.players[1]!.hand = [ref(29)];
    state = act(state, { type: 'activate', cardUid: ref(24).u }, 1);
    state = choose(state, { uid: ref(29).u });
    expect(state.pendingChoice?.key).toBe('urmian_psychic_cage');
    state = choose(state, 'discard_summoned');
    expect(state.players[1]!.crystals).toBe(100);
    expect(state.discard).toContainEqual(ref(29));
  });

  it('allows sacrificing the responding Cage itself to keep the new card', () => {
    let state = armedCage();
    state.players[0]!.hand = [ref(29)];
    state = summon(state, ref(29));
    state = choose(state, 'sacrifice_other');
    state = choose(state, { uid: ref(85).u });
    expect(state.players[0]!.played).toMatchObject([ref(29)]);
    expect(state.players[0]!.crystals).toBe(118);
    expect(state.players[0]!.cardMarks?.[ref(85).u]).toBeUndefined();
    expect(state.discard).toContainEqual(ref(85));
    expect(state.pendingChoice).toBeNull();
  });

  it('disables an impossible sacrifice and still allows discarding the entered card', () => {
    let state = armedCage();
    state = { ...state, turnOwner: 1, currentPicker: 1 };
    state.players[1]!.hand = [ref(29)];
    state = summon(state, ref(29), 1);
    const branches = state.pendingChoice!.options.branches as { id: string; enabled?: boolean }[];
    expect(branches.find((branch) => branch.id === 'sacrifice_other')?.enabled).toBe(false);
    expect(seasons.reduce(state, 1, { type: 'resolve-choice', choice: 'sacrifice_other' }, ctx).ok).toBe(false);
    state = choose(state, 'discard_summoned');
    expect(state.pendingChoice).toBeNull();
  });

  it('does not open an unaffordable Titan sacrifice chain', () => {
    let state = armedCage();
    state.players[0]!.played.push(ref(92));
    state = { ...state, turnOwner: 1, currentPicker: 1 };
    state.players[1]!.hand = [ref(29)];
    state.players[1]!.played = [ref(8)];
    state.players[1]!.crystals = 2;
    state = summon(state, ref(29), 1);
    expect(seasons.reduce(state, 1, { type: 'resolve-choice', choice: 'sacrifice_other' }, ctx).ok).toBe(false);
    state = choose(state, 'discard_summoned');
    expect(state.players[1]!.crystals).toBe(2);
    expect(state.players[1]!.played).toContainEqual(ref(8));
  });

  for (const spent of [false, true]) {
    it(`rearms after a real Amsug return and resummon (spent=${spent})`, () => {
      let state = armedCage();
      if (spent) {
        state.players[0]!.hand = [ref(29)];
        state = choose(summon(state, ref(29)), 'discard_summoned');
      }
      state.players[0]!.played.push(ref(8));
      state.players[0]!.hand = [ref(17)];
      state = summon(state, ref(17));
      if (!spent) {
        state = choose(state, 'sacrifice_other');
        state = choose(state, { uid: ref(8).u });
      }
      expect(state.pendingChoice?.key).toBe('amsug');
      state = choose(state, { uid: ref(85).u });
      expect(state.players[0]!.hand).toContainEqual(ref(85));
      expect(state.players[0]!.cardMarks?.[ref(85).u]).toBeUndefined();
      state = summon(state, ref(85));
      expect(state.pendingChoice).toBeNull();
      expect(state.players[0]!.cardMarks?.[ref(85).u]?.trapArmed).toBe(true);
    });
  }

  it('gives a Raven copying a Cage its own independent Trap token', () => {
    let state = armedCage();
    state = { ...state, turnOwner: 1, currentPicker: 1 };
    state.players[1]!.played = [ref(8)];
    state.players[1]!.hand = [ref(68)];
    state = summon(state, ref(68), 1);
    state = choose(state, 'sacrifice_other');
    state = choose(state, { uid: ref(8).u });
    expect(state.pendingChoice?.key).toBe('raven_the_usurper');
    state = choose(state, { uid: ref(85).u });
    state = choose(state, {});
    expect(state.pendingChoice).toBeNull();
    expect(state.players[1]!.cardMarks?.[ref(68).u]?.trapArmed).toBe(true);
    expect(state.players[1]!.cardMarks?.[ref(68).u]?.ravenOriginalId).toBe(68);
    expect(state.players[0]!.cardMarks?.[ref(85).u]?.trapArmed).not.toBe(true);
  });
});
