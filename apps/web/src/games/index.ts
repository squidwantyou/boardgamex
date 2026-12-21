import { seasonsCatalog } from '@bgx/seasons/protocol/seasons';
import type { GameUiMeta, GameUiPlugin } from './types';

type ModuleWithPlugin = { plugin: GameUiPlugin };

const modules = import.meta.glob<ModuleWithPlugin>('./*/index.tsx', { eager: true });

/**
 * 大厅与等待页只需要展示元信息，不需要带 Panel 的四季插件。
 * 四季面板（含整张卡表）体积最大，按需加载：这里的 meta 必须与
 * `bgx_seasons/src/web/index.tsx` 的 plugin.meta 保持一致，
 * `apps/web/scripts/seasons-render-smoke.mjs` 会断言两者不漂移。
 */
const seasonsMeta: GameUiMeta = {
  ...seasonsCatalog,
  title: seasonsCatalog.name,
  icon: '🍂',
  seats: ['甲', '乙', '丙', '丁'],
  fullBleed: true,
};

/** 大厅需要的最小插件信息：只取 meta 与 rulesFor（不触发 Panel 加载）。 */
export type GameUiInfo = Pick<GameUiPlugin, 'meta' | 'rulesFor'>;

function localPlugins(): GameUiPlugin[] {
  return Object.values(modules)
    .map((mod) => mod.plugin)
    .filter((plugin): plugin is GameUiPlugin => Boolean(plugin));
}

// 与 /api/games 同一套顺序：order 小的在前（缺省 100），同序按 id 字母序。
function sortUis<T extends { meta: GameUiMeta }>(uis: T[]): T[] {
  return uis.sort((a, b) => {
    const diff = (a.meta.order ?? 100) - (b.meta.order ?? 100);
    return diff !== 0 ? diff : a.meta.id.localeCompare(b.meta.id);
  });
}

const local = localPlugins();
const infos: GameUiInfo[] = sortUis<GameUiInfo>([
  { meta: seasonsMeta },
  ...local.map((plugin) => ({ meta: plugin.meta, rulesFor: plugin.rulesFor })),
]);
const infoById = new Map(infos.map((info) => [info.meta.id, info]));

/** 已加载的完整插件（本地小游戏常驻；四季进了对局才加载）。 */
const loaded = new Map<string, GameUiPlugin>(
  local.map((plugin) => [plugin.meta.id, plugin]),
);

let seasonsLoad: Promise<GameUiPlugin> | null = null;

/** 给大厅 / 等待页用：同步返回全部游戏的展示信息。 */
export function listGameUis(): GameUiInfo[] {
  return infos;
}

export function getGameUiMeta(gameId: string | null | undefined): GameUiInfo | null {
  return gameId ? (infoById.get(gameId) ?? null) : null;
}

/** 已加载的完整插件；四季在插件加载完成前返回 null。 */
export function getGameUi(gameId: string | null | undefined): GameUiPlugin | null {
  return gameId ? (loaded.get(gameId) ?? null) : null;
}

/** 按需加载插件（Panel / headline / eventMessage 等）。 */
export async function loadGameUi(
  gameId: string | null | undefined,
): Promise<GameUiPlugin | null> {
  if (!gameId) return null;
  const ready = loaded.get(gameId);
  if (ready) return ready;
  if (gameId !== 'seasons') return null;
  if (!seasonsLoad) {
    seasonsLoad = import('@bgx/seasons/web')
      .then((mod) => {
        const plugin = mod.plugin as GameUiPlugin;
        loaded.set(plugin.meta.id, plugin);
        return plugin;
      })
      .catch((err: unknown) => {
        // 失败不钉死，下次进入对局可以重试。
        seasonsLoad = null;
        throw err;
      });
  }
  return seasonsLoad;
}
