import { describe, expect, it } from 'vitest';
import { ELEMENTS, type SeasonsAction } from '@bgx/protocol/games/seasons';
import { SEASONS_CARDS } from './cards/base.js';
import { seasons, type SeasonsState } from './engine.js';
import { createRng } from '../../random.js';
import { elementLogText, gainCrystals, patchPlayer, pushLog, resolveLog } from './rules/state.js';

const ctx = { now: 0, rng: createRng('resolution-v2') };
const ref = (i: number, u = 18000 + i) => ({ i, u });
function ready(): SeasonsState {
  const s = seasons.setup(2, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, ctx.rng);
  return { ...s, phase: 'play', turnOwner: 0, currentPicker: 0, dicePicked: [0, 1],
    deck: s.deck.filter((card) => card.i !== 73), discard: s.discard.filter((card) => card.i !== 73),
    pendingChoice: null, pendingQueue: [], pendingCards: null,
    season: { index: 0, dice: [
      { id: 1, letter: 'w', face: 1, pip: 1, rewards: { crystals: 4, water: 1, summon: true, transmute: true }, pickedBy: 0 },
      { id: 2, letter: 'w', face: 1, pip: 1, rewards: {}, pickedBy: 1 },
      { id: 3, letter: 'w', face: 1, pip: 1, rewards: {}, pickedBy: null },
    ] },
    players: s.players.map((p) => ({ ...p, played: [], hand: [], cardMarks: {},
      gauge: 8, maxEnergy: 80, energies: { water: 10, air: 10, fire: 10, earth: 10 },
      crystals: 100, canTransmute: false, activatedThisTurn: [] })) };
}
function act(s: SeasonsState, action: SeasonsAction, seat = 0) {
  const r = seasons.reduce(s, seat, action, ctx);
  if (!r.ok) throw new Error(r.code + ': ' + r.message);
  return r.state;
}
const choose = (s: SeasonsState, choice: unknown) => act(s, { type: 'resolve-choice', choice });
function startDice(s: SeasonsState) {
  s.turnOwner = null;
  s.dicePicked = [];
  s.season!.dice.forEach((d) => { d.pickedBy = null; });
  return act(act(s, { type: 'draft-dice', dieIndex: 0 }), { type: 'draft-dice', dieIndex: 1 }, 1);
}

describe('independent Steadfast copies', () => {
  for (const modes of [['gauge', 'transmute'], ['transmute', 'gauge'], ['normal', 'gauge'], ['gauge', 'normal']]) {
    it(`resolves ${modes.join(' then ')} without granting the forfeited die`, () => {
      const s = ready();
      s.players[0]!.played = [ref(64), ref(64, 18664)];
      let next = startDice(s);
      next = choose(next, modes[0]);
      expect(next.pendingChoice?.key).toBe('steadfast_die');
      next = choose(next, modes[1]);
      expect(next.pendingChoice).toBeNull();
      expect(next.players[0]!.crystals).toBe(100);
      expect(next.players[0]!.gauge).toBe(9);
      expect(next.players[0]!.canTransmute).toBe(modes.includes('transmute'));
      expect(next.log.filter((e) => e.msg.includes('「禅定魔骰」'))).toHaveLength(2);
    });
  }
  it('finishes the first energy overflow before asking about the second copy', () => {
    const s = ready();
    s.players[0]!.played = [ref(64), ref(64, 18664)];
    s.players[0]!.energies = { water: 1, air: 0, fire: 0, earth: 0 };
    s.players[0]!.maxEnergy = 1;
    let next = choose(startDice(s), 'energy');
    expect(next.pendingChoice?.key).toBe('extension_energy');
    next = choose(next, { fire: 1 });
    expect(next.pendingChoice?.key).toBe('energy_swap');
    next = choose(next, { discard: { water: 1 } });
    expect(next.pendingChoice?.key).toBe('steadfast_die');
    next = choose(next, 'transmute');
    expect(next.players[0]!.energies.fire).toBe(1);
    expect(next.players[0]!.canTransmute).toBe(true);
    expect(next.players[0]!.crystals).toBe(100);
  });
  it('declining both copies grants one complete die resolution', () => {
    const s = ready();
    s.players[0]!.played = [ref(64), ref(64, 18664)];
    const next = choose(choose(startDice(s), 'normal'), 'normal');
    expect(next.players[0]!.crystals).toBe(104);
    expect(next.players[0]!.gauge).toBe(9);
    expect(next.players[0]!.energies.water).toBe(11);
    expect(next.log.filter((e) => e.resolution?.timing === 'dice')).toHaveLength(1);
  });
});

