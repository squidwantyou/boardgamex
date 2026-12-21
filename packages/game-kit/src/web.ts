import type { ComponentType } from 'react';
import type { GameEvent, GameOptionDefinition, GameOptionValues, MatchView } from '@bgx/protocol';

/** waiting 阶段没有引擎状态；对局页只在 game 非空时调用插件。 */
export type StartedMatchView<V = unknown> = MatchView<V> & { game: V };

/** 大厅与对局页共用的展示元信息；由游戏模块自带。 */
export interface GameUiMeta {
  id: string;
  title: string;
  tagline: string;
  description: string;
  /** 与 protocol 的 GameMeta 一致，用于大厅判断单人/人数；由 catalog 展开带入 */
  minPlayers: number;
  maxPlayers: number;
  /** 组队玩法：每队人数，例如 [2,2]；为空表示个人赛（当前所有游戏都是个人赛） */
  teamSizes?: number[];
  icon: string;
  /** 大厅/选择器顺序：数字小的在前，缺省 100；同序按 id 字母序。 */
  order?: number;
  /** 每个座位的短标签，例如 ['黑','白'] 或 ['甲','乙'] */
  seats: string[];
  rules: string[];
  /** 开局选项；没有选项给空数组 */
  options: GameOptionDefinition[];
  /** 是否使用铺满对局页的棋盘，隐藏框架的对局标题、玩家栏和提示栏 */
  fullBleed?: boolean;
}

export interface GamePanelProps<V = unknown> {
  view: StartedMatchView<V>;
  mySeat: number | null;
  disabled: boolean;
  /** 本局已经发生的公开事件；用于实况/操作记录，可为空 */
  events?: GameEvent[];
  /** 游戏动作由插件自己构造，框架只负责发送 */
  onAction: (action: unknown) => void;
}

/**
 * 一个前端游戏插件。
 *
 * 对局页不直接认识任何具体游戏：标题、状态、比分/棋盘、玩家徽标、观战提示
 * 都从插件读取。新增游戏只需新建 games/<id>/index.tsx 并导出 plugin。
 */
export interface GameUiPlugin<V = unknown> {
  meta: GameUiMeta;
  /** 按本局选项返回展示用的规则文案；不提供时使用 meta.rules。 */
  rulesFor?(options: GameOptionValues): string[];
  Panel: ComponentType<GamePanelProps<V>>;
  headline(view: StartedMatchView<V>, mySeat: number | null): string;
  statusLine(view: StartedMatchView<V>): string;
  playerBadge?(view: StartedMatchView<V>, seat: number): string | null;
  spectatorNote?(view: StartedMatchView<V>): string;
  /** 把引擎事件翻译成玩家可读的提示；返回 null 表示不提示。 */
  eventMessage?(event: GameEvent): { text: string; tone?: 'info' | 'error' | 'success' } | null;
  /** 最近几条对局记录，供「半展开聊天」在桌面端显示最新 log（可选）。 */
  recentLog?(view: StartedMatchView<V>, limit: number): { id: string; text: string }[];
}
