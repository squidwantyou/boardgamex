import { describe, expect, it } from 'vitest';
import { listGames, registerGame } from './registry.js';
import type { AnyGamePlugin } from './types.js';

/** 最小插件桩：排序只看 meta，不需要引擎实现。 */
function fake(id: string, order?: number): AnyGamePlugin {
  return {
    meta: { id, name: id, tagline: '', minPlayers: 2, maxPlayers: 2, order },
  } as unknown as AnyGamePlugin;
}

describe('listGames 顺序', () => {
  it('按 order 升序，缺省 100，同序按 id 字母序', () => {
    registerGame(fake('zeta'));
    registerGame(fake('seasons', 0));
    registerGame(fake('alpha'));
    registerGame(fake('reversi', 5));

    expect(listGames().map((game) => game.id)).toEqual(['seasons', 'reversi', 'alpha', 'zeta']);
  });
});
