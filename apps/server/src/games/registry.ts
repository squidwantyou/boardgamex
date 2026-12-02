import type { GameCatalog } from '@bgx/protocol';
import { AppError } from '../errors.js';
import type { AnyGamePlugin } from './types.js';

const plugins = new Map<string, AnyGamePlugin>();

/** 游戏模块自行调用；空目录不会注册。重复 id 直接报错，避免静默覆盖。 */
export function registerGame(plugin: AnyGamePlugin): void {
  const id = plugin.meta.id;
  if (!id) throw new Error('game plugin meta.id is required');
  if (plugins.has(id)) throw new Error(`duplicate game id: ${id}`);
  plugins.set(id, plugin);
}

export function getGame(gameId: string): AnyGamePlugin {
  const plugin = plugins.get(gameId);
  if (!plugin) {
    throw new AppError('game_not_found', `没有这个游戏：${gameId}`, 404);
  }
  return plugin;
}

/** 大厅顺序：显式 order 小的在前，缺省 100；同序按 id 字母序，保证确定。 */
function catalogOrder(a: GameCatalog, b: GameCatalog): number {
  const diff = (a.order ?? 100) - (b.order ?? 100);
  return diff !== 0 ? diff : a.id.localeCompare(b.id);
}

export function listGames(): GameCatalog[] {
  return [...plugins.values()].map((plugin) => plugin.meta).sort(catalogOrder);
}

export function registeredGameIds(): string[] {
  return [...plugins.keys()];
}
