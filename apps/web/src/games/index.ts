import { plugin as seasonsPlugin } from '@bgx/seasons/web';
import type { GameUiPlugin } from './types';

type ModuleWithPlugin = { plugin: GameUiPlugin };

const modules = import.meta.glob<ModuleWithPlugin>('./*/index.tsx', { eager: true });

/** 自动发现 games/<id>/index.tsx；新增游戏不需要改这里。 */
export const gamePlugins: GameUiPlugin[] = [
  seasonsPlugin as GameUiPlugin,
  ...Object.values(modules)
    .map((mod) => mod.plugin)
    .filter((plugin): plugin is GameUiPlugin => Boolean(plugin)),
]
  // 与 /api/games 同一套顺序：order 小的在前（缺省 100），同序按 id 字母序。
  .sort((a, b) => {
    const diff = (a.meta.order ?? 100) - (b.meta.order ?? 100);
    return diff !== 0 ? diff : a.meta.id.localeCompare(b.meta.id);
  });

const byId = new Map(gamePlugins.map((plugin) => [plugin.meta.id, plugin]));

export function getGameUi(gameId: string | null | undefined): GameUiPlugin | null {
  return gameId ? (byId.get(gameId) ?? null) : null;
}

export function listGameUis(): GameUiPlugin[] {
  return gamePlugins;
}
