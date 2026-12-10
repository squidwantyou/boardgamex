import {
  quoridorActionSchema,
  quoridorCatalog,
  quoridorOptionsSchema,
  type QuoridorAction,
  type QuoridorGameView,
  type QuoridorOptions,
} from '@bgx/protocol/games/quoridor';
import type { GamePlugin } from '../types.js';
import { quoridor, type QuoridorState } from './engine.js';

/** 步步为营（Quoridor）插件：2 人、完全公开信息、无开局选项。 */
export const plugin: GamePlugin<
  QuoridorState,
  QuoridorGameView,
  QuoridorAction,
  QuoridorOptions
> = {
  ...quoridor,
  meta: quoridorCatalog,
  actionType: (action) => action.type,
  actionSchema: quoridorActionSchema,
  optionSchema: quoridorOptionsSchema,
  defaultOptions: {},
};

export default plugin;
