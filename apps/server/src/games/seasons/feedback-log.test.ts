import { describe, expect, it } from 'vitest';
import { type CardRef, type SeasonsAction } from '@bgx/protocol/games/seasons';
import { createRng } from '../../random.js';
import { seasons, type SeasonsState } from './engine.js';
import { cardById } from './cards/registry.js';
import { runSummonEffect } from './cards/effects.js';
import { ACTIVATION_HANDLERS } from './cards/activation-handlers.js';
import { crystalGainText, drawToHand } from './rules/state.js';

const ref = (i: number, u = 8000 + i): CardRef => ({ i, u });
const ctx = { now: 0, rng: createRng('feedback-log') };
function ready(count = 2): SeasonsState {
  const state = seasons.setup(count, { extensions: ['base', 'ext1', 'ext2', 'promo'] }, createRng('feedback-log'));
  return {
    ...state, phase: 'play', month: 0, year: 1, seasonIdx: 0, turnOwner: 0, currentPicker: 0,
    dicePicked: state.players.map((player) => player.seat), pickedThisSeason: [],
    pendingChoice: null, pendingCards: null, pendingQueue: [],
    deck: [ref(29, 7029), ref(22, 7022)], discard: [], log: [],
    season: { index: 0, dice: Array.from({ length: count + 1 }, (_, seat) => ({
      id: seat, letter: 'w', face: 0, pip: 1, rewards: {}, pickedBy: seat < count ? seat : null,
    })) },
    players: state.players.map((player) => ({
      ...player, drafted: [], draftHand: [], hand: [], played: [], library2: [], library3: [],
      energies: { water: 10, air: 10, earth: 10, fire: 10 }, maxEnergy: 100,
      crystals: 20, gauge: 12, badgesUsed: 0, activatedThisTurn: [], cardMarks: {},
      organizeDone: true, canTransmute: true,
    })),
  };
}
function act(state: SeasonsState, action: SeasonsAction, seat = 0): SeasonsState {
  const result = seasons.reduce(state, seat, action, ctx);
  if (!result.ok) throw new Error(`${action.type}: ${result.code}: ${result.message}`);
  return result.state;
}
const choose = (state: SeasonsState, choice: unknown, seat = state.pendingChoice?.choosingSeat ?? 0) =>
  act(state, { type: 'resolve-choice', choice }, seat);
const logs = (state: SeasonsState, seat: number | null) => seasons.view(state, seat).log.map((entry) => entry.msg).join('\n');
function summon(state: SeasonsState, id: number) {
  state.players[0]!.hand.push(ref(id));
  return act(state, { type: 'summon', cardUid: ref(id).u });
}

