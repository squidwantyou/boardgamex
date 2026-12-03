import { ELEMENTS, type CardRef, type Element, type SeasonsLogChange, type SeasonsLogEntry } from '@bgx/protocol/games/seasons';
import type { SeasonsPlayerState, SeasonsState } from '../engine.js';
import { shuffleWithSeed } from './random.js';
import { cardById } from '../cards/registry.js';

/** 引擎内部的不可变状态工具；effect 与 engine 共用，避免两套状态改写逻辑。 */

export function pushLog(
  log: SeasonsLogEntry[],
  t: SeasonsLogEntry['t'],
  msg: string,
  seats?: number[],
): SeasonsLogEntry[] {
  if (seats) return log;
  return [...log, { t, msg: elementLogText(msg), seq: (log.at(-1)?.seq ?? log.length) + 1 }];
}

/** Convert known resource syntax only; quoted card names and crystal words stay intact. */
export function elementLogText(message: string): string {
  const names: Record<string, Element> = { 水: 'water', 风: 'air', 火: 'fire', 土: 'earth' };
  return message.split(/(「[^」]*」|\{\{(?:water|air|fire|earth)\}\})/u).map((part) => {
    if (part.startsWith('「') || part.startsWith('{{')) return part;
    return part.replace(/[水风火土](?=元素|能量|[×+、→]|$)|(?<=\d(?: 个)?)[水风火土](?!晶)|(?<=[、+→]\s*)[水风火土](?!晶)/gu,
      (name) => `{{${names[name]}}}`).replace(/(\{\{(?:water|air|fire|earth)\}\})(?:元素|能量)/gu, '$1');
  }).join('');
}

export function energyLogText(energies: Partial<Record<Element, number>>): string {
  return ELEMENTS.filter((element) => energies[element]).map((element) =>
    `${energies[element]}{{${element}}}`).join('、') || '无元素';
}

function changeText(change: SeasonsLogChange): string {
  if (change.resource === 'energy') return `${change.zone === 'card'
    ? `「${cardById(change.cardId!)?.nameZh}」牌上` : '储存区'} ${change.delta > 0 ? '+' : ''}${change.delta}{{${change.element}}}`;
  if (change.resource === 'transmute') return change.total ? '获得晶化权' : '晶化权结束';
  return `${({ crystals: '水晶', gauge: '召唤等级', capacity: '储存上限', badge: '徽章使用', mark: '标记' } as Record<string, string>)[change.resource]} ${
    change.delta > 0 ? '+' : ''}${change.delta} → ${change.total}`;
}

function describesChange(text: string, change: SeasonsLogChange, sourceSeat: number): boolean {
  if (change.seat !== sourceSeat) {
    return text.includes(`${seatName(change.seat)}：${changeText(change)}`);
  }
  if (text.includes(changeText(change))) return true;
  if (change.resource === 'energy' && change.zone === 'card') return false;
  const signed = `${change.delta > 0 ? '\\+' : ''}${change.delta}`;
  if (change.resource === 'energy') {
    const token = `\\{\\{${change.element}\\}\\}`;
    if (new RegExp(`(?<!\\d)${signed}${token}`).test(text)) return true;
    const verb = change.delta < 0 ? '支付|弃置|弃掉|消耗|失去|存入|储存' : '获得|收回|取回|增加';
    return new RegExp(`(?:${verb})[^；。]*?(?<!\\d)${Math.abs(change.delta)}${token}`).test(text);
  }
  if (change.resource === 'transmute') return text.includes(change.total ? '获得晶化权' : '晶化权结束');
  const label = { crystals: '水晶', gauge: '召唤等级', capacity: '储存上限',
    badge: '徽章使用', mark: '标记' }[change.resource];
  return new RegExp(`${label}\\s*${signed}(?!\\d)|(?<!\\d)${signed}\\s*${label}`).test(text);
}

