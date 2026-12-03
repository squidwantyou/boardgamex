import { describe, expect, it } from 'vitest';
import { type CardRef, type Element, type SeasonsAction } from '@bgx/protocol/games/seasons';
import { createRng } from '../../random.js';
import { seasons, type SeasonsState } from './engine.js';
import { cardById } from './cards/registry.js';
import { actualReserveTotal, drawToHand } from './rules/state.js';

const ctx = { now: 0, rng: createRng('audit-regressions') };
const ref = (i: number, u = 9000 + i): CardRef => ({ i, u });
const zero = () => ({ water: 0, air: 0, fire: 0, earth: 0 });
function ready(count = 2): SeasonsState {
  const state = seasons.setup(count, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, createRng('audit-regressions'));
  return {
    ...state, phase: 'play', month: 0, year: 1, seasonIdx: 0, turnOwner: 0,
    currentPicker: 0, dicePicked: state.players.map((player) => player.seat), pickedThisSeason: [],
    pendingChoice: null, pendingCards: null, pendingQueue: [], log: [], discard: [],
    deck: [ref(29, 7029), ref(22, 7022), ref(1, 7001), ref(3, 7003)],
    season: { index: 0, dice: Array.from({ length: count + 1 }, (_, seat) => ({
      id: seat, letter: 'w', face: 1, pip: 1, rewards: {}, pickedBy: seat < count ? seat : null,
    })) },
    players: state.players.map((player) => ({
      ...player, drafted: [], draftHand: [], hand: [], played: [], library2: [], library3: [],
      energies: { water: 4, air: 4, fire: 4, earth: 4 }, maxEnergy: 100,
      crystals: 20, gauge: 12, badgesUsed: 0, activatedThisTurn: [], cardMarks: {},
      organizeDone: true, canTransmute: false, transmutedThisTurn: false,
    })),
  };
}
function act(state: SeasonsState, action: SeasonsAction, seat = 0): SeasonsState {
  const result = seasons.reduce(state, seat, action, ctx);
  if (!result.ok) throw new Error(`${action.type}: ${result.code}: ${result.message}`);
  return result.state;
}
const choose = (state: SeasonsState, choice: unknown) =>
  act(state, { type: 'resolve-choice', choice }, state.pendingChoice?.choosingSeat ?? 0);
function pending(state: SeasonsState, key: string, cards: CardRef[] = [], options: Record<string, unknown> = {}) {
  return { ...state, pendingCards: cards, pendingChoice: {
    key, kind: 'card_pick', choosingSeat: 0, cards, options,
  } };
}
function summon(state: SeasonsState, id: number) {
  state.players[0]!.hand.push(ref(id));
  return act(state, { type: 'summon', cardUid: ref(id).u });
}
function endRound(state: SeasonsState) {
  state = act(state, { type: 'end-turn' });
  return act(state, { type: 'end-turn' }, 1);
}

describe('audit: public uniform card logs', () => {
  for (const count of [1, 2, 4]) it(`unrestricted draw of ${count} cards omits names for all viewers`, () => {
    const state = drawToHand(ready(3), 0, count, 'draw-source');
    const log = seasons.view(state, null).log;
    expect(log.length).toBeGreaterThan(0);
    for (const seat of [0, 1, 2]) expect(seasons.view(state, seat).log).toEqual(log);
    for (const card of state.players[0]!.hand) {
      expect(JSON.stringify(log)).not.toContain(cardById(card.i)!.nameZh);
    }
    expect(state.log.some((entry) => entry.seats)).toBe(false);
  });
  it('legacy private entries are omitted for everyone, including their owner', () => {
    const state = ready();
    state.log = [{ t: 'effect', msg: 'legacy-private-name', seats: [0] }, { t: 'effect', msg: 'public' }];
    for (const seat of [0, 1, null]) expect(seasons.view(state, seat).log.map((entry) => entry.msg)).toEqual(['public']);
  });
  for (const branch of ['draw', 'discard']) it(`Crown publicly reveals the actual ${branch} card`, () => {
    let state = ready();
    state.players[0]!.hand = [ref(22)];
    state = summon(state, 36);
    const card = branch === 'draw' ? state.deck.at(-1)! : ref(22);
    state = choose(state, branch);
    if (branch === 'discard') state = choose(state, card.u);
    const log = seasons.view(state, null).log;
    expect(JSON.stringify(log)).toContain(cardById(card.i)!.nameZh);
    for (const seat of [0, 1]) expect(seasons.view(state, seat).log).toEqual(log);
  });
});

