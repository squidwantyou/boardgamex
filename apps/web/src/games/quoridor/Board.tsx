import { useState } from 'react';
import type { QuoridorGameView, QuoridorLastAction } from '@bgx/protocol/games/quoridor';

interface BoardProps {
  view: QuoridorGameView;
  seat: number;
  playable: boolean;
  wallMode: 'h' | 'v' | null;
  onMove: (cell: number) => void;
  onWall: (orientation: 'h' | 'v', row: number, col: number) => void;
}

const SIZE = 9;
const GRID = 8;
const CELLS = SIZE * SIZE;
const WALLS = GRID * GRID;
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
const SEAT_NAMES = ['蓝方', '橙方'] as const;

function wallAnchor(idx: number): { row: number; col: number } {
  return { row: Math.floor(idx / GRID), col: idx % GRID };
}

/** 棋盘转 180°，让当前玩家永远在下方、目标在上方。 */
function displayCell(cell: number, flip: boolean): number {
  return flip ? CELLS - 1 - cell : cell;
}

/** 墙的锚点也在 8×8 网格里转 180°；横竖方向不变。 */
function displayWall(idx: number, flip: boolean): number {
  return flip ? WALLS - 1 - idx : idx;
}

function wallRect(
  orientation: 'h' | 'v',
  row: number,
  col: number,
): { x: number; y: number; width: number; height: number } {
  const t = 0.14;
  return orientation === 'h'
    ? { x: col, y: row + 1 - t / 2, width: 2, height: t }
    : { x: col + 1 - t / 2, y: row, width: t, height: 2 };
}

function isLastWall(action: QuoridorLastAction | null, orientation: 'h' | 'v', idx: number) {
  if (!action || action.type !== 'wall' || action.orientation !== orientation) return false;
  return action.row !== undefined && action.col !== undefined && action.row * GRID + action.col === idx;
}

function goalClass(seat: number): string {
  return seat === 0 ? 'q-goal-blue' : 'q-goal-orange';
}