describe('resolution logs and fixed-object effects', () => {
  it('logs one sourced crystal income with actual outcome, including an Io block', () => {
    for (const blocked of [false, true]) {
      const s = ready();
      if (blocked) s.players[0]!.played = [ref(88)];
      const next = gainCrystals(s, 0, 9, '土之护符');
      expect(next.log.length - s.log.length).toBe(1);
      expect(next.log.at(-1)?.msg).toContain(blocked ? '水晶 +0' : '水晶 +9');
      if (blocked) expect(next.log.at(-1)?.msg).toContain('伊欧的爪牙');
    }
  });
  it('combines die rewards with all actual resource types in one sourced record', () => {
    const next = startDice(ready());
    const entries = next.log.filter((e) => e.resolution?.timing === 'dice');
    expect(entries).toHaveLength(1);
    expect(entries[0]!.msg).toContain('1{{water}}');
    expect(entries[0]!.msg).toContain('水晶 +4');
    expect(entries[0]!.msg).toContain('召唤等级+1');
    expect(entries[0]!.msg).toContain('转换能力');
    expect(entries[0]!.resolution?.changes?.filter((x) => x.resource === 'crystals')).toEqual([
      { seat: 0, resource: 'crystals', delta: 4, total: 104 },
    ]);
    expect(seasons.view(next, 0).canUndo).toBe(false);
  });
  for (const text of ['获得：水×2、火×1', '水×2 → 土×2', '支付 水、风、1 水晶',
    '水+火 → 土+风', '水、火 共 2 个元素', '弃掉 3 个水']) {
    it(`normalizes every legacy energy format: ${text}`, () => {
      expect(elementLogText(text)).toMatch(/\{\{(?:water|air|fire|earth)\}\}/);
      expect(elementLogText('「水之护符」「火之护符」水晶 +2')).toBe('「水之护符」「火之护符」水晶 +2');
    });
  }
  for (const id of [24, 26, 74]) {
    it(`automatically pays fixed reserve objects for potion ${id}, retaining Amulet energy`, () => {
      const s = ready();
      s.players[0]!.played = [ref(id), { ...ref(4), stored: { water: 2 } }];
      s.players[0]!.hand = [ref(29)];
      s.players[0]!.energies = { water: 1, air: 1, fire: 0, earth: 0 };
      let next = act(s, { type: 'activate', cardUid: ref(id).u });
      if (id === 74) next = choose(next, 'transmute');
      expect(next.players[0]!.energies).toEqual({ water: 0, air: 0, fire: 0, earth: 0 });
      expect(next.players[0]!.played.find((c) => c.i === 4)?.stored?.water).toBe(2);
      expect(next.pendingChoice?.key).toBe(id === 24 ? 'potion_dreams' : id === 74 ? 'potion_of_the_ancients' : undefined);
      expect(next.players[0]!.crystals).toBe(id === 24 ? 100 : 108);
      const restored = act(next, { type: 'undo' });
      expect(restored.players).toEqual(s.players);
      expect(restored.log).toEqual(s.log);
    });
  }
  for (const def of SEASONS_CARDS) {
    it(`card ${def.id}: public logs and metadata are uniform and append-only`, () => {
      const s = ready();
      s.players[0]!.played = [ref(8, 19008)];
      s.players[1]!.played = [ref(1, 19001)];
      s.players[0]!.hand = [ref(def.id), ref(2, 19002)];
      const result = seasons.reduce(s, 0, { type: 'summon', cardUid: ref(def.id).u,
        ...(def.costFlexible ? { paidElements: ['water' as const] } : {}) }, ctx);
      if (def.id === 73) { expect(result.ok).toBe(false); return; }
      expect(result.ok, result.ok ? '' : result.message).toBe(true);
      if (!result.ok) return;
      const next = result.state;
      const publicLog = seasons.view(next, null).log;
      expect(seasons.view(next, 0).log).toEqual(publicLog);
      expect(seasons.view(next, 1).log).toEqual(publicLog);
      expect(publicLog.slice(0, s.log.length)).toEqual(s.log);
      for (const entry of publicLog.slice(s.log.length)) {
        expect(entry.resolution?.v).toBe(1);
        expect(entry.resolution?.action).toBe(s.actionSeq + 1);
        expect(entry.resolution).not.toHaveProperty('actionPayload');
        expect(entry.resolution).not.toHaveProperty('candidates');
      }
      expect(publicLog.map((e) => e.seq)).toEqual(publicLog.map((_, index) => index + 1));
    });
  }
});

