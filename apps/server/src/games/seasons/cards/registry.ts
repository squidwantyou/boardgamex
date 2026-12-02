import type { SeasonsCardDef } from '@bgx/protocol/games/seasons';
import { CARD_BY_ID } from './base.js';

/**
 * 卡牌注册表：内置 94 张之外，允许受信任的服务端代码登记额外卡牌。
 *
 * 复用已登记的通用效果可只加数据；复杂新效果仍需接入调度与交互。
 * 此表为进程级状态，不是允许玩家上传执行代码的接口。
 */
const REGISTERED = new Map<number, SeasonsCardDef>();

export function registerCards(cards: readonly SeasonsCardDef[]): void {
  for (const def of cards) REGISTERED.set(def.id, def);
}

export function unregisterCards(ids: readonly number[]): void {
  for (const id of ids) REGISTERED.delete(id);
}

export function cardById(id: number): SeasonsCardDef | undefined {
  return REGISTERED.get(id) ?? CARD_BY_ID.get(id);
}

export function registeredCardCount(): number {
  return REGISTERED.size;
}
