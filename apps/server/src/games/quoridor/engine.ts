import type { GameEvent, RandomSource } from '@bgx/protocol';
import type {
  QuoridorAction,
  QuoridorGameView,
  QuoridorOptions,
} from '@bgx/protocol/games/quoridor';
import {
  QUORIDOR_BOARD_SIZE,
  QUORIDOR_WALL_GRID,
  QUORIDOR_WALLS_PER_PLAYER,
} from '@bgx/protocol/games/quoridor';
import type { GameEngine, ReduceResult } from '../types.js';

const SIZE = QUORIDOR_BOARD_SIZE;
const GRID = QUORIDOR_WALL_GRID;

/** 座位 0 = 蓝方（底部出发，目标顶部）；座位 1 = 橙方（顶部出发，目标底部）。 */
export const QUORIDOR_START: readonly [number, number] = [8 * SIZE + 4, 4];
export const QUORIDOR_GOAL_ROW: readonly [number, number] = [0, 8];

export interface QuoridorState {
  pawns: [number, number];
  /** 8×8 锚点编号 row*8+col，按升序保存。 */
  horizontal: number[];
  vertical: number[];
  wallsLeft: [number, number];
  /** 当前该行动的座位。 */
  turn: 0 | 1;
  moveCount: number;
  lastAction: QuoridorAction & { seat: number; from?: number } | null;
  finished: boolean;
  winner: number | null;
}

function fail(code: string, message: string): ReduceResult<QuoridorState> {
  return { ok: false, code, message };
}

function rowOf(cell: number): number {
  return Math.floor(cell / SIZE);
}

function colOf(cell: number): number {
  return cell % SIZE;
}

export function wallIndex(row: number, col: number): number {
  return row * GRID + col;
}

interface Occupancy {
  /** 8×8 横墙锚点。 */
  h: Uint8Array;
  /** 8×8 竖墙锚点。 */
  v: Uint8Array;
  /** 8×9：upDown[r][c] 表示第 r 行与第 r+1 行之间、第 c 列被挡。 */
  upDown: Uint8Array;
  /** 9×8：leftRight[r][c] 表示第 c 列与第 c+1 列之间、第 r 行被挡。 */
  leftRight: Uint8Array;
}

function occupancy(state: QuoridorState): Occupancy {
  const h = new Uint8Array(GRID * GRID);
  const v = new Uint8Array(GRID * GRID);
  const upDown = new Uint8Array(GRID * SIZE);
  const leftRight = new Uint8Array(SIZE * GRID);
  for (const idx of state.horizontal) {
    h[idx] = 1;
    const row = Math.floor(idx / GRID);
    const col = idx % GRID;
    upDown[row * SIZE + col] = 1;
    upDown[row * SIZE + col + 1] = 1;
  }
  for (const idx of state.vertical) {
    v[idx] = 1;
    const row = Math.floor(idx / GRID);
    const col = idx % GRID;
    leftRight[row * GRID + col] = 1;
    leftRight[(row + 1) * GRID + col] = 1;
  }
  return { h, v, upDown, leftRight };
}

/** 从 from 沿一个方向走一格是否被墙/棋盘边缘挡住。 */
function canStep(occ: Occupancy, from: number, dr: number, dc: number): boolean {
  const row = rowOf(from);
  const col = colOf(from);
  if (dr === -1) return row > 0 && occ.upDown[(row - 1) * SIZE + col] === 0;
  if (dr === 1) return row < SIZE - 1 && occ.upDown[row * SIZE + col] === 0;
  if (dc === -1) return col > 0 && occ.leftRight[row * GRID + col - 1] === 0;
  if (dc === 1) return col < SIZE - 1 && occ.leftRight[row * GRID + col] === 0;
  return false;
}

/** 从 start 到 goalRow 是否存在一条不被墙挡住的四邻域路径。 */
function hasPath(occ: Occupancy, start: number, goalRow: number): boolean {
  if (rowOf(start) === goalRow) return true;
  const seen = new Uint8Array(SIZE * SIZE);
  const queue = new Int16Array(SIZE * SIZE);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  seen[start] = 1;
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;
  while (head < tail) {
    const cell = queue[head++];
    for (const [dr, dc] of dirs) {
      if (!canStep(occ, cell, dr, dc)) continue;
      const next = (rowOf(cell) + dr) * SIZE + (colOf(cell) + dc);
      if (seen[next]) continue;
      if (rowOf(next) === goalRow) return true;
      seen[next] = 1;
      queue[tail++] = next;
    }
  }
  return false;
}

