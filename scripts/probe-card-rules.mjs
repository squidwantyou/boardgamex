import { seasons } from '../apps/server/dist/games/seasons/engine.js';
import { createRng } from '../apps/server/dist/random.js';
import { runSummonEffect } from '../apps/server/dist/games/seasons/cards/effects.js';
import { cardById } from '../apps/server/dist/games/seasons/cards/registry.js';
import { drawToHand } from '../apps/server/dist/games/seasons/rules/state.js';
import { writeFileSync } from 'node:fs';

// Regression gate for the workbook/PDF audit. All matches use in-memory fixtures.
const ref = (i, u = 9000 + i) => ({ i, u });
const ctx = { now: 0, rng: createRng('rules-audit') };
const zero = () => ({ water: 0, air: 0, earth: 0, fire: 0 });
function ready(count = 2) {
  const state = seasons.setup(count, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, createRng('rules-audit'));
  return {
    ...state, phase: 'play', month: 0, year: 1, seasonIdx: 0, turnOwner: 0, currentPicker: 0,
    dicePicked: state.players.map((player) => player.seat), pickedThisSeason: [],
    pendingChoice: null, pendingCards: null, pendingQueue: [],
    deck: [ref(29, 7029), ref(22, 7022), ref(1, 7001), ref(3, 7003)], discard: [], log: [],
    season: { index: 0, dice: Array.from({ length: count + 1 }, (_, seat) => ({
      id: seat, letter: 'w', face: 0, pip: 1, rewards: {}, pickedBy: seat < count ? seat : null,
    })) },
    players: state.players.map((player) => ({
      ...player, drafted: [], draftHand: [], hand: [], played: [], library2: [], library3: [],
      energies: { water: 4, air: 4, earth: 4, fire: 4 }, maxEnergy: 100,
      crystals: 20, gauge: 12, badgesUsed: 0, activatedThisTurn: [], cardMarks: {},
      organizeDone: true, canTransmute: false,
    })),
  };
}
function act(state, action, seat = 0) {
  const result = seasons.reduce(state, seat, action, ctx);
  if (!result.ok) throw new Error(`${action.type}: ${result.code}: ${result.message}`);
  return result.state;
}
const choose = (state, choice, seat = state.pendingChoice?.choosingSeat ?? 0) =>
  act(state, { type: 'resolve-choice', choice }, seat);
function summon(state, i, uid = 9000 + i) {
  state.players[0].hand.push(ref(i, uid));
  return act(state, { type: 'summon', cardUid: uid });
}
function endRound(state) {
  state = act(state, { type: 'end-turn' });
  return act(state, { type: 'end-turn' }, 1);
}
const results = [];
function probe(id, expected, run) {
  try {
    results.push({ id, expected, actual: run() });
  } catch (error) {
    results.push({ id, expected, error: String(error) });
  }
}