describe('detailed cost preflight', () => {
  it('summon funding is private, includes Leech and minimum flexible cost, and leaves no rejected log', () => {
    const s = ready();
    s.players[0]!.played = [ref(20)];
    s.players[0]!.hand = [ref(31)];
    s.players[0]!.energies = { water: 0, air: 0, fire: 0, earth: 0 };
    const copy = structuredClone(s);
    expect(seasons.view(s, 0).players[0]!.hand![0]!.summonError).toBe('召唤费用不足');
    expect(seasons.view(s, 1).players[0]!.hand).toBeNull();
    const result = seasons.reduce(s, 0, { type: 'summon', cardUid: ref(31).u }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe('召唤费用不足');
    expect(s).toEqual(copy);
  });
  it('Fairy theft precedes Titan prepayment, and each is charged only once', () => {
    const s = ready();
    s.players[0]!.played = [ref(26)];
    s.players[0]!.crystals = 4;
    s.players[0]!.energies = { water: 0, air: 0, fire: 0, earth: 0 };
    s.players[1]!.played = [ref(41), ref(92)];
    const next = act(s, { type: 'activate', cardUid: ref(26).u });
    expect(next.players[0]!.crystals).toBe(0);
    expect(next.players[1]!.crystals).toBe(105);
    const messages = next.log.slice(s.log.length).map((entry) => entry.msg);
    expect(messages.findIndex((msg) => msg.includes('盗窃妖精'))).toBeLessThan(
      messages.findIndex((msg) => msg.includes('水晶泰坦')));
    expect(messages.filter((msg) => msg.includes('盗窃妖精'))).toHaveLength(1);
  });
  it('Dreams rejects mandatory copy costs after the sacrifice tax, before spending anything', () => {
    const s = ready();
    s.players[0]!.played = [ref(24)];
    s.players[0]!.hand = [ref(68)];
    s.players[0]!.crystals = 22;
    s.players[1]!.played = [ref(22), ref(92)];
    const next = act(s, { type: 'activate', cardUid: ref(24).u });
    expect(next.pendingChoice?.key).toBe('dream_unavailable');
    expect(next.players).toEqual(s.players);
    expect(next.log).toEqual(s.log);
  });
  it('Dreams offers only a Shield route when its reward is required for the mandatory copy cost', () => {
    const s = ready();
    s.players[0]!.played = [ref(24), ref(63)];
    s.players[0]!.hand = [ref(68)];
    s.players[0]!.crystals = 22;
    s.players[1]!.played = [ref(22), ref(92)];
    let next = act(s, { type: 'activate', cardUid: ref(24).u });
    expect(next.pendingChoice?.key).toBe('shield_substitute');
    expect(next.pendingChoice?.options.branches).toEqual([
      { id: `shield:${ref(63).u}`, label: '牺牲泽拉神盾，获得 10 水晶' },
    ]);
    next = choose(next, `shield:${ref(63).u}`);
    expect(next.players[0]!.crystals).toBe(29);
    expect(next.pendingChoice?.key).toBe('potion_dreams');
  });
  it('Raven checks mandatory payment after the summon-time Leech fee', () => {
    const s = ready();
    s.players[0]!.hand = [ref(68)];
    s.players[0]!.crystals = 20;
    s.players[1]!.played = [ref(22), ref(33)];
    const copy = structuredClone(s);
    expect(seasons.reduce(s, 0, { type: 'summon', cardUid: ref(68).u }, ctx).ok).toBe(false);
    expect(s).toEqual(copy);
  });
  for (const enough of [false, true]) it(`Orb evaluates Raven after discarding four energies (possible=${enough})`, () => {
    const s = ready();
    s.players[0]!.played = [ref(34)];
    s.players[0]!.energies = { water: enough ? 2 : 0, air: 4, fire: 0, earth: 0 };
    s.players[1]!.played = [ref(1)];
    s.deck = [ref(68)];
    const next = act(s, { type: 'activate', cardUid: ref(34).u, abilityKey: 'summon' });
    expect(next.pendingChoice?.options.canSummon).toBe(enough);
    if (enough) {
      const payment = choose(next, 'summon');
      const copy = structuredClone(payment);
      expect(seasons.reduce(payment, 0, { type: 'resolve-choice', choice: { air: 4 } }, ctx).ok).toBe(false);
      expect(payment).toEqual(copy);
      expect(choose(payment, { water: 2, air: 2 }).pendingChoice?.key).toBe('raven_the_usurper');
    } else {
      expect(choose(next, 'keep').pendingChoice).toBeNull();
    }
  });
  it('Fairy theft runs before payment and cannot make a funded skill insolvent', () => {
    const s = ready();
    s.players[0]!.played = [ref(32)];
    s.players[1]!.played = [ref(41, 19441)];
    s.players[0]!.crystals = 3;
    const original = structuredClone(s);
    expect(seasons.reduce(s, 0, { type: 'activate', cardUid: ref(32).u, abilityKey: 'crystal_to_energy' }, ctx).ok).toBe(false);
    expect(s).toEqual(original);
    s.players[0]!.crystals = 4;
    let next = act(s, { type: 'activate', cardUid: ref(32).u, abilityKey: 'crystal_to_energy' });
    expect(next.players[0]!.crystals).toBe(0);
    expect(next.players[1]!.crystals).toBe(102);
    next = choose(next, { fire: 1 });
    expect(next.players[1]!.crystals).toBe(102);
  });
  it('empty resurrection succeeds without offering its sacrificed self', () => {
    const s = ready();
    s.players[0]!.played = [ref(61)];
    s.discard = [];
    const next = act(s, { type: 'activate', cardUid: ref(61).u });
    expect(next.pendingChoice).toBeNull();
    expect(next.players[0]!.hand).toHaveLength(0);
    expect(next.log.some((e) => e.msg.includes('弃牌区内没有任何卡牌'))).toBe(true);
  });
  for (const id of [54, 68]) it(`rejects entry ${id} with no mandatory candidate without payment`, () => {
    const s = ready();
    s.players[0]!.hand = [ref(id)];
    const copy = structuredClone(s);
    const result = seasons.reduce(s, 0, { type: 'summon', cardUid: ref(id).u }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('召唤条件不满足');
    expect(s).toEqual(copy);
  });
});

describe('source-preserving compact logs', () => {
  it('mentions of a resource cannot hide another amount or another element', () => {
    const before = ready();
    let after = patchPlayer(before, 0, (player) => ({
      crystals: 0, energies: { ...player.energies, water: 11, air: 12 },
    }));
    after = { ...after, log: pushLog(after.log, 'effect', '座位 1：获得 1{{water}}，弃掉全部水晶') };
    const next = resolveLog(before, after, { seat: 0, label: '完整性测试' }, 'activation');
    expect(next.log.at(-1)?.msg).toContain('水晶 -100 → 0');
    expect(next.log.at(-1)?.msg).toContain('+2{{air}}');
    expect(next.log.at(-1)?.msg.match(/1\{\{water\}\}/g)).toHaveLength(1);
  });
  it('Titan records both sacrifices, private hand count and the actual discarded crystals', () => {
    const s = ready();
    s.players[0]!.played = [ref(92)];
    s.players[0]!.hand = [ref(22), ref(29)];
    s.players[1]!.played = [ref(1)];
    const next = choose(act(s, { type: 'activate', cardUid: ref(92).u }), { seat: 1, uid: ref(1).u });
    const messages = next.log.slice(s.log.length).map((entry) => entry.msg);
    expect(messages.join('\n')).toContain('「水晶泰坦」：牺牲');
    expect(messages.join('\n')).toContain(`牺牲「${SEASONS_CARDS.find((card) => card.id === 1)!.nameZh}」`);
    expect(messages.some((msg) => msg.includes('弃置 2 张手牌'))).toBe(true);
    for (const id of [22, 29]) {
      expect(messages.join('')).not.toContain(`「${SEASONS_CARDS.find((card) => card.id === id)!.nameZh}」`);
    }
    expect(next.log.flatMap((entry) => entry.resolution?.changes ?? [])).toContainEqual({
      seat: 0, resource: 'crystals', delta: -103, total: 0,
    });
    expect(messages.join('\n')).toContain('水晶 -103 → 0');
    expect(seasons.view(next, 0).log).toEqual(seasons.view(next, null).log);
  });
  it('Titan logs actual Shield replacements and their income before discarding all crystals', () => {
    let s = ready();
    s.players[0]!.played = [ref(92), ref(63), ref(63, 18663)];
    s.players[0]!.hand = [ref(22)];
    s.players[1]!.played = [ref(1), ref(63, 19663)];
    s = choose(act(s, { type: 'activate', cardUid: ref(92).u }), { seat: 1, uid: ref(1).u });
    s = act(s, { type: 'resolve-choice', choice: { id: '19663' } }, 1);
    s = choose(s, { id: String(ref(63).u) });
    const before = s;
    const next = choose(s, [18663]);
    const messages = next.log.slice(before.log.length).map((entry) => entry.msg).join('\n');
    expect(messages).toContain('代替「水晶泰坦」');
    expect(messages).toContain(`代替「${SEASONS_CARDS.find((card) => card.id === 1)!.nameZh}」`);
    expect(messages).toContain('代替手牌弃置');
    expect(messages).not.toContain('弃置 1 张手牌');
    const changes = next.log.slice(before.log.length).flatMap((entry) => entry.resolution?.changes ?? []);
    expect(changes).toContainEqual({ seat: 0, resource: 'crystals', delta: -123, total: 0 });
    expect(changes.filter((change) => change.resource === 'crystals' && change.delta === 10)).toHaveLength(3);
    expect(next.players[0]!.hand).toEqual(before.players[0]!.hand);
    expect(next.players[0]!.played.map((card) => card.i)).toEqual([92]);
  });
  it('multiple Titans each name their sacrifice tax without inventing a rejected payment', () => {
    const s = ready();
    s.players[0]!.played = [ref(23)];
    s.players[0]!.crystals = 6;
    s.players[1]!.played = [ref(92), ref(92, 18692)];
    const next = act(s, { type: 'activate', cardUid: ref(23).u });
    const taxes = next.log.slice(s.log.length).filter((entry) =>
      entry.msg.includes('牺牲前向') && entry.msg.includes('水晶泰坦'));
    expect(taxes).toHaveLength(2);
    expect(taxes.every((entry) => entry.msg.includes('3 水晶'))).toBe(true);
    expect(next.players[1]!.crystals).toBe(106);
    s.players[0]!.crystals = 5;
    const before = structuredClone(s);
    const result = seasons.reduce(s, 0, { type: 'activate', cardUid: ref(23).u }, ctx);
    expect(result.ok).toBe(false);
    expect(s).toEqual(before);
  });
  it('records a Balance cost and actual reward once without reducing them to a net delta', () => {
    const s = ready();
    s.players[0]!.played = [ref(5)];
    const next = choose(act(s, { type: 'activate', cardUid: ref(5).u }), { element: 'water' });
    const entries = next.log.slice(s.log.length).filter((entry) => entry.resolution?.source?.cardId === 5);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.msg).toContain('3{{water}}');
    expect(entries[0]!.msg).toContain('水晶 +9');
    expect(entries[0]!.resolution?.changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ resource: 'energy', element: 'water', delta: -3 }),
      expect.objectContaining({ resource: 'crystals', delta: 9 }),
    ]));
  });
  it('two Vases retain two distinct choices and two source identities', () => {
    const s = ready();
    s.players[0]!.played = [ref(30), ref(30, 18330)];
    s.players[0]!.hand = [ref(22)];
    let next = act(s, { type: 'summon', cardUid: ref(22).u });
    expect(next.pendingChoice?.options.cardUid).toBe(ref(30).u);
    expect(next.pendingChoice?.options.amount).toBe(1);
    next = choose(next, { water: 1 });
    expect(next.pendingChoice?.options.cardUid).toBe(18330);
    next = choose(next, { fire: 1 });
    const entries = next.log.filter((entry) => entry.resolution?.source?.cardId === 30);
    expect(entries.map((entry) => entry.resolution?.source?.cardUid)).toEqual([ref(30).u, 18330]);
  });
  it('public trap markers are audited without transient or private fields', () => {
    const s = ready();
    s.players[0]!.hand = [ref(85)];
    const next = act(s, { type: 'summon', cardUid: ref(85).u });
    const mark = next.log.flatMap((entry) => entry.resolution?.changes ?? []).find((change) => change.resource === 'mark');
    expect(mark).toEqual({ seat: 0, resource: 'mark', mark: 'trap', cardId: 85, cardUid: ref(85).u, delta: 1, total: 1 });
    expect(JSON.stringify(next.log)).not.toContain('summonEffectPending');
  });
});