describe('feedback: discard disclosure and source logs', () => {
  it('restricted Winter Staff hand discard is public; invalid familiar is rejected', () => {
    let state = ready();
    state.players[0]!.played = [ref(78)];
    state.players[0]!.hand = [ref(22), ref(41)];
    state = act(state, { type: 'activate', cardUid: ref(78).u });
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: { uid: ref(41).u } }, ctx).ok).toBe(false);
    state = choose(state, { uid: ref(22).u });
    for (const viewer of [0, 1, null]) {
      expect(logs(state, viewer)).toContain('凛冬权杖');
      expect(logs(state, viewer)).toContain(cardById(22)!.nameZh);
    }
  });
  it('Necrotic Kriss restricted familiar discard remains publicly verifiable', () => {
    let state = ready();
    state.players[0]!.played = [ref(44)];
    state.players[0]!.hand = [ref(41)];
    state = act(state, { type: 'activate', cardUid: ref(44).u });
    state = choose(state, { uid: ref(41).u });
    expect(logs(state, 1)).toContain(cardById(41)!.nameZh);
    expect(logs(state, null)).toContain(cardById(41)!.nameZh);
  });
  it('unrestricted Warden discard has the same nameless log for everyone', () => {
    let state = ready();
    state.players[0]!.hand = [ref(22)];
    state.pendingCards = state.players[0]!.hand;
    state.pendingChoice = { kind: 'card_pick', key: 'warden_discard', choosingSeat: 0,
      options: { title: '弃置一张手牌' } };
    state = choose(state, { uid: ref(22).u });
    for (const viewer of [0, 1, null]) {
      expect(logs(state, viewer)).toContain('阿尔戈斯的守望者');
      expect(logs(state, viewer)).not.toContain(cardById(22)!.nameZh);
    }
  });
  for (const fromPlay of [false, true]) it(`Arus distinguishes hand discard and public sacrifice (${fromPlay})`, () => {
    let state = ready();
    state.players[0]!.played = fromPlay ? [ref(22)] : [];
    state.players[0]!.hand = fromPlay ? [] : [ref(22)];
    state = summon(state, 83);
    expect(state.pendingChoice?.key).toBe('arus_mimicry');
    state = choose(state, { uid: ref(22).u });
    expect(state.players[0]!.crystals).toBe(32);
    expect(logs(state, 0).includes(cardById(22)!.nameZh)).toBe(fromPlay);
    expect(logs(state, 1)).toContain('假冒的阿瑞斯');
    expect(logs(state, 1)).toContain(fromPlay ? '牺牲场上牌' : '弃置 1 张手牌');
    expect(logs(state, 1).includes(cardById(22)!.nameZh)).toBe(fromPlay);
    expect(logs(state, null).includes(cardById(22)!.nameZh)).toBe(fromPlay);
  });
  for (const used of [0, 2]) it(`Throne logs private discard/draw and actual badge change (${used})`, () => {
    let state = ready();
    state.players[0]!.hand = [ref(22)];
    state.players[0]!.badgesUsed = used;
    state.deck = [ref(29, 7029)];
    state = summon(state, 60);
    state = choose(state, { uid: ref(22).u });
    expect(state.players[0]!.badgesUsed).toBe(Math.max(0, used - 1));
    for (const viewer of [0, 1, null]) {
      expect(logs(state, viewer)).toContain('重生王座');
      expect(logs(state, viewer)).toContain(`徽章使用次数 ${used} → ${Math.max(0, used - 1)}`);
      expect(logs(state, viewer)).toContain('抽取 1 张牌');
      expect(logs(state, viewer)).not.toContain(cardById(22)!.nameZh);
      expect(logs(state, viewer)).not.toContain(cardById(29)!.nameZh);
    }
  });
});

