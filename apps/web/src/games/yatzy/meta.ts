import type { GameOptionValues } from '@bgx/protocol';
import { yatzyCatalog, yatzyRulesFor } from '@bgx/protocol/games/yatzy';
import type { GameUiMeta } from '../types';

/** 大厅/等待页同步需要的元信息；Panel 在进入对局后由 `games/index.ts` 懒加载。 */
export const meta: GameUiMeta = {
  ...yatzyCatalog,
  title: yatzyCatalog.name,
  icon: '🎲',
  seats: ['甲', '乙', '丙', '丁'],
};

export function rulesFor(options: GameOptionValues): string[] {
  const variant =
    options.variant === 'american' || options.variant === 'seasons'
      ? options.variant
      : 'scandinavian';
  return yatzyRulesFor(variant, options.exDie === '1');
}