describe('audit: Water Amulet energy domains', () => {
  it('spendable card energy does not inflate the actual reserve', () => {
    const state = ready();
    const player = state.players[0]!;
    player.energies = { ...zero(), fire: 2 };
    player.played = [{ ...ref(4), stored: { water: 3 } }];
    expect(actualReserveTotal(player)).toBe(2);
  });
  for (const winter of [false, true]) for (const blocked of [false, true]) {
    it(`Horn consumes Amulet energy without storing it (winter=${winter}, minion=${blocked})`, () => {
      let state = ready();
      state.month = winter ? 0 : 3;
      state.players[0]!.energies = zero();
      state.players[0]!.played = [ref(52), { ...ref(4), stored: { water: 1 } },
        ...(winter ? [ref(78)] : []), ...(blocked ? [ref(88)] : [])];
      state = endRound(state);
      expect(state.pendingChoice?.key).toBe('horn_of_plenty');
      state = choose(state, { element: 'water',
        paidSources: [{ source: 'card', cardUid: ref(4).u, element: 'water', slot: 0 }] });
      expect(state.players[0]!.played.find((card) => card.i === 4)?.stored?.water).toBe(0);
      expect(state.players[0]!.played.find((card) => card.i === 52)?.stored).toBeUndefined();
      expect(state.players[0]!.crystals).toBe(20 + (winter && !blocked ? 5 : 0));
    });
  }
  it('Cauldron accepts Amulet energy with its exact source', () => {
    let state = ready();
    state.players[0]!.energies = zero();
    state.players[0]!.played = [ref(35), { ...ref(4), stored: { water: 2 } }];
    state = act(state, { type: 'activate', cardUid: ref(35).u });
    state = choose(state, { element: 'water',
      paidSources: [{ source: 'card', cardUid: ref(4).u, element: 'water', slot: 1 }] });
    expect(state.players[0]!.played.find((card) => card.i === 35)?.stored?.water).toBe(1);
    expect(state.players[0]!.played.find((card) => card.i === 4)?.stored?.water).toBe(1);
  });
  it('Winter converts selected Amulet energy as earth in Balance', () => {
    let state = ready();
    state.players[0]!.energies = zero();
    state.players[0]!.played = [ref(5), ref(78), { ...ref(4), stored: { water: 2, fire: 1 } }];
    state = act(state, { type: 'activate', cardUid: ref(5).u });
    state = choose(state, { element: 'water', paidSources: [
      { source: 'card', cardUid: ref(4).u, element: 'water', slot: 0 },
      { source: 'card', cardUid: ref(4).u, element: 'water', slot: 1 },
      { source: 'card', cardUid: ref(4).u, element: 'fire', slot: 0 },
    ] });
    expect(state.players[0]!.crystals).toBe(29);
    expect(state.players[0]!.played.find((card) => card.i === 4)?.stored).toEqual({ water: 0, fire: 0 });
  });
});

