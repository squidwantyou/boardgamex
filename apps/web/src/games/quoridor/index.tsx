import { useEffect, useState } from 'react';
import type { GameEvent } from '@bgx/protocol';
import {
  quoridorCatalog,
  type QuoridorAction,
  type QuoridorGameView,
} from '@bgx/protocol/games/quoridor';
import { Board } from './Board';
import type { GamePanelProps, GameUiPlugin } from '../types';
import './styles.css';

const SEAT_NAMES = ['蓝方', '橙方'] as const;

function nameOf(view: GamePanelProps<QuoridorGameView>['view'], seat: number): string {
  return view.players.find((player) => player.seat === seat)?.name ?? SEAT_NAMES[seat] ?? `座位 ${seat + 1}`;
}

function Panel({ view, mySeat, disabled, onAction }: GamePanelProps<QuoridorGameView>) {
  const game = view.game;
  const myTurn =
    view.status === 'active' &&
    mySeat !== null &&
    view.currentSeat === mySeat &&
    !game.finished;
  const [wallMode, setWallMode] = useState<'h' | 'v' | null>(null);

  // 每次行动后都收起放墙模式，避免下一回合误触。
  useEffect(() => {
    setWallMode(null);
  }, [game.moveCount, view.status]);

  const send = (action: QuoridorAction) => {
    if (!disabled) onAction(action);
  };

  const playMove = (cell: number) => {
    if (!myTurn || disabled || !game.legalMoves.includes(cell)) return;
    setWallMode(null);
    send({ type: 'move', to: cell });
  };

  const playWall = (orientation: 'h' | 'v', row: number, col: number) => {
    if (!myTurn || disabled) return;
    const legal =
      orientation === 'h' ? game.legalWalls.horizontal : game.legalWalls.vertical;
    if (!legal.includes(row * 8 + col)) return;
    setWallMode(null);
    send({ type: 'wall', orientation, row, col });
  };

  const toggleWall = (orientation: 'h' | 'v') => {
    if (!myTurn || disabled || game.wallsLeft[mySeat ?? 0] <= 0) return;
    setWallMode((current) => (current === orientation ? null : orientation));
  };

  const hint = game.finished
    ? '本局已结束'
    : mySeat === null
      ? '观战中：棋盘与放墙会实时同步'
      : myTurn
        ? wallMode
          ? '点棋盘上的小圆点放墙；再点一次上方按钮取消'
          : '点棋子周围的高亮格移动，或选择一种墙'
        : `等待${nameOf(view, view.currentSeat ?? 0)}行动`;

  return (
    <>
      <div className="q-scoreboard" aria-label="双方剩余墙数">
        {[0, 1].map((seat) => (
          <div
            key={seat}
            className={`q-score${!game.finished && game.turn === seat ? ' q-score-active' : ''}`}
          >
            <span className={`q-token q-token-${seat}`} aria-hidden />
            <span className="q-score-name">
              {nameOf(view, seat)}
              {mySeat === seat && <small>你</small>}
            </span>
            <span className="q-score-walls">
              墙 <strong>{game.wallsLeft[seat]}</strong>
            </span>
          </div>
        ))}
      </div>

      <Board
        view={game}
        seat={mySeat ?? -1}
        playable={myTurn && !disabled}
        wallMode={wallMode}
        onMove={playMove}
        onWall={playWall}
      />

      <div className="q-controls">
        <div className="q-turn">
          <span className={`q-turn-dot q-token-${game.turn}`} aria-hidden />
          <strong>{game.finished ? '对局结束' : `${nameOf(view, game.turn)}行动`}</strong>
          <span className="q-move-count">第 {game.moveCount + 1} 手</span>
        </div>
        <div className="q-wall-buttons" role="group" aria-label="选择要放置的墙">
          <button
            type="button"
            className={`q-wall-button${wallMode === 'h' ? ' q-wall-button-active' : ''}`}
            disabled={!myTurn || disabled || (mySeat !== null && game.wallsLeft[mySeat] <= 0)}
            aria-pressed={wallMode === 'h'}
            onClick={() => toggleWall('h')}
          >
            <span className="q-wall-icon q-wall-icon-h" aria-hidden />
            横墙
          </button>
          <button
            type="button"
            className={`q-wall-button${wallMode === 'v' ? ' q-wall-button-active' : ''}`}
            disabled={!myTurn || disabled || (mySeat !== null && game.wallsLeft[mySeat] <= 0)}
            aria-pressed={wallMode === 'v'}
            onClick={() => toggleWall('v')}
          >
            <span className="q-wall-icon q-wall-icon-v" aria-hidden />
            竖墙
          </button>
        </div>
      </div>
      <p className="q-hint">{hint}</p>
    </>
  );
}

export const plugin: GameUiPlugin<QuoridorGameView> = {
  meta: {
    ...quoridorCatalog,
    title: quoridorCatalog.name,
    icon: '🧱',
    seats: ['蓝', '橙'],
  },
  Panel,
  headline(view, mySeat) {
    const game = view.game;
    const winner = view.winner ?? game.winner;
    if (view.status === 'finished' || game.finished) {
      if (winner === null) return '平局';
      if (mySeat === winner) return '你赢了';
      const winnerName = view.players.find((player) => player.seat === winner)?.name;
      return mySeat === null ? `${winnerName ?? '对手'}获胜` : '这局输了';
    }
    if (mySeat === null) return '观战中';
    if (view.status !== 'active' || view.currentSeat !== mySeat) {
      return `等待${nameOf(view, view.currentSeat ?? 0)}走`;
    }
    return game.wallsLeft[mySeat] > 0 ? '轮到你走或放墙' : '轮到你走';
  },
  statusLine(view) {
    const game = view.game;
    if (view.status === 'finished') return '本局已结束';
    const seat = view.currentSeat ?? game.turn;
    return `第 ${game.moveCount + 1} 手 · ${nameOf(view, seat)}行动 · 蓝方剩 ${game.wallsLeft[0]} 墙 / 橙方剩 ${game.wallsLeft[1]} 墙`;
  },
  playerBadge(view, seat) {
    const game = view.game;
    if (game.finished) return (view.winner ?? game.winner) === seat ? '胜' : null;
    if (view.currentSeat === seat) return '行动中';
    return `剩 ${game.wallsLeft[seat]} 墙`;
  },
  spectatorNote() {
    return '你正在观战：双方棋子、墙和剩余墙数都可见。';
  },
  eventMessage(event: GameEvent) {
    if (event.type === 'player_joined') return { text: '新玩家已入座，等待房主开始' };
    if (event.type === 'match_started') return { text: '对局开始，蓝方先行', tone: 'success' };
    if (event.type === 'options_changed') return { text: '房主更新了开局设置' };
    if (event.type === 'move') return { text: '棋子移动' };
    if (event.type === 'wall') {
      const side = event.seat === 0 ? '蓝方' : '橙方';
      return { text: `${side}放下一堵墙` };
    }
    if (event.type === 'resign') return { text: '一方认输' };
    if (event.type === 'game_over') return { text: '对局结束', tone: 'success' };
    return null;
  },
};