/** Catch direct immutable updates at a resolution boundary without recording deltas twice. */
export function logMissingPlayerChanges(before: SeasonsState, after: SeasonsState): SeasonsState {
  const key = (change: SeasonsLogChange) =>
    `${change.seat}:${change.resource}:${change.zone ?? ''}:${change.cardUid ?? ''}:${change.element ?? ''}`;
  const recorded = new Map<string, number>();
  for (const entry of after.log.slice(before.log.length)) for (const change of entry.resolution?.changes ?? []) {
    recorded.set(key(change), (recorded.get(key(change)) ?? 0) + change.delta);
  }
  const differences = logPlayerChanges(before, { ...after, log: before.log }).log.slice(before.log.length);
  let log = after.log;
  for (const entry of differences) {
    const changes = (entry.resolution?.changes ?? []).flatMap((change) => {
      const delta = change.delta - (recorded.get(key(change)) ?? 0);
      return delta ? [{ ...change, delta }] : [];
    });
    if (!changes.length) continue;
    log = pushLog(log, 'effect', `${seatName(changes[0]!.seat)}：${changes.map(changeText).join('；')}`);
    log[log.length - 1] = { ...log[log.length - 1]!, automatic: true, resolution: { v: 1, changes } };
  }
  return { ...after, log };
}

/** Only public, durable markers belong in the audit stream, never pending/private flags. */
export function logPublicMarks(before: SeasonsState, after: SeasonsState): SeasonsState {
  let log = [...after.log];
  for (const player of after.players) {
    const old = before.players[player.seat]!;
    for (const uid of new Set([...old.played, ...player.played].map((card) => card.u))) {
      const card = player.played.find((item) => item.u === uid) ?? old.played.find((item) => item.u === uid)!;
      const a = old.played.some((item) => item.u === uid) ? old.cardMarks?.[uid] : undefined;
      const b = player.played.some((item) => item.u === uid) ? player.cardMarks?.[uid] : undefined;
      const values = (mark: typeof a): Record<NonNullable<SeasonsLogChange['mark']>, number> => ({
        trap: Number(Boolean(mark?.trapArmed || mark?.trapPending)),
        lock: Number(Boolean(mark?.lockSource)),
        copy: Number(Boolean(mark?.ravenTarget && !mark.ravenTargetLost)),
        jewel: mark?.jewels ?? 0,
      });
      const previous = values(a), current = values(b);
      for (const key of ['trap', 'lock', 'copy', 'jewel'] as const) {
        if (previous[key] === current[key]) continue;
        const change: SeasonsLogChange = { seat: player.seat, resource: 'mark', mark: key,
          cardId: card.i, cardUid: uid, delta: current[key] - previous[key], total: current[key] };
        let existing = -1;
        for (let index = log.length - 1; index >= before.log.length; index--) {
          if (log[index]!.resolution?.source?.cardUid === uid) { existing = index; break; }
        }
        if (existing >= 0) {
          const entry = log[existing]!;
          log[existing] = { ...entry, resolution: { v: 1, ...entry.resolution,
            changes: [...(entry.resolution?.changes ?? []), change] } };
        } else {
          const label = cardById(card.i)?.nameZh ?? '场牌';
          log = pushLog(log, 'effect', `${seatName(player.seat)}「${label}」：${
            { trap: '陷阱标记', lock: '钢锁封印', copy: '复制标记', jewel: '珠宝标记' }[key]} ${
            change.delta > 0 ? '+' : ''}${change.delta} → ${change.total}`);
          log[log.length - 1] = { ...log[log.length - 1]!, resolution: { v: 1,
            source: { seat: player.seat, cardId: card.i, cardUid: uid, label }, timing: 'action', changes: [change] } };
        }
      }
    }
  }
  return { ...after, log };
}

