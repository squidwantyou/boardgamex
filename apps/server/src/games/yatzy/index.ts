import {
  yatzyActionSchema,
  yatzyCatalog,
  yatzyOptionsSchema,
  type YatzyAction,
  type YatzyGameView,
  type YatzyOptions,
} from '@bgx/protocol/games/yatzy';
import type { GamePlugin } from '../types.js';
import { yatzy, type YatzyState } from './engine.js';

/** Yatzy 插件：单人、无开局选项、无认输。 */
export const plugin: GamePlugin<
  YatzyState,
  YatzyGameView,
  YatzyAction,
  YatzyOptions
> = {
  ...yatzy,
  meta: yatzyCatalog,
  actionType: (action) => action.type,
  actionSchema: yatzyActionSchema,
  optionSchema: yatzyOptionsSchema,
  defaultOptions: {},
};

export default plugin;
