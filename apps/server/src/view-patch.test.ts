import { describe, expect, it } from 'vitest';
import { applyViewPatch, diffView, jsonEqual, type ViewPatchOp } from '@bgx/protocol';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function makeView(log: string[]) {
  return {
    matchId: 'm1',
    gameId: 'seasons',
    seq: 10 + log.length,
    version: 10 + log.length,
    you: { userId: 'u1', seat: 0, spectator: false, team: null },
    players: [{ userId: 'u1', name: '甲' }, { userId: 'u2', name: '乙' }],
    game: {
      round: 1,
      current: 0,
      log: log.map((text, index) => ({ index, text, kind: 'info' })),
      hands: [[], []],
    },
  };
}

describe('view patch（B42 对局增量）', () => {
  it('只追加 log 时只新增一个 append 操作', () => {
    const prev = makeView(['a', 'b']);
    const next = makeView(['a', 'b', 'c', 'd']);
    const ops = diffView(prev, next);
    expect(ops.filter((op) => op.op === 'append')).toHaveLength(1);
    expect(ops.find((op) => op.op === 'append')).toEqual({
      op: 'append',
      path: ['game', 'log'],
      items: next.game.log.slice(2),
    });
    expect(ops).toContainEqual({ op: 'set', path: ['seq'], value: next.seq });
    expect(applyViewPatch(prev, ops)).toEqual(next);
  });

  it('数组变短时用 truncate；顺序变化时整体 set', () => {
    const base = { game: { log: ['a', 'b', 'c'] } };
    const shorter = { game: { log: ['a', 'b'] } };
    expect(diffView(base, shorter)).toEqual([
      { op: 'truncate', path: ['game', 'log'], len: 2 },
    ]);
    expect(applyViewPatch(base, diffView(base, shorter))).toEqual(shorter);

    const reordered = { game: { log: ['b', 'a', 'c'] } };
    const ops = diffView(base, reordered);
    expect(ops).toEqual([{ op: 'set', path: ['game', 'log'], value: reordered.game.log }]);
    expect(applyViewPatch(base, ops)).toEqual(reordered);
  });

  it('对象字段增删改与嵌套', () => {
    const prev = { a: 1, b: { c: 2, d: 3 }, gone: true };
    const next = { a: 1, b: { c: 5 }, added: { x: [1, 2] } };
    const ops = diffView(prev, next);
    expect(ops).toContainEqual({ op: 'set', path: ['b', 'c'], value: 5 });
    expect(ops).toContainEqual({ op: 'del', path: ['b', 'd'] });
    expect(ops).toContainEqual({ op: 'del', path: ['gone'] });
    expect(ops).toContainEqual({ op: 'set', path: ['added'], value: { x: [1, 2] } });
    expect(applyViewPatch(prev, ops)).toEqual(next);
  });

  it('不修改入参（copy-on-write）', () => {
    const prev = makeView(['a']);
    const snapshot = JSON.parse(JSON.stringify(prev)) as typeof prev;
    const next = makeView(['a', 'b']);
    const applied = applyViewPatch(prev, diffView(prev, next));
    expect(prev).toEqual(snapshot);
    expect(applied).toEqual(next);
    expect(applied).not.toBe(prev);
    expect(applied.game.log).not.toBe(prev.game.log);
  });

  it('空差异不产生操作；根替换可用 set [] 应用', () => {
    const view = makeView(['a']);
    expect(diffView(view, structuredClone(view))).toEqual([]);
    const ops: ViewPatchOp[] = [{ op: 'set', path: [], value: { x: 1 } }];
    expect(applyViewPatch(view, ops)).toEqual({ x: 1 });
  });

  it('随机 JSON 往返一致（1000 组）', () => {
    let seed = 0x5eed1234;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const pick = <T,>(items: T[]): T => items[Math.floor(rand() * items.length)] as T;
    const make = (depth: number): Json => {
      if (depth <= 0) return pick([null, true, false, 0, 1, -2, 3.5, 'a', 'bb', '']);
      const kind = Math.floor(rand() * 4);
      if (kind === 0) {
        const len = Math.floor(rand() * 4);
        return Array.from({ length: len }, () => make(depth - 1));
      }
      if (kind === 1) {
        const out: { [key: string]: Json } = {};
        const keys = ['a', 'b', 'c', 'd', 'e'];
        for (const key of keys) {
          if (rand() < 0.5) out[key] = make(depth - 1);
        }
        return out;
      }
      return make(0);
    };
    for (let i = 0; i < 1000; i += 1) {
      const prev = make(3);
      const next = make(3);
      const applied = applyViewPatch(prev, diffView(prev, next));
      expect(jsonEqual(applied, next), `case ${i}`).toBe(true);
      expect(jsonEqual(prev, prev)).toBe(true);
    }
  });
});