/** Explicit boundaries own compaction; unrelated/nested card effects remain separate entries. */
export function resolveLog(
  before: SeasonsState, after: SeasonsState,
  source: NonNullable<NonNullable<SeasonsLogEntry['resolution']>['source']>,
  timing: NonNullable<SeasonsLogEntry['resolution']>['timing'],
  summary?: string,
  compactOwn = false,
): SeasonsState {
  const suffix = after.log.slice(before.log.length);
  let log = before.log;
  let group: SeasonsLogEntry[] = [];
  const flush = () => {
    if (!group.length) return;
    const changes = group.flatMap((entry) => entry.resolution?.changes ?? []);
    const manual = group.filter((entry) => !entry.automatic);
    const manualText = manual.map((entry) => entry.msg).join('；');
    const missing = manual.length ? group.filter((entry) => entry.automatic).flatMap((entry) =>
      (entry.resolution?.changes ?? []).filter((change) => !describesChange(manualText, change, source.seat))
        .map((change) => `${change.seat === source.seat ? '' : `${seatName(change.seat)}：`}${changeText(change)}`)) : [];
    const detail = summary ?? [...(manual.length ? manual : group).map((entry) =>
      entry.msg.replace(new RegExp(`^(?:座位|玩家) ${source.seat + 1}\\s*`), '')
        .replace(`「${source.label}」：`, '').replace(`「${source.label}」`, '').replace(/^：\s*/, '')), ...missing].join('；');
    const msg = `${seatName(source.seat)}「${source.label}」：${detail}`;
    log = pushLog(log, manual[0]?.t ?? 'effect', msg);
    log[log.length - 1] = { ...log[log.length - 1]!,
      resolution: { v: 1, source, timing, ...(changes.length ? { changes } : {}) } };
    group = [];
  };
  for (const entry of suffix) {
    const nested = entry.resolution?.source;
    const sameSource = compactOwn && nested?.seat === source.seat &&
      (nested.cardUid === source.cardUid || nested.cardUid === undefined) &&
      (nested.label === source.label || nested.label === `${source.label}·发动费用`);
    if ((nested && !sameSource) || ['month', 'season', 'score', 'draft', 'organize', 'summon'].includes(entry.t) ||
      entry.msg.includes('结束回合')) {
      flush();
      log = [...log, { ...entry, seq: (log.at(-1)?.seq ?? log.length) + 1 }];
    } else group.push(entry);
  }
  flush();
  if (!suffix.length && summary) {
    log = pushLog(log, 'effect', `${seatName(source.seat)}「${source.label}」：${summary}`);
    log[log.length - 1] = { ...log[log.length - 1]!, resolution: { v: 1, source, timing } };
  }
  return { ...after, log };
}

export function seatName(seat: number): string {
  return `座位 ${seat + 1}`;
}

/**
 * 公开日志里的玩家称呼。日志由引擎生成，不能知道房间昵称；这里
 * 只保留稳定的公开玩家标识，前端渲染时再把“玩家 N”替换为昵称。
 * 内部座位号不能直接出现在对局记录中。
 */
export function playerLogName(seat: number): string {
  return `玩家 ${seat + 1}`;
}

export function crystalsAfterGain(player: SeasonsPlayerState, amount: number): number {
  const blocked = amount > 0 && player.played.some((card) =>
    !player.cardMarks?.[card.u]?.lockSource &&
    (cardById(card.i)?.effect?.typeKey ?? cardById(card.i)?.effect?.type) === 'ios_minion');
  return player.crystals + (blocked ? 0 : amount);
}

export function crystalGainText(player: SeasonsPlayerState, amount: number): string {
  const actual = crystalsAfterGain(player, amount) - player.crystals;
  return `水晶 ${actual >= 0 ? '+' : ''}${actual}${
    amount > 0 && actual !== amount ? `（受「伊欧的爪牙」影响，原收益 ${amount}）` : ''}`;
}

export function gainCrystals(state: SeasonsState, seat: number, amount: number, source: string): SeasonsState {
  const player = state.players[seat]!;
  const next = patchPlayer(state, seat, (owner) => ({ crystals: owner.crystals + amount }));
  return resolveLog(state, next, { seat, label: source }, 'action',
    `${crystalGainText(player, amount)} → ${next.players[seat]!.crystals}`);
}

/** Public logs never contain private card identities, even for the owner. */
export function logCardDiscard(
  state: SeasonsState, seat: number, cards: readonly CardRef[], source: string,
  reveal = false, from = '手牌',
): SeasonsState {
  if (!cards.length) return state;
  const prefix = `${playerLogName(seat)}「${source}」`;
  const names = cards.map((card) => `「${cardById(card.i)?.nameZh ?? card.i}」`).join('、');
  const detail = `${prefix}弃置${from}：${names}`;
  const log = reveal ? pushLog(state.log, 'effect', detail)
    : pushLog(state.log, 'effect', `${prefix}弃置 ${cards.length} 张${from}`);
  return { ...state, log };
}

export function logCardsKept(
  state: SeasonsState, seat: number, cards: readonly CardRef[], source: string,
): SeasonsState {
  if (!cards.length) return state;
  const prefix = `${playerLogName(seat)}「${source}」`;
  return { ...state, log: pushLog(state.log, 'effect', `${prefix}加入手牌 ${cards.length} 张`) };
}

export function storedEnergyIsUsable(player: SeasonsPlayerState, card: CardRef): boolean {
  const abilities = cardById(card.i)?.effect?.abilities ?? [];
  return !player.cardMarks?.[card.u]?.lockSource &&
    abilities.some((ability) => ability.kind === 'reserve_slot') &&
    !abilities.some((ability) => ability.kind === 'sealed_energy');
}

