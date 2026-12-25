import { reversiCatalog } from '@bgx/protocol/games/reversi';
import type { GameUiMeta } from '../types';

/** 大厅/等待页同步需要的元信息；Panel 在进入对局后由 `games/index.ts` 懒加载。 */
export const meta: GameUiMeta = {
  ...reversiCatalog,
  title: reversiCatalog.name,
  icon: '⚫',
  seats: ['黑', '白'],
};
