import { describe, expect, it } from 'vitest';
import { createRng } from '../../random.js';
import {
  initialState,
  legalMoves,
  legalWalls,
  quoridor,
  wallIndex,
  type QuoridorState,
} from './engine.js';

const rng = createRng('quoridor-test');
const ctx = { now: 0, rng };

function withState(patch: Partial<QuoridorState>): QuoridorState {
  return { ...initialState(), ...patch };
}

describe('quoridor engine', () => {
  it('标准开局：蓝方在底部、橙方在顶部，蓝方先行', () => {
    const state = initialState();
    expect(state.pawns).toEqual([76, 4]);
    expect(state.turn).toBe(0);
    expect(state.wallsLeft).toEqual([10, 10]);
    expect(legalMoves(state).sort((a, b) => a - b)).toEqual([67, 75, 77]);
    expect(legalWalls(state).horizontal).toHaveLength(64);
    expect(legalWalls(state).vertical).toHaveLength(64);
  });

  it('移动后交换行动方；放墙扣墙并交换行动方', () => {
    const first = quoridor.reduce(initialState(), 0, { type: 'move', to: 67 }, ctx);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.state.turn).toBe(1);
    expect(first.state.moveCount).toBe(1);
    expect(first.events[0]).toMatchObject({ type: 'move', seat: 0, from: 76, to: 67 });

    const wall = quoridor.reduce(
      first.state,
      1,
      { type: 'wall', orientation: 'h', row: 4, col: 3 },
      ctx,
    );
    expect(wall.ok).toBe(true);
    if (!wall.ok) return;
    expect(wall.state.horizontal).toEqual([wallIndex(4, 3)]);
    expect(wall.state.wallsLeft).toEqual([10, 9]);
    expect(wall.state.turn).toBe(0);
    expect(wall.state.moveCount).toBe(2);
  });

  it('拒绝非本人回合、非法走法、非法墙', () => {
    const state = initialState();
    const wrongTurn = quoridor.reduce(state, 1, { type: 'move', to: 4 }, ctx);
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.code).toBe('not_your_turn');

    const illegalMove = quoridor.reduce(state, 0, { type: 'move', to: 0 }, ctx);
    expect(illegalMove.ok).toBe(false);
    if (!illegalMove.ok) expect(illegalMove.code).toBe('illegal_move');

    const placed = quoridor.reduce(
      state,
      0,
      { type: 'wall', orientation: 'h', row: 4, col: 3 },
      ctx,
    );
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const overlap = quoridor.reduce(
      placed.state,
      1,
      { type: 'wall', orientation: 'h', row: 4, col: 4 },
      ctx,
    );
    expect(overlap.ok).toBe(false);
    if (!overlap.ok) expect(overlap.code).toBe('illegal_wall');
  });

  it('墙不能重叠或十字交叉', () => {
    const state = withState({
      horizontal: [wallIndex(3, 3)],
      wallsLeft: [9, 10],
      turn: 1,
    });
    for (const [orientation, row, col] of [
      ['h', 3, 2],
      ['h', 3, 4],
      ['v', 3, 3],
    ] as const) {
      const result = quoridor.reduce(state, 1, { type: 'wall', orientation, row, col }, ctx);
      expect(result.ok).toBe(false);
    }
  });

  it('不能放一堵把任意一方完全堵死的墙', () => {
    // 来自合法随机对局的中盘局面：第 0 行第 2 列这一横墙会封死蓝方的全部路径。
    const state = withState({
      horizontal: [3, 23, 25, 35, 44, 54, 58, 60],
      vertical: [12, 16, 29, 40],
      wallsLeft: [6, 8],
      turn: 1,
    });
    expect(legalWalls(state).horizontal).not.toContain(wallIndex(0, 2));
    const blocked = quoridor.reduce(
      state,
      1,
      { type: 'wall', orientation: 'h', row: 0, col: 2 },
      ctx,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('illegal_wall');
  });

  it('相邻对手身后可走时直跳；被堵时可斜跳', () => {
    const straight = withState({ pawns: [49, 40], turn: 0 });
    expect(legalMoves(straight)).toContain(31);

    const blocked = withState({
      pawns: [49, 40],
      horizontal: [wallIndex(3, 4)],
      wallsLeft: [9, 10],
      turn: 0,
    });
    expect(legalMoves(blocked)).not.toContain(31);
    expect(legalMoves(blocked)).toEqual(expect.arrayContaining([39, 41]));
  });

  it('走到对面底线即终局并判该座位获胜', () => {
    const state = withState({ pawns: [13, 40], turn: 0 });
    const result = quoridor.reduce(state, 0, { type: 'move', to: 4 }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.finished).toBe(true);
    expect(result.state.winner).toBe(0);
    expect(quoridor.turn(result.state)).toBeNull();
    expect(quoridor.rankings(result.state)).toEqual([
      { seat: 0, rank: 1 },
      { seat: 1, rank: 2 },
    ]);
    expect(result.events.map((event) => event.type)).toEqual(['move', 'game_over']);

    const after = quoridor.reduce(result.state, 1, { type: 'move', to: 76 }, ctx);
    expect(after.ok).toBe(false);
  });

  it('认输直接结束，对方获胜', () => {
    const result = quoridor.reduce(initialState(), 1, { type: 'resign' }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.finished).toBe(true);
    expect(result.state.winner).toBe(0);
    expect(quoridor.resignable(result.state, 0)).toBe(false);
  });

  it('随机对局必然在有限步内结束', () => {
    let state = initialState();
    let steps = 0;
    while (!state.finished && steps < 600) {
      const seat = state.turn;
      const walls = legalWalls(state);
      const wallChoices = [
        ...walls.horizontal.map((idx) => ({ orientation: 'h' as const, idx })),
        ...walls.vertical.map((idx) => ({ orientation: 'v' as const, idx })),
      ];
      const moves = legalMoves(state);
      // 30% 放墙，其余走最短方向；用固定序列保证可复现。
      if (wallChoices.length > 0 && (steps * 37 + seat * 11) % 10 < 3) {
        const pick = wallChoices[(steps * 13 + 5) % wallChoices.length];
        const result = quoridor.reduce(
          state,
          seat,
          {
            type: 'wall',
            orientation: pick.orientation,
            row: Math.floor(pick.idx / 8),
            col: pick.idx % 8,
          },
          ctx,
        );
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        state = result.state;
      } else {
        const goal = seat === 0 ? 0 : 8;
        const sorted = [...moves].sort((a, b) => {
          const da = Math.abs(Math.floor(a / 9) - goal);
          const db = Math.abs(Math.floor(b / 9) - goal);
          return da - db;
        });
        const to = sorted[0];
        const result = quoridor.reduce(state, seat, { type: 'move', to }, ctx);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        state = result.state;
      }
      steps += 1;
    }
    expect(state.finished).toBe(true);
    expect(steps).toBeLessThan(600);
  });
});