function bothPathsOpen(occ: Occupancy, pawns: readonly [number, number]): boolean {
  return (
    hasPath(occ, pawns[0], QUORIDOR_GOAL_ROW[0]) &&
    hasPath(occ, pawns[1], QUORIDOR_GOAL_ROW[1])
  );
}

/** 墙本身是否在棋盘内、且不与已有墙重叠或交叉（暂不检查是否堵死）。 */
function wallFits(
  occ: Occupancy,
  orientation: 'h' | 'v',
  row: number,
  col: number,
): boolean {
  if (row < 0 || row >= GRID || col < 0 || col >= GRID) return false;
  const idx = wallIndex(row, col);
  if (orientation === 'h') {
    if (occ.h[idx] || occ.v[idx]) return false;
    if (col > 0 && occ.h[idx - 1]) return false;
    if (col < GRID - 1 && occ.h[idx + 1]) return false;
    return true;
  }
  if (occ.v[idx] || occ.h[idx]) return false;
  if (row > 0 && occ.v[idx - GRID]) return false;
  if (row < GRID - 1 && occ.v[idx + GRID]) return false;
  return true;
}

function setWall(occ: Occupancy, orientation: 'h' | 'v', row: number, col: number, on: boolean): void {
  const idx = wallIndex(row, col);
  if (orientation === 'h') {
    occ.h[idx] = on ? 1 : 0;
    occ.upDown[row * SIZE + col] = on ? 1 : 0;
    occ.upDown[row * SIZE + col + 1] = on ? 1 : 0;
  } else {
    occ.v[idx] = on ? 1 : 0;
    occ.leftRight[row * GRID + col] = on ? 1 : 0;
    occ.leftRight[(row + 1) * GRID + col] = on ? 1 : 0;
  }
}

function legalMovesFrom(
  occ: Occupancy,
  pawns: readonly [number, number],
  seat: 0 | 1,
): number[] {
  const from = pawns[seat];
  const other = pawns[1 - seat];
  const moves: number[] = [];
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;
  for (const [dr, dc] of dirs) {
    if (!canStep(occ, from, dr, dc)) continue;
    const adjacent = (rowOf(from) + dr) * SIZE + (colOf(from) + dc);
    if (adjacent !== other) {
      moves.push(adjacent);
      continue;
    }
    // 对手就在正前方：身后能走就直跳，否则尝试左右斜跳。
    if (canStep(occ, adjacent, dr, dc)) {
      moves.push((rowOf(adjacent) + dr) * SIZE + (colOf(adjacent) + dc));
      continue;
    }
    const sideDirs = dr === 0 ? ([[-1, 0], [1, 0]] as const) : ([[0, -1], [0, 1]] as const);
    for (const [sr, sc] of sideDirs) {
      if (!canStep(occ, adjacent, sr, sc)) continue;
      moves.push((rowOf(adjacent) + sr) * SIZE + (colOf(adjacent) + sc));
    }
  }
  return moves;
}

export function legalMoves(state: QuoridorState): number[] {
  return legalMovesFrom(occupancy(state), state.pawns, state.turn);
}

export function legalWalls(state: QuoridorState): {
  horizontal: number[];
  vertical: number[];
} {
  const horizontal: number[] = [];
  const vertical: number[] = [];
  if (state.wallsLeft[state.turn] <= 0) return { horizontal, vertical };
  const occ = occupancy(state);
  for (let row = 0; row < GRID; row += 1) {
    for (let col = 0; col < GRID; col += 1) {
      const idx = wallIndex(row, col);
      if (wallFits(occ, 'h', row, col)) {
        setWall(occ, 'h', row, col, true);
        if (bothPathsOpen(occ, state.pawns)) horizontal.push(idx);
        setWall(occ, 'h', row, col, false);
      }
      if (wallFits(occ, 'v', row, col)) {
        setWall(occ, 'v', row, col, true);
        if (bothPathsOpen(occ, state.pawns)) vertical.push(idx);
        setWall(occ, 'v', row, col, false);
      }
    }
  }
  return { horizontal, vertical };
}

export function isLegalWall(
  state: QuoridorState,
  orientation: 'h' | 'v',
  row: number,
  col: number,
): boolean {
  if (state.wallsLeft[state.turn] <= 0) return false;
  const occ = occupancy(state);
  if (!wallFits(occ, orientation, row, col)) return false;
  setWall(occ, orientation, row, col, true);
  const ok = bothPathsOpen(occ, state.pawns);
  setWall(occ, orientation, row, col, false);
  return ok;
}