export function Board({ view, seat, playable, wallMode, onMove, onWall }: BoardProps) {
  const [hover, setHover] = useState<number | null>(null);
  const flip = seat === 1;
  const bottomSeat = flip ? 1 : 0;
  const topSeat = 1 - bottomSeat;
  const legalMoves = new Set(view.legalMoves);
  const anchors = wallMode
    ? wallMode === 'h'
      ? view.legalWalls.horizontal
      : view.legalWalls.vertical
    : [];
  const lastMoveCell =
    view.lastAction?.type === 'move' ? (view.lastAction.to ?? null) : null;

  return (
    <div className="q-board-shell">
      <span className="q-goal-tag q-goal-tag-top">
        {seat >= 0 ? '我方终点' : `${SEAT_NAMES[bottomSeat]}终点`}
      </span>
      <span className="q-goal-tag q-goal-tag-bottom">
        {seat >= 0 ? '对方终点' : `${SEAT_NAMES[topSeat]}终点`}
      </span>

      <div className="q-wall-racks" aria-label="双方剩余的木板">
        {[bottomSeat, topSeat].map((rackSeat) => {
          const remaining = view.wallsLeft[rackSeat] ?? 0;
          return (
            <div
              key={rackSeat}
              className={`q-wall-rack q-wall-rack-seat-${rackSeat}`}
              title={`${SEAT_NAMES[rackSeat]}剩余的木板`}
              role="img"
              aria-label={`${SEAT_NAMES[rackSeat]}剩余 ${remaining} 块木板`}
            >
              <span className={`q-rack-token q-token-${rackSeat}`} aria-hidden />
              <span className="q-wall-stack" aria-hidden>
                {Array.from({ length: remaining }, (_, index) => (
                  <span key={index} className="q-wall-piece" />
                ))}
              </span>
            </div>
          );
        })}
      </div>

      <div
        className={`q-board${wallMode ? ' q-board-wall-mode' : ''}`}
        role="grid"
        aria-label="步步为营棋盘"
      >
        {Array.from({ length: CELLS }, (_, shownCell) => {
          const cell = displayCell(shownCell, flip);
          const row = Math.floor(shownCell / SIZE);
          const col = shownCell % SIZE;
          const pawnSeat = view.pawns.findIndex((position) => position === cell);
          const isLegal = playable && !wallMode && legalMoves.has(cell);
          const classes = ['q-cell'];
          // 下方玩家向顶部走，所以顶部是下方玩家的终点；底部是上方玩家的终点。
          if (row === 0) classes.push(goalClass(bottomSeat));
          if (row === SIZE - 1) classes.push(goalClass(topSeat));
          if (isLegal) classes.push('q-legal');
          if (lastMoveCell === cell) classes.push('q-last');
          return (
            <button
              key={shownCell}
              type="button"
              role="gridcell"
              className={classes.join(' ')}
              aria-label={`${COLS[col]}${SIZE - row}${pawnSeat >= 0 ? `，${SEAT_NAMES[pawnSeat]}棋子` : '，空'}${
                isLegal ? '，可以移动' : ''
              }`}
              disabled={!isLegal}
              onClick={() => onMove(cell)}
            >
              {pawnSeat >= 0 && (
                <span
                  className={`q-pawn q-pawn-${pawnSeat}`}
                  aria-hidden
                  title={
                    seat < 0
                      ? `${SEAT_NAMES[pawnSeat]}棋子`
                      : pawnSeat === seat
                        ? '你的棋子'
                        : '对手棋子'
                  }
                >
                  <span className="q-pawn-ring" />
                </span>
              )}
              {isLegal && <span className="q-move-dot" aria-hidden />}
            </button>
          );
        })}

        <svg className="q-walls" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
          {view.walls.horizontal.map((idx) => {
            const { row, col } = wallAnchor(displayWall(idx, flip));
            const rect = wallRect('h', row, col);
            return (
              <rect
                key={`h-${idx}`}
                className={`q-wall${isLastWall(view.lastAction, 'h', idx) ? ' q-wall-last' : ''}`}
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.height}
                rx={0.06}
              />
            );
          })}
          {view.walls.vertical.map((idx) => {
            const { row, col } = wallAnchor(displayWall(idx, flip));
            const rect = wallRect('v', row, col);
            return (
              <rect
                key={`v-${idx}`}
                className={`q-wall${isLastWall(view.lastAction, 'v', idx) ? ' q-wall-last' : ''}`}
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.height}
                rx={0.06}
              />
            );
          })}
          {wallMode && hover !== null && (
            (() => {
              const { row, col } = wallAnchor(displayWall(hover, flip));
              const rect = wallRect(wallMode, row, col);
              return (
                <rect
                  className="q-wall-ghost"
                  x={rect.x}
                  y={rect.y}
                  width={rect.width}
                  height={rect.height}
                  rx={0.06}
                />
              );
            })()
          )}
        </svg>

        {wallMode &&
          anchors.map((idx) => {
            const actual = wallAnchor(idx);
            const shown = wallAnchor(displayWall(idx, flip));
            return (
              <button
                key={`anchor-${wallMode}-${idx}`}
                type="button"
                className="q-wall-anchor"
                style={{
                  left: `${((shown.col + 1) / SIZE) * 100}%`,
                  top: `${((shown.row + 1) / SIZE) * 100}%`,
                }}
                aria-label={`${wallMode === 'h' ? '横墙' : '竖墙'}，第 ${shown.row + 1} 行第 ${shown.col + 1} 列`}
                onPointerEnter={() => setHover(idx)}
                onPointerLeave={() => setHover((current) => (current === idx ? null : current))}
                onFocus={() => setHover(idx)}
                onBlur={() => setHover(null)}
                onClick={() => {
                  setHover(null);
                  onWall(wallMode, actual.row, actual.col);
                }}
              />
            );
          })}
      </div>
    </div>
  );
}