describe('audit: Elemental Amulet and activation limits', () => {
  for (const handCount of [1, 2]) it(`${handCount} Hands grant discounted element effects without charging virtual tokens`, () => {
    let state = ready();
    state.players[0]!.played = Array.from({ length: handCount }, (_, index) => ref(20, 9020 + index));
    state.players[0]!.hand = [ref(31)];
    const declared: Element[] = handCount === 1 ? ['earth', 'air'] : ['earth', 'air', 'fire'];
    state = act(state, { type: 'summon', cardUid: ref(31).u, paidElements: declared,
      paidSources: [{ source: 'reserve', element: 'earth', slot: 0 }] });
    expect(state.players[0]!.energies.earth).toBe(3);
    expect(state.players[0]!.energies.air).toBe(4);
    expect(state.players[0]!.crystals).toBe(25);
    expect(state.players[0]!.gauge).toBe(13);
    expect(state.players[0]!.hand.length).toBe(handCount === 2 ? 1 : 0);
  });
  it('forged flexible discounts and duplicate declarations are rejected atomically', () => {
    const state = ready();
    state.players[0]!.played = [ref(20)];
    state.players[0]!.hand = [ref(31)];
    for (const declared of [['earth', 'air', 'fire'], ['earth', 'earth']] as Element[][]) {
      expect(seasons.reduce(state, 0, { type: 'summon', cardUid: ref(31).u, paidElements: declared,
        paidSources: [{ source: 'reserve', element: 'earth', slot: 0 }] }, ctx).ok).toBe(false);
    }
    expect(state.players[0]!.energies.earth).toBe(4);
  });
  for (const key of ['potion_dreams', 'divine_chalice', 'chalice_of_eternity']) {
    it(`free summon through ${key} grants all four Amulet benefits`, () => {
      let state = pending(ready(), key, [ref(31)]);
      state = choose(state, ref(31).u);
      expect(state.players[0]!.crystals).toBe(25);
      expect(state.players[0]!.gauge).toBe(13);
      expect(state.players[0]!.hand).toHaveLength(1);
      expect(state.pendingChoice?.key).toBe('elemental_amulet_water');
      state = choose(state, { fire: 2 });
      expect(state.players[0]!.energies.fire).toBe(6);
    });
  }
  it('Dragonsoul excludes both another Dragonsoul and a Raven copying it', () => {
    let state = ready();
    state.players[0]!.played = [ref(71), ref(71, 9711), ref(71, 9768), ref(16)];
    state.players[1]!.played = [ref(71, 9911)];
    state.players[0]!.cardMarks = { 9768: { ravenOriginalId: 68, ravenTarget: 9911 } };
    state.players[0]!.activatedThisTurn = ['9711', '9768', String(ref(16).u)];
    state = act(state, { type: 'activate', cardUid: ref(71).u });
    expect(state.pendingCards?.map((card) => card.u)).toEqual([ref(16).u]);
    for (const uid of [9711, 9768]) {
      expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: { uid } }, ctx).ok).toBe(false);
    }
    state = choose(state, ref(16).u);
    expect(state.players[0]!.activatedThisTurn).not.toContain(String(ref(16).u));
  });
  it('a card returned to hand and summoned again stays used for the turn', () => {
    let state = ready();
    state.players[0]!.played = [ref(54), ref(32, 9032)];
    state.players[0]!.activatedThisTurn = [String(ref(32, 9032).u)];
    state = pending(state, 'selenias_codex', [], { cardUid: ref(54).u });
    state = choose(state, ref(32, 9032).u);
    expect(state.players[0]!.hand.map((card) => card.u)).toContain(9032);
    state = act(state, { type: 'summon', cardUid: 9032 });
    expect(state.players[0]!.played.map((card) => card.u)).toContain(9032);
    const again = seasons.reduce(state, 0, {
      type: 'activate', cardUid: 9032, abilityKey: 'crystal_to_energy',
    }, ctx);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.code).toBe('already_activated');
    expect(state.players[0]!.activatedThisTurn).toContain(String(ref(32, 9032).u));
  });
});