probe('A01_tree_permission', { crystals: 20, canTransmute: true }, () => {
  let state = ready();
  state.players[0].played = [ref(32)];
  state = act(state, { type: 'activate', cardUid: ref(32).u, abilityKey: 'energy_to_crystal' });
  state = choose(state, { element: 'fire' });
  return { crystals: state.players[0].crystals, canTransmute: state.players[0].canTransmute };
});
probe('A02_tree_second_ability', { accepted: false }, () => {
  let state = ready();
  state.players[0].played = [ref(32)];
  state = act(state, { type: 'activate', cardUid: ref(32).u, abilityKey: 'crystal_to_energy' });
  state = choose(state, { fire: 1 });
  return { accepted: seasons.reduce(state, 0,
    { type: 'activate', cardUid: ref(32).u, abilityKey: 'energy_to_crystal' }, ctx).ok };
});
probe('A03_orb_second_ability', { accepted: false }, () => {
  let state = ready();
  state.players[0].played = [ref(34)];
  state = act(state, { type: 'activate', cardUid: ref(34).u, abilityKey: 'summon' });
  state = choose(state, 'keep');
  return { accepted: seasons.reduce(state, 0,
    { type: 'activate', cardUid: ref(34).u, abilityKey: 'discard' }, ctx).ok };
});
probe('A04_balance_purse', { gain: 12 }, () => {
  let state = ready();
  state.players[0].played = [ref(5), ref(8)];
  state = act(state, { type: 'activate', cardUid: ref(5).u });
  state = choose(state, { element: 'fire' });
  return { gain: state.players[0].crystals - 20 };
});
probe('A05_life_purse_and_water_amulet', { amount: 2, gain: 10, storedWater: 3 }, () => {
  let state = ready();
  state.players[0].energies = { ...zero(), fire: 2 };
  state.players[0].played = [ref(26), ref(8), { ...ref(4), stored: { water: 3 } }];
  state = act(state, { type: 'activate', cardUid: ref(26).u });
  const amount = state.pendingChoice.options.amount;
  state = choose(state, state.pendingChoice.options.elements.map((entry) => entry.element));
  return { amount, gain: state.players[0].crystals - 20,
    storedWater: state.players[0].played.find((card) => card.i === 4).stored.water };
});
probe('A06_ancient_purse', { gain: 10 }, () => {
  let state = ready();
  state.players[0].energies = { ...zero(), fire: 2 };
  state.players[0].played = [ref(74), ref(8)];
  state = act(state, { type: 'activate', cardUid: ref(74).u });
  state = choose(state, 'transmute');
  state = choose(state, { fire: 2 });
  return { gain: state.players[0].crystals - 20 };
});
probe('A07_water_amulet_chest', { gain: 0 }, () => {
  const state = ready();
  state.players[0].energies = zero();
  state.players[0].played = [ref(13), { ...ref(4), stored: { water: 4 } }];
  const next = endRound(state);
  return { gain: next.players[0].crystals - 20 };
});
probe('A08_water_amulet_beggar', { pending: 'beggars_horn' }, () => {
  const state = ready();
  state.players[0].energies = zero();
  state.players[0].played = [ref(14), { ...ref(4), stored: { water: 4 } }];
  return { pending: endRound(state).pendingChoice?.key ?? null };
});
probe('A09_air_elemental_water_amulet', { reserveAir: 2, storedWater: 3 }, () => {
  let state = ready();
  state.players[1].energies = { ...zero(), fire: 2 };
  state.players[1].played = [{ ...ref(4), stored: { water: 3 } }];
  state = summon(state, 40);
  return { reserveAir: state.players[1].energies.air, storedWater: state.players[1].played[0].stored?.water ?? 0 };
});
probe('A10_lewis_water_amulet', { water: 0, fire: 2 }, () => {
  let state = ready();
  state.players[1].energies = { ...zero(), fire: 2 };
  state.players[1].played = [{ ...ref(4), stored: { water: 3 } }];
  state = summon(state, 21);
  const before = { ...state.players[0].energies };
  state = choose(state, '1');
  return { water: state.players[0].energies.water - before.water,
    fire: state.players[0].energies.fire - before.fire };
});
probe('A11_lantern_water_amulet', { effectPoints: 6 }, () => {
  const state = ready();
  state.month = 35;
  state.players[0].energies = { ...zero(), fire: 2 };
  state.players[0].played = [ref(45), { ...ref(4), stored: { water: 3 } }];
  const next = endRound(state);
  return { effectPoints: next.result?.players.find((player) => player.seat === 0).effectPoints ?? null };
});
probe('A12_horn_water_amulet', { pending: 'horn_of_plenty' }, () => {
  const state = ready();
  state.players[0].energies = zero();
  state.players[0].played = [ref(52), { ...ref(4), stored: { earth: 2 } }];
  return { pending: endRound(state).pendingChoice?.key ?? null };
});
probe('A13_free_elemental_amulet', { gain: 5, gauge: 13, drawn: 1, pending: 'elemental_amulet_water' }, () => {
  let state = ready();
  state.players[0].played = [ref(24)];
  state.players[0].hand = [ref(31)];
  state = act(state, { type: 'activate', cardUid: ref(24).u });
  state = choose(state, { water: 4, air: 4, earth: 4, fire: 4 });
  state = choose(state, { uid: ref(31).u });
  return { gain: state.players[0].crystals - 20, gauge: state.players[0].gauge,
    drawn: state.players[0].hand.length, pending: state.pendingChoice?.key ?? null };
});
probe('A14_dragonsoul_other_copy', { accepted: false }, () => {
  let state = ready();
  state.players[0].played = [ref(71), ref(71, 9711)];
  state.players[0].activatedThisTurn = ['9711'];
  const started = seasons.reduce(state, 0, { type: 'activate', cardUid: ref(71).u }, ctx);
  if (!started.ok) return { accepted: false };
  state = started.state;
  return { candidates: state.pendingCards.map((card) => card.i),
    accepted: seasons.reduce(state, 0, { type: 'resolve-choice', choice: { uid: 9711 } }, ctx).ok };
});
probe('A15_twist_discard', { discardedUid: 7003 }, () => {
  let state = ready();
  state.phase = 'organize';
  state.pendingCards = [ref(1, 7001), ref(3, 7003)];
  state.pendingChoice = { kind: 'card_pick', key: 'draft_twist', choosingSeat: 0,
    cards: state.pendingCards, options: { cardUid: 9073, label: 'Keep' } };
  state = choose(state, 7001);
  return { discardedUid: state.discard.find((card) => card.u === 7003)?.u ?? null,
    drafted: state.players[0].drafted.map((card) => card.u) };
});
probe('A16_replica_return', { inHand: false }, () => {
  let state = ready();
  const replica = { i: 222, u: 10001, generated: true };
  state.players[0].played = [replica];
  state.pendingChoice = { kind: 'multi_player_pick', key: 'amsug', choosingSeat: 0,
    options: { players: [0], purpose: 'return' } };
  state = choose(state, replica.u);
  return { inHand: state.players[0].hand.some((card) => card.u === replica.u) };
});
probe('A17_shield_throne', { offeredShield: true }, () => {
  let state = ready();
  state.players[0].played = [ref(63)];
  state.players[0].hand = [ref(22)];
  state = summon(state, 60);
  return { offeredShield: (state.pendingCards ?? []).some((card) => card.i === 63),
    key: state.pendingChoice?.key, options: state.pendingCards?.map((card) => card.i) };
});
probe('A18_otus_second_pool', { count: 4, retainedFirst: true }, () => {
  let state = ready();
  state.players[0].played = [ref(89)];
  state = runSummonEffect(state, 0, ref(89));
  const first = state.otusPool.map((card) => card.u);
  state.players[0].played.push(ref(89, 9890));
  state = runSummonEffect(state, 0, ref(89, 9890));
  return { count: state.otusPool.length, retainedFirst: first.every((uid) => state.otusPool.some((card) => card.u === uid)) };
});
probe('Q01_otus_sacrifice_is_not_removal_from_game', { pool: 2 }, () => {
  let state = ready();
  state.players[0].played = [ref(89), ref(83)];
  state = runSummonEffect(state, 0, ref(89));
  state.pendingChoice = { kind: 'card_pick', key: 'arus_mimicry', choosingSeat: 0,
    options: { cardUid: ref(83).u } };
  state.pendingCards = [ref(89)];
  state = choose(state, { uid: ref(89).u });
  return { pool: state.otusPool.length, otusInPlay: state.players[0].played.some((card) => card.i === 89) };
});
probe('A20_transmuter_wrong_source', { gain: 2 }, () => {
  let state = ready();
  state.players[0].played = [ref(59)];
  state.players[0].canTransmute = true;
  state.season.dice[0].rewards = { transmute: true };
  state = act(state, { type: 'transmute', element: 'fire' });
  state = endRound(state);
  return { gain: state.players[0].crystals - 20 };
});
probe('A21_raven_divine_one_free_slot', { drawCount: 4, pending: 'divine_chalice' }, () => {
  let state = ready();
  state.players[0].played = [ref(68)];
  state.players[0].gauge = 2;
  state.players[1].played = [ref(9)];
  state.pendingCards = [ref(9)];
  state.pendingChoice = { kind: 'card_pick', key: 'raven_the_usurper', choosingSeat: 0,
    options: { cardUid: ref(68).u } };
  state = choose(state, ref(9).u);
  state = choose(state, {});
  return { drawCount: state.drawCount ?? 0, pending: state.pendingChoice?.key ?? null };
});
probe('A22_raven_dragon_lock', { accepted: false }, () => {
  let state = ready();
  state.players[0].played = [ref(71), ref(71, 9712)];
  state.players[0].cardMarks = { 9712: { ravenOriginalId: 68, ravenTarget: 9901 } };
  state.players[1].played = [ref(71, 9901)];
  state.players[0].activatedThisTurn = ['9712'];
  const started = seasons.reduce(state, 0, { type: 'activate', cardUid: ref(71).u }, ctx);
  if (!started.ok) return { accepted: false };
  state = started.state;
  return { accepted: seasons.reduce(state, 0, { type: 'resolve-choice', choice: { uid: 9712 } }, ctx).ok };
});
probe('A23_fortune_elemental_amulet', { paidCount: 1, gain: 5, gauge: 13 }, () => {
  let state = ready();
  state.players[0].played = [ref(20)];
  state.players[0].hand = [ref(31)];
  state = act(state, { type: 'summon', cardUid: ref(31).u, paidElements: ['earth', 'air'] });
  return { paidCount: 16 - Object.values(state.players[0].energies).reduce((a, b) => a + b, 0),
    gain: state.players[0].crystals - 20, gauge: state.players[0].gauge };
});
probe('A24_orb_amulet_payment_availability', { canSummon: true }, () => {
  let state = ready();
  state.players[0].energies = zero();
  state.players[0].played = [ref(34), { ...ref(4), stored: { water: 4 } }];
  state = act(state, { type: 'activate', cardUid: ref(34).u, abilityKey: 'summon' });
  return { canSummon: state.pendingChoice.options.canSummon };
});
probe('A25_replica_normal_summon', { accepted: false }, () => {
  const state = ready();
  state.players[0].hand = [ref(222, 10001)];
  return { accepted: seasons.reduce(state, 0, { type: 'summon', cardUid: 10001 }, ctx).ok };
});
probe('A26_demon_draw_turn_order', { recipients: [3, 0, 1] }, () => {
  let state = ready(4);
  state.turnOwner = 2;
  state.startPlayer = 2;
  state.dicePicked = [2, 3, 0, 1];
  state.players[2].hand = [ref(38)];
  state = act(state, { type: 'summon', cardUid: ref(38).u }, 2);
  return { recipients: state.singleDraws.map((event) => event.seat) };
});
probe('A27_steadfast_ignored_crystal_die_transmuter', { accepted: false }, () => {
  let state = ready();
  state.players[0].played = [ref(59), ref(64)];
  state.season.dice[0].rewards = { crystals: 3 };
  state.pendingChoice = { kind: 'branch', key: 'steadfast_die', choosingSeat: 0,
    options: { branches: [{ id: 'gauge', label: 'Gauge' }] } };
  state = choose(state, 'gauge');
  return { accepted: seasons.reduce(state, 0, { type: 'transmute', element: 'fire' }, ctx).ok };
});
probe('A28_shield_throne_submission', { accepted: true }, () => {
  let state = ready();
  state.players[0].played = [ref(63)];
  state.players[0].hand = [ref(22)];
  state = summon(state, 60);
  return { accepted: seasons.reduce(state, 0, { type: 'resolve-choice', choice: { uid: ref(63).u } }, ctx).ok };
});
probe('A29_resurrection_self_excluded', { includesSelf: false }, () => {
  let state = ready();
  state.players[0].played = [ref(61)];
  state.discard = [ref(22)];
  state = act(state, { type: 'activate', cardUid: ref(61).u });
  return { includesSelf: state.pendingCards.some((card) => card.i === 61),
    discardTop: state.discard.at(-1).i };
});
probe('A30_servant_draw_turn_order', { recipients: [2, 3, 0, 1] }, () => {
  let state = ready(4);
  state.turnOwner = 2;
  state.startPlayer = 2;
  state.dicePicked = [2, 3, 0, 1];
  state.players[2].hand = [ref(86)];
  state = act(state, { type: 'summon', cardUid: ref(86).u }, 2);
  return { recipients: [state.pendingChoice, ...state.pendingQueue]
    .filter((pending) => pending?.key === 'servant_of_ragfield').map((pending) => pending.choosingSeat) };
});
probe('A31_tangleweed_optional_with_target', { accepted: false }, () => {
  let state = ready();
  state.players[1].played = [ref(41)];
  state = summon(state, 87);
  return { accepted: seasons.reduce(state, 0, { type: 'resolve-choice', choice: 'skip' }, ctx).ok };
});
probe('A32_otus_end_discard', { pool: 0, discarded: 2 }, () => {
  let state = ready();
  state.month = 35;
  state.players[0].played = [ref(89)];
  state = runSummonEffect(state, 0, ref(89));
  const poolIds = state.otusPool.map((card) => card.u);
  state = endRound(state);
  return { pool: state.otusPool?.length ?? 0,
    discarded: state.discard.filter((card) => poolIds.includes(card.u)).length };
});
probe('A33_twist_not_a_playable_power_card', { accepted: false }, () => {
  const state = ready();
  state.players[0].hand = [ref(73)];
  return { accepted: seasons.reduce(state, 0, { type: 'summon', cardUid: ref(73).u }, ctx).ok };
});
probe('A34_twist_encountered_during_tournament', { drawn: [22] }, () => {
  let state = ready();
  state.deck = [ref(22), ref(73)];
  state = drawToHand(state, 0, 1);
  return { drawn: state.players[0].hand.map((card) => card.i) };
});
probe('Q02_crown_public_reveal', { cardNamePublic: true }, () => {
  let state = summon(ready(), 36);
  const top = state.deck.at(-1);
  state = choose(state, 'draw');
  return { cardNamePublic: seasons.view(state, 1).log.some((entry) =>
    entry.msg.includes(cardById(top.i).nameZh)) };
});

const matches = (actual, expected) => expected !== null && typeof expected === 'object'
  ? (Array.isArray(expected) ? Array.isArray(actual) && actual.length === expected.length : actual !== null) &&
    Object.entries(expected).every(([key, value]) => matches(actual?.[key], value))
  : actual === expected;
for (const result of results) {
  result.status = result.error ? 'error'
    : matches(result.actual, result.expected) ? 'consistent' : 'mismatch';
}
const report = {
  scope: 'In-memory probes against freshly compiled local code; no runtime or production state is changed.',
  counts: Object.fromEntries(['mismatch', 'consistent', 'needs_ruling', 'error']
    .map((status) => [status, results.filter((result) => result.status === status).length])),
  results,
};
if (process.argv.includes('--json')) {
  writeFileSync(new URL('../docs/audit/rules-audit-probes-2026-12-02.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify(report, null, 2));
if (results.some((result) => result.status !== 'consistent')) process.exitCode = 1;
