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
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];

function wallAnchor(idx: number): { row: number; col: number } {
  return { row: Math.floor(idx / GRID), col: idx % GRID };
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

export function Board({ view, seat, playable, wallMode, onMove, onWall }: BoardProps) {
  const [hover, setHover] = useState<number | null>(null);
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
      <span className="q-goal-tag q-goal-tag-top">蓝方终点</span>
      <span className="q-goal-tag q-goal-tag-bottom">橙方终点</span>
      <div
        className={`q-board${wallMode ? ' q-board-wall-mode' : ''}`}
        role="grid"
        aria-label="步步为营棋盘"
      >
        {Array.from({ length: SIZE * SIZE }, (_, cell) => {
          const row = Math.floor(cell / SIZE);
          const col = cell % SIZE;
          const pawnSeat = view.pawns.findIndex((position) => position === cell);
          const isLegal = playable && !wallMode && legalMoves.has(cell);
          const classes = ['q-cell'];
          if (row === 0) classes.push('q-goal-blue');
          if (row === SIZE - 1) classes.push('q-goal-orange');
          if (isLegal) classes.push('q-legal');
          if (lastMoveCell === cell) classes.push('q-last');
          return (
            <button
              key={cell}
              type="button"
              role="gridcell"
              className={classes.join(' ')}
              aria-label={`${COLS[col]}${SIZE - row}${pawnSeat >= 0 ? `，${pawnSeat === 0 ? '蓝方' : '橙方'}棋子` : '，空'}${
                isLegal ? '，可以移动' : ''
              }`}
              disabled={!isLegal}
              onClick={() => onMove(cell)}
            >
              {pawnSeat >= 0 && (
                <span
                  className={`q-pawn q-pawn-${pawnSeat}`}
                  aria-hidden
                  title={pawnSeat === seat ? '你的棋子' : '对手棋子'}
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
            const { row, col } = wallAnchor(idx);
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
            const { row, col } = wallAnchor(idx);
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
              const { row, col } = wallAnchor(hover);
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
            const { row, col } = wallAnchor(idx);
            return (
              <button
                key={`anchor-${wallMode}-${idx}`}
                type="button"
                className="q-wall-anchor"
                style={{
                  left: `${((col + 1) / SIZE) * 100}%`,
                  top: `${((row + 1) / SIZE) * 100}%`,
                }}
                aria-label={`${wallMode === 'h' ? '横墙' : '竖墙'}，第 ${row + 1} 行第 ${col + 1} 列`}
                onPointerEnter={() => setHover(idx)}
                onPointerLeave={() => setHover((current) => (current === idx ? null : current))}
                onFocus={() => setHover(idx)}
                onBlur={() => setHover(null)}
                onClick={() => {
                  setHover(null);
                  onWall(wallMode, row, col);
                }}
              />
            );
          })}
      </div>
    </div>
  );
}