describe('audit: Transmuter permission and draw reaction order', () => {
  it('a Transmuter sealed after die resolution does not leave a phantom permission', () => {
    let state = ready();
    state.players[0]!.played = [ref(59, 9068)];
    state.players[0]!.cardMarks = { 9068: {
      ravenOriginalId: 68, ravenTarget: 9959, lockSource: 9987, lockSources: [9987],
    } };
    state.players[1]!.played = [ref(59, 9959), ref(87, 9987)];
    state.players[0]!.crystalDieResolved = true;
    state = act(state, { type: 'use-badge', badgeType: 3 });
    expect(seasons.view(state, 0).players[0]!.canTransmute).toBe(false);
    expect(seasons.reduce(state, 0, { type: 'transmute', element: 'fire' }, ctx).ok).toBe(false);
  });
  it('a newly summoned Transmuter does not gain credit for an earlier crystallization', () => {
    let state = ready();
    state.players[0]!.played = [ref(59)];
    state.players[0]!.crystalDieResolved = true;
    state = act(state, { type: 'transmute', element: 'fire' });
    state.players[0]!.played.push(ref(59, 9159));
    state = endRound(state);
    expect(state.players[0]!.crystals).toBe(24);
    expect(state.log.filter((entry) => entry.msg.includes('本行动轮使用晶化'))).toHaveLength(1);
  });
  it('Tree permission is not misreported as Transmuter income', () => {
    let state = ready();
    state.players[0]!.played = [ref(32), ref(59)];
    state = act(state, { type: 'activate', cardUid: ref(32).u, abilityKey: 'energy_to_crystal' });
    state = choose(state, { element: 'air' });
    state = act(state, { type: 'transmute', element: 'fire' });
    state = endRound(state);
    expect(state.players[0]!.crystals).toBe(22);
    expect(state.log.some((entry) => entry.msg.includes('本行动轮使用晶化'))).toBe(false);
  });
  it('Demon draws and Speedwall responses keep clockwise event order with a nonzero start player', () => {
    let state = ready(4);
    state.startPlayer = 2;
    state.turnOwner = 2;
    state.dicePicked = [2, 3, 0, 1];
    state.players[2]!.played = [ref(94)];
    state.players[2]!.hand = [ref(38)];
    state = act(state, { type: 'summon', cardUid: ref(38).u }, 2);
    const reactions = [state.pendingChoice, ...state.pendingQueue].filter((item) => item?.key === 'speedwall');
    expect(reactions.map((item) => item!.options.drawerSeat)).toEqual([3, 0, 1]);
  });
});