describe('feedback: Crown follows the approved workbook', () => {
  it('does not peek before deciding; draw gains energy from the actual drawn card and blocks undo', () => {
    let state = summon(ready(), 36);
    expect(state.pendingChoice?.options).not.toHaveProperty('card');
    expect(state.pendingChoice?.options).not.toHaveProperty('points');
    expect(seasons.view(state, 0).canUndo).toBe(true);
    const top = state.deck.at(-1)!;
    expect(logs(state, 1)).not.toContain(cardById(top.i)!.nameZh);
    state = choose(state, 'draw');
    expect(state.players[0]!.hand).toContainEqual(top);
    expect(state.pendingChoice?.key).toBe('vampiric_crown_energy');
    expect(state.pendingChoice?.options.amount).toBe(cardById(top.i)!.points);
    expect(seasons.view(state, 0).canUndo).toBe(false);
    expect(logs(state, 0)).toContain(cardById(top.i)!.nameZh);
    expect(logs(state, 1)).toContain(cardById(top.i)!.nameZh);
  });
  it('discard chooses an existing hand card without reading or changing the draw pile', () => {
    let state = ready();
    state.players[0]!.hand = [ref(22)];
    state = summon(state, 36);
    const deck = structuredClone(state.deck);
    state = choose(state, 'discard');
    expect(state.pendingChoice?.key).toBe('vampiric_crown_discard');
    expect(state.pendingCards).toEqual([ref(22)]);
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: { uid: deck.at(-1)!.u } }, ctx).ok).toBe(false);
    state = choose(state, { uid: ref(22).u });
    expect(state.deck).toEqual(deck);
    expect(state.discard).toContainEqual(ref(22));
    expect(state.pendingChoice?.options.amount).toBe(cardById(22)!.points);
    expect(seasons.view(state, 0).canUndo).toBe(true);
    expect(logs(state, 0)).toContain(cardById(22)!.nameZh);
    expect(logs(state, 1)).toContain(cardById(22)!.nameZh);
  });
  for (const id of [36, 88]) it(`nonpositive prestige grants zero energy (${id})`, () => {
    let state = ready();
    state.players[0]!.hand = [ref(id, 9020)];
    state = summon(state, 36);
    state = choose(state, 'discard');
    state = choose(state, { uid: 9020 });
    expect(state.pendingChoice).toBeNull();
    expect(logs(state, 0)).toContain('获得 0 个元素');
  });
  it('draw refills an empty pile from discards, then resolves overflow after allocation', () => {
    let state = ready();
    state.deck = [];
    state.discard = [ref(1, 7001)];
    state.players[0]!.energies = { water: 1, air: 1, earth: 0, fire: 0 };
    state.players[0]!.maxEnergy = 0;
    state = summon(state, 36);
    state = choose(state, 'draw');
    expect(state.players[0]!.hand).toContainEqual(ref(1, 7001));
    expect(state.pendingChoice?.options.amount).toBe(6);
    state = choose(state, { fire: 6 });
    expect(state.pendingChoice?.kind).toBe('energy_swap');
    state = choose(state, { discard: { fire: 6 } });
    expect(state.pendingChoice).toBeNull();
    expect(state.players[0]!.energies.fire).toBe(0);
  });
  it('empty hand cannot forge the discard branch', () => {
    const state = summon(ready(), 36);
    expect(state.pendingChoice?.options.branches).toContainEqual({
      id: 'discard', label: '弃置 1 张手牌', enabled: false,
    });
    expect(seasons.reduce(state, 0, { type: 'resolve-choice', choice: 'discard' }, ctx).ok).toBe(false);
  });
});