/** Water Amulet is spendable, but is not part of the energy reserve. */
export function actualReserveCount(player: SeasonsPlayerState, element: Element): number {
  return player.energies[element] + player.played.reduce((sum, card) => sum +
    (card.i !== 4 && storedEnergyIsUsable(player, card) ? card.stored?.[element] ?? 0 : 0), 0);
}

export function actualReserveTotal(player: SeasonsPlayerState): number {
  return ELEMENTS.reduce((sum, element) => sum + actualReserveCount(player, element), 0);
}

export function spendableEnergyCount(player: SeasonsPlayerState, element: Element): number {
  return player.energies[element] + player.played.reduce((sum, card) => sum +
    (storedEnergyIsUsable(player, card) ? card.stored?.[element] ?? 0 : 0), 0);
}

export function transmutationBonus(player: SeasonsPlayerState): number {
  return player.played.reduce((sum, card) => sum + (player.cardMarks?.[card.u]?.lockSource ? 0 :
    (cardById(card.i)?.effect?.abilities ?? []).reduce((amount, ability) =>
      amount + (ability.kind === 'transmute_bonus' ? ability.amount ?? 0 : 0), 0)), 0);
}

/**
 * 每枚晶化元素额外获得的水晶数：伊欧的藏宝袋（常驻 `transmute_bonus`）
 * 加上徽章 2 本行动轮的 `transmuteBonus`（可叠加）。
 * 反馈 #79：徽章的 +1 要对所有晶化方式生效（常规晶化、天平、生命药剂、远古药剂…），
 * 所以这些入口统一走这一个函数，不要各自只算其中一半。
 */
export function crystalBonus(player: SeasonsPlayerState): number {
  return transmutationBonus(player) + player.transmuteBonus;
}

export function printedCardType(player: SeasonsPlayerState, card: CardRef): string | undefined {
  return cardById(player.cardMarks?.[card.u]?.ravenOriginalId ?? card.i)?.type;
}

export function activeShields(player: SeasonsPlayerState): typeof player.played {
  return player.played.filter((card) => card.i === 63 && !player.cardMarks?.[card.u]?.lockSource);
}

/** Twist of Fate is removed, not discarded, if encountered during play. */
export function removeRuntimeTwists(state: SeasonsState): SeasonsState {
  if (state.phase !== 'play') return state;
  const deck = state.deck.filter((card) => card.i !== 73);
  const discard = state.discard.filter((card) => card.i !== 73);
  const removed = state.deck.length + state.discard.length - deck.length - discard.length;
  return removed ? { ...state, deck, discard, log: pushLog(state.log, 'effect',
    `天命不凡：${removed} 张移出游戏，不计入摸牌或弃牌`) } : state;
}

export function winterStaffActive(state: SeasonsState, player: SeasonsPlayerState): boolean {
  return Math.floor(state.month / 3) % 4 === 0 && player.played.some((card) =>
    card.i === 78 && !player.cardMarks?.[card.u]?.lockSource);
}

export function patchPlayer(
  state: SeasonsState,
  seat: number,
  fn: (player: SeasonsPlayerState) => Partial<SeasonsPlayerState>,
): SeasonsState {
  const next = {
    ...state,
    players: state.players.map((player) => {
      if (player.seat !== seat) return player;
      const update = fn(player);
      return { ...player, ...update, ...(update.gauge !== undefined ? { gauge: Math.min(15, update.gauge) } : {}), ...(update.crystals !== undefined
        ? { crystals: crystalsAfterGain(player, update.crystals - player.crystals) } : {}) };
    }),
  };
  return logPlayerChanges(state, next);
}