describe('audit: Shield replacement continuations', () => {
  for (const key of ['throne_of_renewal', 'vampiric_crown_discard', 'warden_discard', 'staff_of_winter', 'arus_mimicry']) {
    for (const blocked of [false, true]) it(`${key}: a played Shield replaces discard (minion=${blocked})`, () => {
      let state = ready();
      state.players[0]!.played = [ref(63), ...(blocked ? [ref(88)] : [])];
      state.players[0]!.hand = [ref(22)];
      state = pending(state, key, [ref(22), ref(63)], { actId: 'source' });
      state = choose(state, ref(63).u);
      expect(state.players[0]!.hand).toContainEqual(ref(22));
      expect(state.players[0]!.played.some((card) => card.i === 63)).toBe(false);
      expect(state.discard).toContainEqual(ref(63));
      expect(state.players[0]!.sacrificeCount).toBe(1);
      const additional = key === 'arus_mimicry' ? 12 : 0;
      expect(state.players[0]!.crystals).toBe(20 + (blocked ? 0 : 10 + additional));
      if (key === 'throne_of_renewal') expect(state.players[0]!.hand).toHaveLength(2);
      if (key === 'vampiric_crown_discard') expect(state.pendingChoice?.options.amount).toBe(cardById(63)!.points);
    });
  }
  it('Time Amulet can replace one discard with a Shield and still draw the right count', () => {
    let state = ready();
    state.players[0]!.played = [ref(63)];
    state.players[0]!.hand = [ref(22), ref(29)];
    state = pending(state, 'time_discard', [...state.players[0]!.hand, ref(63)]);
    state = choose(state, [ref(22).u, ref(63).u]);
    expect(state.players[0]!.hand).toHaveLength(3);
    expect(state.players[0]!.hand).toContainEqual(ref(29));
    expect(state.players[0]!.crystals).toBe(30);
  });
  it('Kriss can use a played Shield even if no familiar is available', () => {
    let state = ready();
    state.players[0]!.played = [ref(44), ref(63)];
    state = act(state, { type: 'activate', cardUid: ref(44).u });
    state = choose(state, ref(63).u);
    expect(state.pendingChoice?.key).toBe('necrotic_kriss');
    state = choose(state, { fire: 4 });
    expect(state.players[0]!.energies.fire).toBe(8);
    expect(state.players[0]!.crystals).toBe(30);
  });
  it('Syllas sacrifice of an active Shield grants 10 crystals', () => {
    let state = ready();
    state.players[0]!.played = [ref(63)];
    state.pendingChoice = { kind: 'multi_player_pick', key: 'syllas', choosingSeat: 0,
      options: { purpose: 'sacrifice', players: [0] } };
    state = choose(state, ref(63).u);
    expect(state.players[0]!.crystals).toBe(30);
  });
  it('a sealed Raven copying Shield cannot replace a discard', () => {
    let state = ready();
    state.players[0]!.played = [ref(63, 9068)];
    state.players[1]!.played = [ref(63, 9963), ref(87, 9987)];
    state.players[0]!.cardMarks = { 9068: {
      ravenOriginalId: 68, ravenTarget: 9963, lockSource: 9987, lockSources: [9987],
    } };
    state = pending(state, 'warden_discard', [ref(63, 9068)]);
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: 9068 }, ctx).ok).toBe(false);
  });
  it('Shield income cannot fund the sacrifice tax retroactively', () => {
    let state = ready();
    state.players[0]!.played = [ref(63)];
    state.players[0]!.crystals = 2;
    state.players[1]!.played = [ref(92)];
    state = pending(state, 'warden_discard', [ref(63)]);
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: ref(63).u }, ctx).ok).toBe(false);
    expect(state.players[0]!.crystals).toBe(2);
    expect(state.players[0]!.played).toContainEqual(ref(63));
  });
  it('Titus forced sacrifice offers Shield and preserves Titus after substitution', () => {
    let state = ready();
    state.players[0]!.played = [ref(39), ref(63)];
    state.players[1]!.crystals = 0;
    state = endRound(state);
    expect(state.pendingChoice?.key).toBe('forced_sacrifice');
    state = choose(state, `shield:${ref(63).u}`);
    expect(state.players[0]!.played.some((card) => card.i === 39)).toBe(true);
    expect(state.players[0]!.crystals).toBe(30);
  });
  it('Raven target loss can sacrifice Shield once, without repeatedly requesting it', () => {
    let state = ready();
    state.players[0]!.played = [ref(1, 9068), ref(63)];
    state.players[0]!.cardMarks = { 9068: { ravenOriginalId: 68, ravenTarget: 9901 } };
    state = act(state, { type: 'use-badge', badgeType: 3 });
    expect(state.pendingChoice?.key).toBe('forced_sacrifice');
    state = choose(state, `shield:${ref(63).u}`);
    expect(state.players[0]!.played.some((card) => card.u === 9068)).toBe(true);
    expect(state.players[0]!.crystals).toBe(30);
    expect(state.pendingChoice).toBeNull();
  });
  it('full Cauldron can sacrifice Shield, empty itself, return seven tokens and award both gains', () => {
    let state = ready();
    state.players[0]!.played = [{ ...ref(35), stored: { fire: 6 } }, ref(63)];
    state = act(state, { type: 'activate', cardUid: ref(35).u });
    state = choose(state, { element: 'water' });
    expect(state.pendingChoice?.key).toBe('forced_sacrifice');
    state = choose(state, `shield:${ref(63).u}`);
    expect(state.players[0]!.played.find((card) => card.i === 35)?.stored).toEqual({});
    expect(state.players[0]!.energies.fire).toBe(10);
    expect(state.players[0]!.energies.water).toBe(4);
    expect(state.players[0]!.crystals).toBe(45);
    expect(state.players[0]!.activatedThisTurn).toContain(String(ref(35).u));
  });
  it('Titan collects target/self/hand replacement choices and commits once', () => {
    let state = ready();
    state.players[0]!.played = [ref(92), ref(63), ref(63, 9163)];
    state.players[0]!.hand = [ref(22)];
    state.players[1]!.played = [ref(1, 9901), ref(63, 9963)];
    state = act(state, { type: 'activate', cardUid: ref(92).u });
    state = choose(state, { seat: 1, uid: 9901 });
    expect(state.pendingChoice?.key).toBe('crystal_titan_target');
    expect(state.players[0]!.played).toHaveLength(3);
    state = choose(state, { id: '9963' });
    expect(state.pendingChoice?.key).toBe('crystal_titan_self');
    state = choose(state, { id: String(ref(63).u) });
    expect(state.pendingChoice?.key).toBe('crystal_titan_discard');
    state = choose(state, [9163]);
    expect(state.players[0]!.played.map((card) => card.i)).toEqual([92]);
    expect(state.players[0]!.hand).toEqual([ref(22)]);
    expect(state.players[0]!.crystals).toBe(0);
    expect(state.players[1]!.played.map((card) => card.i)).toEqual([1]);
    expect(state.players[1]!.crystals).toBe(27);
  });
});

