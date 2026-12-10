import { z } from 'zod';
import type { GameCatalog } from '../index.js';

export const QUORIDOR_BOARD_SIZE = 9;
export const QUORIDOR_WALL_GRID = 8;
export const QUORIDOR_WALLS_PER_PLAYER = 10;

export const quoridorCatalog: GameCatalog = {
  id: 'quoridor',
  name: '步步为营',
  tagline: '走到对面底线，也用墙把对手的路堵死',
  description:
    '经典 Quoridor（步步为营）：9×9 棋盘，双方各有 10 堵墙。每回合要么走一步（可跳过相邻的对手），要么放一堵两格长的墙；先走到对面底线者获胜。',
  minPlayers: 2,
  maxPlayers: 2,
  order: 30,
  rules: [
    '蓝方从底部出发，目标是顶部底线；橙方从顶部出发，目标是底部底线。蓝方先行。',
    '每回合二选一：移动自己的棋子，或放置一堵墙。',
    '棋子可以上下左右走一格；若相邻格被对手占据，可以跳到对手身后。',
    '对手身后被墙或棋盘边缘挡住时，可以斜跳到对手两侧的空格。',
    '每堵墙占两格，不能重叠、交叉；也不能把任何一方完全堵死。',
    '双方各有 10 堵墙，墙用完后就只能移动棋子。先到对面底线者获胜。',
  ],
  options: [],
};

/** 步步为营没有开局选项；保留严格空 schema 给框架统一处理。 */
export const quoridorOptionsSchema = z.object({}).strict();
export type QuoridorOptions = z.infer<typeof quoridorOptionsSchema>;

/** 墙锚点：横墙/竖墙都以 8×8 的格点编号 (row, col)。 */
export interface QuoridorWall {
  row: number;
  col: number;
}

/** 棋盘格编号 0..80，row = floor(id / 9)，col = id % 9。 */
export type QuoridorCell = number;

export interface QuoridorLastAction {
  type: 'move' | 'wall' | 'resign';
  seat: number;
  from?: QuoridorCell;
  to?: QuoridorCell;
  orientation?: 'h' | 'v';
  row?: number;
  col?: number;
}

export interface QuoridorGameView {
  /** 两个座位棋子的格编号，下标即座位。 */
  pawns: [QuoridorCell, QuoridorCell];
  /** 已放置的墙，元素是 8×8 锚点编号 row*8+col。 */
  walls: { horizontal: number[]; vertical: number[] };
  /** 两个座位剩余的墙数。 */
  wallsLeft: [number, number];
  /** 当前该行动的座位（终局后仍保留最后行动方）。 */
  turn: number;
  /** 当前查看者可以走的格；观战者/非己方回合为空。 */
  legalMoves: QuoridorCell[];
  /** 当前查看者可以放墙的锚点；观战者/非己方回合为空。 */
  legalWalls: { horizontal: number[]; vertical: number[] };
  lastAction: QuoridorLastAction | null;
  moveCount: number;
  finished: boolean;
  winner: number | null;
}

export type QuoridorAction =
  | { type: 'move'; to: QuoridorCell }
  | { type: 'wall'; orientation: 'h' | 'v'; row: number; col: number }
  | { type: 'resign' };

export const quoridorActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('move'), to: z.number().int().min(0).max(80) }),
  z.object({
    type: z.literal('wall'),
    orientation: z.enum(['h', 'v']),
    row: z.number().int().min(0).max(7),
    col: z.number().int().min(0).max(7),
  }),
  z.object({ type: z.literal('resign') }),
]);
