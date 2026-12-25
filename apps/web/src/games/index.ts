import { seasonsCatalog } from '@bgx/seasons/protocol/seasons';
import type { GameUiMeta, GameUiPlugin } from './types';

type MetaModule = Pick<GameUiPlugin, 'meta' | 'rulesFor'>;
type PluginModule = { plugin: GameUiPlugin };

/**
 * 2026-12-26 B44：大厅与等待页只需要展示元信息，不需要带 Panel 的插件代码。
 * 每个本地游戏把 meta/rulesFor 拆到 `meta.ts` 同步导入，`index.tsx`（Panel、
 * 棋盘、计分表等）改为按需加载；四季走 `@bgx/seasons/web` 独立动态 import。
 */
const metaModules = import.meta.glob<MetaModule>('./*/meta.ts', { eager: true });
const pluginLoaders = import.meta.glob<PluginModule>('./*/index.tsx');

/**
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

// 与 /api/games 同一套顺序：order 小的在前（缺省 100），同序按 id 字母序。
function sortUis<T extends { meta: GameUiMeta }>(uis: T[]): T[] {
  return uis.sort((a, b) => {
    const diff = (a.meta.order ?? 100) - (b.meta.order ?? 100);
    return diff !== 0 ? diff : a.meta.id.localeCompare(b.meta.id);
  });
}

const localInfos: GameUiInfo[] = Object.values(metaModules).map((mod) => ({
  meta: mod.meta,
  rulesFor: mod.rulesFor,
}));
const infos: GameUiInfo[] = sortUis<GameUiInfo>([{ meta: seasonsMeta }, ...localInfos]);
const infoById = new Map(infos.map((info) => [info.meta.id, info]));

// 目录名与 meta.id 目前一致（reversi / plane-bomb / quoridor / yatzy），
// 这里用 meta.ts 反查，避免两处各写一份文件名。
const pluginLoaderById = new Map<string, () => Promise<PluginModule>>();
for (const [path, loader] of Object.entries(pluginLoaders)) {
  const dir = path.split('/')[1];
  const meta = metaModules[`./${dir}/meta.ts`];
  if (meta) pluginLoaderById.set(meta.meta.id, loader);
}

/** 已加载的完整插件（进对局后才加载）。 */
const loaded = new Map<string, GameUiPlugin>();
const pending = new Map<string, Promise<GameUiPlugin | null>>();

/** 给大厅 / 等待页用：同步返回全部游戏的展示信息。 */
export function listGameUis(): GameUiInfo[] {
  return infos;
}

export function getGameUiMeta(gameId: string | null | undefined): GameUiInfo | null {
  return gameId ? (infoById.get(gameId) ?? null) : null;
}

/** 已加载的完整插件；加载完成前返回 null。 */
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
  const inflight = pending.get(gameId);
  if (inflight) return inflight;

  let request: Promise<GameUiPlugin>;
  if (gameId === 'seasons') {
    request = import('@bgx/seasons/web').then((mod) => mod.plugin as GameUiPlugin);
  } else {
    const loader = pluginLoaderById.get(gameId);
    if (!loader) return null;
    request = loader().then((mod) => mod.plugin);
  }

  const promise: Promise<GameUiPlugin | null> = request.then((plugin) => {
    loaded.set(plugin.meta.id, plugin);
    return plugin;
  });
  pending.set(gameId, promise);
  // 失败不钉死，下次进入对局可以重试；同时避免未处理的 rejection。
  promise.then(
    () => pending.delete(gameId),
    () => pending.delete(gameId),
  );
  return promise;
}
