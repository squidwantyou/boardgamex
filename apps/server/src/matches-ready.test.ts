import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  buildView,
  createMatch,
  getMatchRow,
  joinMatch,
  kickSeat,
  listSeats,
  setExpectedPlayers,
  setReady,
  startMatch,
  updateMatchOptions,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin as reversiPlugin } from './games/reversi/index.js';
import { plugin as yatzyPlugin } from './games/yatzy/index.js';

registerGame(reversiPlugin);
registerGame(yatzyPlugin);

function room(
  gameId: string,
  host: ReturnType<typeof createUser>,
  guests: ReturnType<typeof createUser>[] = [],
) {
  const summary = createMatch(gameId, host, 'public', {});
  for (const guest of guests) joinMatch(summary.id, guest);
  return summary.id;
}

describe('等待页「准备」与房主踢人（反馈 #135）', () => {
  it('默认未准备；准备后同桌视图可见，且不推进 seq', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room('reversi', host, [guest]);

    expect(listSeats(id).map((seat) => seat.ready)).toEqual([false, false]);
    const seqBefore = getMatchRow(id)!.seq;
    setReady(id, guest, true);

    expect(getMatchRow(id)!.seq).toBe(seqBefore);
    expect(buildView(id, host.id).players.find((p) => p.seat === 1)?.ready).toBe(true);
    expect(buildView(id, host.id).players.find((p) => p.seat === 0)?.ready).toBeUndefined();
    expect(buildView(id, guest.id).players.find((p) => p.isYou)?.ready).toBe(true);

    setReady(id, guest, true);
    expect(listSeats(id).filter((seat) => seat.ready).length).toBe(1);
    setReady(id, guest, false);
    expect(listSeats(id)[1]!.ready).toBe(false);
  });

  it('只有坐着的玩家能准备；对局开始后准备与踢人都被锁定', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const watcher = createUser('旁观');
    const id = room('reversi', host, [guest]);

    expect(() => setReady(id, watcher, true)).toThrowError(/不是这局的玩家/);
    setReady(id, guest, true);
    startMatch(id, host);

    expect(() => setReady(id, guest, false)).toThrowError(/准备状态已锁定/);
    expect(() => kickSeat(id, host, guest.id)).toThrowError(/对局已经开始/);
  });

  it('非房主玩家全部准备后才允许开局（房主点开始即视为自己已准备）', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room('reversi', host, [guest]);

    expect(() => startMatch(id, host)).toThrowError(/还有 1 名玩家未准备/);
    setReady(id, guest, true);
    expect(startMatch(id, host).status).toBe('active');
  });

  it('只有房主的单人房不需要准备也能开局', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    expect(startMatch(match.id, host).status).toBe('active');
  });

  it('修改选项或本局人数会重置已准备状态', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room('reversi', host, [guest]);
    setReady(id, guest, true);
    updateMatchOptions(id, host, {});
    expect(listSeats(id)[1]!.ready).toBe(false);

    const yatzyId = room('yatzy', host, [guest]);
    setReady(yatzyId, guest, true);
    setExpectedPlayers(yatzyId, host, 2);
    expect(listSeats(yatzyId)[1]!.ready).toBe(false);
  });

  it('房主可以移出玩家：座位重排、准备保留，被移出者不能再入座', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const c = createUser('丙');
    const id = room('yatzy', host, [b, c]);

    setReady(id, c, true);
    expect(() => kickSeat(id, b, c.id)).toThrowError(/只有房主/);
    expect(() => kickSeat(id, host, host.id)).toThrowError(/房主不能移出自己/);
    expect(() => kickSeat(id, host, 'nobody')).toThrowError(/不在这个房间里/);

    kickSeat(id, host, b.id);
    const seats = listSeats(id);
    expect(seats.map((seat) => seat.user_id)).toEqual([host.id, c.id]);
    expect(seats.map((seat) => seat.seat)).toEqual([0, 1]);
    expect(seats[1]!.ready).toBe(true);

    expect(() => joinMatch(id, b)).toThrowError(/已被房主移出/);
    expect(() => setReady(id, b, true)).toThrowError(/不是这局的玩家/);
    expect(getMatchRow(id)!.status).toBe('waiting');
  });
});