export function initialState(): QuoridorState {
  return {
    pawns: [QUORIDOR_START[0], QUORIDOR_START[1]],
    horizontal: [],
    vertical: [],
    wallsLeft: [QUORIDOR_WALLS_PER_PLAYER, QUORIDOR_WALLS_PER_PLAYER],
    turn: 0,
    moveCount: 0,
    lastAction: null,
    finished: false,
    winner: null,
  };
}

export const quoridor: GameEngine<
  QuoridorState,
  QuoridorGameView,
  QuoridorAction,
  QuoridorOptions
> = {
  setup(_playerCount: number, _options: QuoridorOptions, _rng: RandomSource): QuoridorState {
    return initialState();
  },

  reduce(
    state,
    seat,
    action,
    _ctx: { now: number; rng: RandomSource },
  ): ReduceResult<QuoridorState> {
    if (state.finished) return fail('game_over', '这局已经结束了');
    if (seat !== 0 && seat !== 1) return fail('bad_seat', '没有这个座位');

    if (action.type === 'resign') {
      const winner = 1 - seat;
      return {
        ok: true,
        state: {
          ...state,
          finished: true,
          winner,
          lastAction: { type: 'resign', seat },
        },
        events: [
          { type: 'resign', seat, level: 'major' },
          { type: 'game_over', winner, level: 'major' },
        ],
      };
    }

    if (state.turn !== seat) return fail('not_your_turn', '还没轮到你');

    if (action.type === 'move') {
      const moves = legalMoves(state);
      if (!moves.includes(action.to)) return fail('illegal_move', '这个格子走不过去');

      const from = state.pawns[seat];
      const pawns: [number, number] = [state.pawns[0], state.pawns[1]];
      pawns[seat] = action.to;
      const finished = rowOf(action.to) === QUORIDOR_GOAL_ROW[seat];
      const winner = finished ? seat : null;
      const events: GameEvent[] = [
        { type: 'move', seat, from, to: action.to, level: 'info' },
      ];
      if (finished) events.push({ type: 'game_over', winner, level: 'major' });
      return {
        ok: true,
        state: {
          ...state,
          pawns,
          turn: finished ? state.turn : ((1 - state.turn) as 0 | 1),
          moveCount: state.moveCount + 1,
          lastAction: { type: 'move', seat, from, to: action.to },
          finished,
          winner,
        },
        events,
      };
    }

    if (action.type === 'wall') {
      if (!isLegalWall(state, action.orientation, action.row, action.col)) {
        return fail('illegal_wall', '这里不能放墙');
      }
      const idx = wallIndex(action.row, action.col);
      const horizontal =
        action.orientation === 'h'
          ? [...state.horizontal, idx].sort((a, b) => a - b)
          : state.horizontal;
      const vertical =
        action.orientation === 'v'
          ? [...state.vertical, idx].sort((a, b) => a - b)
          : state.vertical;
      const wallsLeft: [number, number] = [state.wallsLeft[0], state.wallsLeft[1]];
      wallsLeft[seat] -= 1;
      return {
        ok: true,
        state: {
          ...state,
          horizontal,
          vertical,
          wallsLeft,
          turn: (1 - state.turn) as 0 | 1,
          moveCount: state.moveCount + 1,
          lastAction: {
            type: 'wall',
            seat,
            orientation: action.orientation,
            row: action.row,
            col: action.col,
          },
        },
        events: [
          {
            type: 'wall',
            seat,
            orientation: action.orientation,
            row: action.row,
            col: action.col,
            left: wallsLeft[seat],
            level: 'info',
          },
        ],
      };
    }

    return fail('bad_action', '不认识的动作');
  },

  view(state, viewerSeat, active): QuoridorGameView {
    const canAct =
      active && !state.finished && viewerSeat !== null && state.turn === viewerSeat;
    return {
      pawns: [state.pawns[0], state.pawns[1]],
      walls: {
        horizontal: state.horizontal.slice(),
        vertical: state.vertical.slice(),
      },
      wallsLeft: [state.wallsLeft[0], state.wallsLeft[1]],
      turn: state.turn,
      legalMoves: canAct ? legalMoves(state) : [],
      legalWalls: canAct ? legalWalls(state) : { horizontal: [], vertical: [] },
      lastAction: state.lastAction ? { ...state.lastAction } : null,
      moveCount: state.moveCount,
      finished: state.finished,
      winner: state.winner,
    };
  },

  resignable: (state) => !state.finished,
  rankings(state) {
    if (!state.finished || state.winner === null) return [];
    return [
      { seat: state.winner, rank: 1 },
      { seat: 1 - state.winner, rank: 2 },
    ];
  },
  finished: (state) => state.finished,
  winner: (state) => state.winner,
  turn: (state) => (state.finished ? null : state.turn),
};
