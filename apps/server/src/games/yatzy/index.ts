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
import { yatzyBotAction } from './ai.js';

/** Yatzy 插件：1–4 人同时行动；可选 AI 对手；无认输。 */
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
  defaultOptions: { opponents: '0', variant: 'scandinavian', exDie: '0' },
  botCount: (options) => Number(options.opponents ?? 0),
  botAction: (state, seat) => yatzyBotAction(state, seat),
};

export default plugin;