describe('feedback: completed choices leave accurate, private logs', () => {
  it('legacy hand-discard choices omit the card name for every viewer', () => {
    let state = ready();
    state.players[0]!.hand = [ref(22)];
    state.pendingChoice = { kind: 'card_pick', key: 'legacy_discard', choosingSeat: 0,
      options: { purpose: 'discard', sourceCard: '元素护符' } };
    state = choose(state, { uid: ref(22).u });
    for (const viewer of [0, 1, null]) {
      expect(logs(state, viewer)).toContain('元素护符');
      expect(logs(state, viewer)).not.toContain(cardById(22)!.nameZh);
    }
  });
  for (const overflow of [false, true]) it(`legacy allocation/discard continuation preserves card privacy (overflow=${overflow})`, () => {
    let state = ready();
    state.players[0]!.energies = { water: 0, air: 0, fire: 0, earth: 0 };
    state.players[0]!.maxEnergy = overflow ? 0 : 7;
    state.pendingCards = [ref(22)];
    state.pendingChoice = { kind: 'element_alloc', key: 'legacy_alloc', choosingSeat: 0,
      options: { amount: 1, target: 'reserve', then: 'discard_pending', sourceCard: '兼容来源' } };
    state = choose(state, { water: 1 });
    if (overflow) state = choose(state, { discard: { water: 1 } });
    expect(state.discard).toContainEqual(ref(22));
    for (const viewer of [0, 1, null]) {
      expect(logs(state, viewer)).toContain('兼容来源');
      expect(logs(state, viewer)).not.toContain(cardById(22)!.nameZh);
    }
  });
  for (const choice of ['deck', 'hand']) it(`Carnivora records ${choice} without revealing a private top card`, () => {
    let state = ready();
    const top = state.deck.at(-1)!;
    state.players[0]!.played = [ref(84)];
    state.pendingChoice = { kind: 'branch', key: 'carnivora_strombosea', choosingSeat: 0,
      options: { card: top } };
    state = choose(state, choice);
    for (const viewer of [0, 1, null]) {
      expect(logs(state, viewer)).toContain('食肉铁青树');
      expect(logs(state, viewer)).toContain(choice === 'deck' ? '放回摸牌堆顶' : '召唤等级 -1');
      expect(logs(state, viewer)).not.toContain(cardById(top.i)!.nameZh);
    }
    expect(state.players[0]!.hand.length).toBe(choice === 'hand' ? 1 : 0);
  });
  for (const choice of ['skip', 'reroll']) it(`Dial records the actual ${choice} result`, () => {
    let state = ready();
    const unpickedId = state.season!.dice.find((die) => die.pickedBy === null)!.id;
    state.players[0]!.played = [ref(76)];
    state.pendingChoice = { kind: 'branch', key: 'dial_of_colof', choosingSeat: 0, options: {} };
    state = choose(state, choice);
    expect(logs(state, 1)).toContain('科洛夫的表盘');
    if (choice === 'skip') expect(logs(state, 1)).toContain('不重骰');
    else {
      const result = state.season!.dice.find((die) => die.id === unpickedId)!;
      expect(logs(state, 1)).toContain(`骰子 ${result.id}：第 ${result.face} 面、推进 ${result.pip} 格`);
    }
  });
  it('Raven records the public copy source and actual payment before the copied entry effect', () => {
    let state = ready();
    state.players[1]!.played = [ref(1)];
    state = summon(state, 68);
    state = choose(state, { uid: ref(1).u });
    const cost = cardById(1)!.cost!;
    const paidElements = (['water', 'air', 'fire', 'earth'] as const)
      .flatMap((element) => Array.from({ length: cost[element] ?? 0 }, () => element));
    const before = state.players[0]!.crystals;
    state = choose(state, { paidElements });
    expect(state.players[0]!.crystals).toBe(before - (cost.crystal ?? 0));
    expect(logs(state, 1)).toContain(`篡夺者乌鸦」：支付`);
    expect(logs(state, 1)).toContain(`复制座位 2的「${cardById(1)!.nameZh}」`);
    expect(logs(state, 1)).toContain(`${cost.crystal ?? 0} 水晶`);
  });
  it('Nightshade card transfer log omits names for all viewers', () => {
    let state = ready(3);
    state.players[0]!.hand = [ref(22)];
    state.pendingCards = state.players[0]!.hand;
    state.pendingChoice = { kind: 'card_pick', key: 'crafty_nightshade', choosingSeat: 0,
      options: { stage: 'card', targetSeat: 1 } };
    state = choose(state, { uid: ref(22).u });
    for (const viewer of [0, 1, 2, null]) {
      expect(logs(state, viewer)).toContain('将 1 张手牌交给座位 2');
      expect(logs(state, viewer)).not.toContain(cardById(22)!.nameZh);
    }
  });
});