/** Record actual state changes, not the nominal reward that may be blocked. */
export function logPlayerChanges(before: SeasonsState, after: SeasonsState, source?: string): SeasonsState {
  let log = after.log;
  const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
  for (const player of after.players) {
    const old = before.players[player.seat];
    if (!old) continue;
    const prefix = `${seatName(player.seat)}${source ? `「${source}」` : ''}：`;
    const parts: string[] = [];
    const changes: SeasonsLogChange[] = [];
    const record = (resource: SeasonsLogChange['resource'], delta: number, total: number,
      extra: Partial<SeasonsLogChange> = {}) => changes.push({ seat: player.seat, resource, delta, total, ...extra });
    if (player.crystals !== old.crystals) parts.push(`水晶 ${signed(player.crystals - old.crystals)} → ${player.crystals}`);
    if (player.crystals !== old.crystals) record('crystals', player.crystals - old.crystals, player.crystals);
    if (player.gauge !== old.gauge) parts.push(`召唤等级 ${signed(player.gauge - old.gauge)} → ${player.gauge}`);
    if (player.gauge !== old.gauge) record('gauge', player.gauge - old.gauge, player.gauge);
    if (player.maxEnergy !== old.maxEnergy) parts.push(`储存上限 ${old.maxEnergy} → ${player.maxEnergy}`);
    if (player.maxEnergy !== old.maxEnergy) record('capacity', player.maxEnergy - old.maxEnergy, player.maxEnergy);
    if (player.canTransmute !== old.canTransmute) {
      parts.push(player.canTransmute ? '获得晶化权' : '晶化权结束');
      record('transmute', player.canTransmute ? 1 : -1, player.canTransmute ? 1 : 0);
    }
    if (player.badgesUsed !== old.badgesUsed) {
      parts.push(`徽章使用 ${old.badgesUsed} → ${player.badgesUsed}`);
      record('badge', player.badgesUsed - old.badgesUsed, player.badgesUsed);
    }
    for (const element of ELEMENTS) {
      const delta = player.energies[element] - old.energies[element];
      if (delta) parts.push(`储存区 ${signed(delta)}{{${element}}}`);
      if (delta) record('energy', delta, player.energies[element], { element, zone: 'reserve' });
    }
    for (const uid of new Set([...old.played, ...player.played].map((card) => card.u))) {
      const card = player.played.find((item) => item.u === uid) ?? old.played.find((item) => item.u === uid)!;
      const previous = old.played.find((item) => item.u === card.u);
      const current = player.played.find((item) => item.u === card.u);
      const changes = ELEMENTS.flatMap((element) => {
        const delta = (current?.stored?.[element] ?? 0) - (previous?.stored?.[element] ?? 0);
        if (delta) record('energy', delta, current?.stored?.[element] ?? 0,
          { element, zone: 'card', cardId: card.i, cardUid: card.u });
        return delta ? [`${signed(delta)}{{${element}}}`] : [];
      });
      if (changes.length) parts.push(`「${cardById(card.i)?.nameZh}」牌上 ${changes.join('、')}`);
    }
    if (parts.length) {
      log = pushLog(log, 'effect', prefix + parts.join('；'));
      log[log.length - 1] = { ...log[log.length - 1]!, automatic: true,
        resolution: { v: 1, changes } };
    }
  }
  return { ...after, log };
}
/** 抽一张牌；牌堆空时把弃牌堆洗回牌堆（与旧引擎 drawFromDeck 一致）。 */
export function drawOne(state: SeasonsState): [SeasonsState, CardRef | null] {
  state = removeRuntimeTwists(state);
  let deck = state.deck;
  let discard = state.discard;
  let rngCursor = state.rngCursor;
  // 先复制数组再 pop：deck 可能来自旧 state，原地 pop 会破坏调用方的不可变性。
  deck = [...deck];
  if (deck.length === 0) {
    if (discard.length === 0) return [state, null];
    deck = [...discard];
    rngCursor = shuffleWithSeed(deck, state.rngSeed, rngCursor);
    discard = [];
    state = { ...state, log: pushLog(state.log, 'effect', `摸牌堆耗尽：重洗 ${deck.length} 张弃牌作为摸牌堆`) };
  }
  const card = deck.pop() ?? null;
  return [{ ...state, deck, discard, rngCursor, drawCount: (state.drawCount ?? 0) + (card ? 1 : 0) }, card];
}

/** 给某位玩家抽 n 张牌（进手牌）。 */
export function drawToHand(state: SeasonsState, seat: number, count: number, source?: string): SeasonsState {
  const drawn: CardRef[] = [];
  for (let i = 0; i < count; i++) {
    const [drawnState, card] = drawOne(state);
    state = drawnState;
    if (card) drawn.push(card);
  }
  const prefix = `${seatName(seat)}${source ? `「${source}」` : ''}`;
  if (drawn.length === 0) return { ...state, log: pushLog(state.log, 'effect', `${prefix}：无牌可抽`) };
  const next = patchPlayer(state, seat, (player) => ({ hand: [...player.hand, ...drawn] }));
  return { ...next, ...(count === 1 ? { singleDraws: [...(next.singleDraws ?? []), { seat, card: drawn[0]! }] } : {}),
    log: pushLog(next.log, 'effect', `${prefix}抽取 ${drawn.length} 张牌`) };
}
