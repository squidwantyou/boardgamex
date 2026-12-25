import { quoridorCatalog } from '@bgx/protocol/games/quoridor';
import type { GameUiMeta } from '../types';

/** 大厅/等待页同步需要的元信息；Panel 在进入对局后由 `games/index.ts` 懒加载。 */
export const meta: GameUiMeta = {
  ...quoridorCatalog,
  title: quoridorCatalog.name,
  icon: '🧱',
  seats: ['蓝', '橙'],
};