describe('feedback: actual income and Fairy source accounting', () => {
  for (const balance of [0, 1, 2, 4]) for (const blocked of [false, true]) {
    it(`each Fairy logs its own payer and real income (payer=${balance}, blocked=${blocked})`, () => {
      let state = ready(3);
      state.players[0]!.crystals = balance;
      state.players[0]!.played = [ref(43)];
      state.players[1]!.played = [ref(41, 9141), ref(41, 9241), ...(blocked ? [ref(88)] : [])];
      state.players[2]!.played = [ref(41, 9341)];
      state = act(state, { type: 'activate', cardUid: ref(43).u });
      const paid = [0, 1, 2].map((index) => Math.max(0, Math.min(1, balance - index)));
      expect(state.players[0]!.crystals).toBe(Math.max(0, balance - 3));
      expect(state.players[1]!.crystals).toBe(20 + (blocked ? 0 : paid[0]! + paid[1]! + 2));
      expect(state.players[2]!.crystals).toBe(20 + paid[2]! + 1);
      const fairyLogs = state.log.filter((entry) => entry.msg.includes('盗窃妖精'));
      expect(fairyLogs).toHaveLength(3);
      fairyLogs.forEach((entry, index) => {
        expect(entry.msg).toContain(`座位 ${index < 2 ? 2 : 3}`);
        expect(entry.msg).toContain(`支付 ${paid[index]} 水晶`);
        expect(entry.msg).toContain(`水晶 +${blocked && index < 2 ? 0 : paid[index]! + 1}`);
        expect(entry.msg.includes('伊欧的爪牙')).toBe(blocked && index < 2);
      });
    });
  }
  it('a locked Fairy produces neither a payment nor a misleading trigger log', () => {
    let state = ready();
    state.players[0]!.played = [ref(43)];
    state.players[1]!.played = [ref(41)];
    state.players[1]!.cardMarks = { [ref(41).u]: { lockSource: 999 } };
    state = act(state, { type: 'activate', cardUid: ref(43).u });
    expect(state.players[0]!.crystals).toBe(20);
    expect(state.log.filter((entry) => entry.msg.includes('盗窃妖精'))
      .flatMap((entry) => entry.resolution?.changes ?? []).filter((change) => change.resource === 'crystals')).toEqual([]);
    expect(logs(state, 0)).not.toContain('额外收益');
  });
  for (const id of [3, 28, 29, 42, 43, 50, 67, 93]) for (const locked of [false, true]) {
    it(`entry reward ${id}: exact income and Minion attribution (locked=${locked})`, () => {
      const state = ready();
      state.players[0]!.played = [ref(88), ref(22), ref(id)];
      if (locked) state.players[0]!.cardMarks = { [ref(88).u]: { lockSource: 999 } };
      const next = runSummonEffect(state, 0, ref(id));
      const source = next.log.filter((entry) => entry.msg.includes(cardById(id)!.nameZh));
      expect(source.length).toBeGreaterThan(0);
      if (!locked) {
        expect(next.players[0]!.crystals).toBe(20);
        expect(source.some((entry) => entry.msg.includes('水晶 +0') && entry.msg.includes('伊欧的爪牙'))).toBe(true);
        expect(source.some((entry) => /水晶 \+[1-9]/.test(entry.msg))).toBe(false);
      } else {
        const gained = next.players[0]!.crystals - 20;
        expect(gained).toBeGreaterThan(0);
        expect(source.some((entry) => entry.msg.includes(`水晶 +${gained}`))).toBe(true);
        expect(source.some((entry) => entry.msg.includes('受「伊欧的爪牙」影响'))).toBe(false);
      }
    });
  }
  for (const key of ['per_familiar_crystal', 'balance_of_ishtar', 'estorian_harp']) {
    it(`${key}: activation description cannot claim a blocked nominal income`, () => {
      const state = ready();
      state.players[0]!.played = [ref(88), ref(43)];
      const def = cardById(43)!;
      const next = ACTIVATION_HANDLERS[key]!.resolve({
        state, seat: 0, cardUid: ref(43).u, card: ref(43), def, key,
      }, 'water');
      expect(next.players[0]!.crystals).toBe(20);
      expect(logs(next, 0)).toContain('水晶 +0（受「伊欧的爪牙」影响');
      expect(logs(next, 0)).not.toMatch(/水晶 \+[1-9]/);
    });
  }
  it('a zero-size actual draw is not logged as a successful nominal draw', () => {
    const state = ready();
    state.deck = [];
    const next = drawToHand(state, 0, 2, '测试来源');
    expect(logs(next, 0)).toContain('测试来源');
    expect(logs(next, 0)).toContain('无牌可抽');
    expect(logs(next, 0)).not.toContain('抽取 2');
  });
  for (const id of [26, 35, 37]) it(`actual reducer ${id}: blocked reward log records zero and Minion`, () => {
    let state = ready();
    state.players[0]!.played = [ref(id), ref(88)];
    if (id === 35) state.players[0]!.played[0] = { ...ref(35), stored: { water: 6 } };
    if (id === 37) state.players[0]!.played.push(ref(1), ref(2), ref(3));
    state = act(state, { type: 'activate', cardUid: ref(id).u });
    if (id === 35) state = choose(state, 'water');
    if (id === 37) {
      state = choose(state, [ref(1).u, ref(2).u, ref(3).u]);
    }
    expect(state.players[0]!.crystals).toBe(20);
    expect(logs(state, 0)).toContain('水晶 +0（受「伊欧的爪牙」影响');
    expect(logs(state, 0)).not.toMatch(/水晶 \+[1-9]/);
  });
  it('Shield substitution reports the card actually sacrificed and blocked income', () => {
    let state = ready();
    state.players[0]!.played = [ref(78), ref(63), ref(88)];
    state = act(state, { type: 'activate', cardUid: ref(78).u });
    state = choose(state, { uid: ref(63).u });
    expect(state.players[0]!.crystals).toBe(20);
    expect(logs(state, 0)).toContain('牺牲场上牌「泽拉神盾」');
    expect(logs(state, 0)).toContain('水晶 +0（受「伊欧的爪牙」影响');
  });
  it('Hawk reports each opponent separately, including a blocked recipient', () => {
    let state = ready(3);
    state.players[0]!.played = [ref(67)];
    state.players[1]!.played = [ref(88)];
    state = act(state, { type: 'activate', cardUid: ref(67).u });
    expect(state.players[1]!.crystals).toBe(20);
    expect(state.players[2]!.crystals).toBe(26);
    expect(state.log.some((entry) => entry.msg.includes('猎鹰') && entry.msg.includes('座位 2') &&
      entry.msg.includes('水晶 +0') && entry.msg.includes('伊欧的爪牙'))).toBe(true);
    expect(state.log.some((entry) => entry.msg.includes('猎鹰') && entry.msg.includes('座位 3') &&
      entry.msg.includes('水晶 +6'))).toBe(true);
  });
  it('transmutation retains its consumed element log while explaining blocked income', () => {
    let state = ready();
    state.players[0]!.played = [ref(88)];
    state = act(state, { type: 'transmute-batch', elements: [{ element: 'water', count: 2 }] });
    expect(state.players[0]!.energies.water).toBe(8);
    expect(state.players[0]!.crystals).toBe(20);
    expect(logs(state, 0)).toContain('晶化');
    expect(logs(state, 0)).toContain('水晶 +0（受「伊欧的爪牙」影响');
  });
  it('round-end and season income identify actual payer amounts and blocked recipient', () => {
    let state = ready();
    state.month = 2;
    state.seasonIdx = 0;
    state.players[0]!.played = [ref(75), ref(11), ref(88)];
    state.players[1]!.crystals = 0;
    state = act(state, { type: 'end-turn' });
    state = act(state, { type: 'end-turn' }, 1);
    expect(state.players[0]!.crystals).toBe(20);
    expect(state.log.some((entry) => entry.msg.includes('艾赛尔的喷泉') &&
      entry.msg.includes('水晶 +0') && entry.msg.includes('伊欧的爪牙'))).toBe(true);
    expect(state.log.some((entry) => entry.msg.includes('菲格林') && entry.msg.includes('支付 0 水晶'))).toBe(true);
    expect(state.log.some((entry) => entry.msg.includes('菲格林') && /水晶 \+[1-9]/.test(entry.msg))).toBe(false);
  });
  it('ordinary die resource income is logged as actual, not nominal', () => {
    let state = ready();
    state.players[1]!.played = [ref(88)];
    state.season!.dice[1]!.rewards = { crystals: 4 };
    state = act(state, { type: 'end-turn' });
    expect(state.players[1]!.crystals).toBe(20);
    expect(state.log.some((entry) => entry.resolution?.timing === 'dice' &&
      entry.msg.includes('水晶 +0') && entry.msg.includes('伊欧的爪牙'))).toBe(true);
  });
  it('formatter distinguishes a real zero reward from an income blocked by Minion', () => {
    const state = ready();
    state.players[0]!.played = [ref(88)];
    expect(crystalGainText(state.players[0]!, 0)).toBe('水晶 +0');
    expect(crystalGainText(state.players[0]!, 4)).toContain('伊欧的爪牙');
    expect(crystalGainText(state.players[0]!, -1)).toBe('水晶 -1');
  });
});