describe('audit: lock chains and source integrity', () => {
  it('independent live deadbolts remain active while another source is sealed', () => {
    let state = ready(3);
    state.players[0]!.played = [ref(16), ref(87, 9187)];
    state.players[1]!.played = [ref(87, 9287)];
    state.players[2]!.played = [ref(87, 9387)];
    state.players[0]!.cardMarks = { [ref(16).u]: { lockSource: 9287, lockSources: [9287, 9387] } };
    state.players[1]!.cardMarks = { 9287: { lockSource: 9187, lockSources: [9187] } };
    state = act(state, { type: 'use-badge', badgeType: 3 });
    expect(state.players[0]!.cardMarks?.[ref(16).u]?.lockSource).toBe(9387);
    expect(state.players[0]!.cardMarks?.[ref(16).u]?.lockSources).toEqual([9287, 9387]);
    state.players[2]!.played = [];
    state = act(state, { type: 'use-badge', badgeType: 3 });
    expect(state.players[0]!.cardMarks?.[ref(16).u]?.lockSource).toBeUndefined();
    state.players[0]!.played = state.players[0]!.played.filter((card) => card.u !== 9187);
    state = act(state, { type: 'use-badge', badgeType: 3 });
    expect(state.players[0]!.cardMarks?.[ref(16).u]?.lockSource).toBe(9287);
  });
  for (const freeSlots of [0, 1, 2]) it(`Raven copying Chalice draws four with ${freeSlots} free slots`, () => {
    let state = ready();
    state.players[0]!.played = [ref(68)];
    state.players[0]!.gauge = 1 + freeSlots;
    state.players[1]!.played = [ref(9, 9909)];
    state = pending(state, 'raven_the_usurper', [ref(9, 9909)], { cardUid: ref(68).u });
    state = choose(state, 9909);
    state = choose(state, {});
    expect(state.drawCount).toBe(4);
    if (freeSlots) expect(state.pendingChoice?.key).toBe('divine_chalice');
    else {
      expect(state.pendingChoice?.key).toBe('free_summon_unavailable');
      state = choose(state, 'discard');
      expect(state.pendingChoice).toBeNull();
      expect(state.discard).toHaveLength(4);
    }
  });
  for (const id of [73, 222]) it(`special card ${id} cannot be summoned by generic free effects`, () => {
    const state = pending(ready(), 'divine_chalice', [ref(id)]);
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: ref(id).u }, ctx).ok).toBe(false);
  });
});
