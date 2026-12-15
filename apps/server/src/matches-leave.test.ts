import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  abortMatch,
  buildView,
  createMatch,
  getMatchRow,
  getSummary,
  joinMatch,
  leaveMatch,
  setReady,
  startMatch,
} from './matches.js';
import { getGame, registerGame } from './games/registry.js';
import { plugin } from '@bgx/seasons/server';

registerGame(plugin);

function room(host: ReturnType<typeof createUser>, guests: ReturnType<typeof createUser>[] = []) {
  const summary = createMatch('seasons', host, 'public', {});
  for (const guest of guests) {
    joinMatch(summary.id, guest);
    setReady(summary.id, guest, true);
  }
  return summary.id;
}

describe('leaveMatch（反馈 #44：退出房间）', () => {
  it('普通玩家退出后座位号重排，房主不变', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const c = createUser('丙');
    const id = room(host, [b, c]);

    expect(leaveMatch(id, b)).toEqual({ dissolved: false });

    const summary = getSummary(id)!;
    expect(summary.playerCount).toBe(2);
    expect(summary.hostId).toBe(host.id);
    expect(summary.players).toEqual([
      { seat: 0, userId: host.id, name: '房主' },
      { seat: 1, userId: c.id, name: '丙' },
    ]);
    expect(getMatchRow(id)!.status).toBe('waiting');
  });

  it('房主退出时房主转给最早入座的人', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const c = createUser('丙');
    const id = room(host, [b, c]);

    leaveMatch(id, host);

    const summary = getSummary(id)!;
    expect(summary.hostId).toBe(b.id);
    expect(summary.players.map((player) => player.seat)).toEqual([0, 1]);
    expect(summary.players[0]!.userId).toBe(b.id);
  });

  it('最后一人退出等于解散房间', () => {
    const host = createUser('房主');
    const id = room(host);

    expect(leaveMatch(id, host)).toEqual({ dissolved: true });

    const row = getMatchRow(id)!;
    expect(row.status).toBe('finished');
    expect(row.aborted).toBe(1);
    expect(getSummary(id)!.playerCount).toBe(0);
  });

  it('对局已开始就不能退出', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const id = room(host, [b]);
    expect(getGame('seasons').meta.minPlayers).toBe(2);

    startMatch(id, host);
    expect(() => leaveMatch(id, b)).toThrowError(/对局已经开始，不能退出房间/);
  });

  it('不在房间里的人不能退出', () => {
    const host = createUser('房主');
    const outsider = createUser('路人');
    const id = room(host);
    expect(() => leaveMatch(id, outsider)).toThrowError(/你不在这个房间里/);
  });
});

describe('abortMatch 在等待中即解散（反馈 #44：房主解散）', () => {
  it('房主可以解散还没开始的房间', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const id = room(host, [b]);

    const summary = abortMatch(id, host);

    expect(summary.status).toBe('finished');
    expect(getMatchRow(id)!.aborted).toBe(1);
  });

  it('解散后的等待房仍能为旁观者构建视图（status=finished，game=null）', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const id = room(host, [b]);

    abortMatch(id, host);

    const view = buildView(id, b.id);
    expect(view.status).toBe('finished');
    expect(view.aborted).toBe(true);
    expect(view.game).toBeNull();
    expect(view.startedAt).toBeNull();
    expect(view.you).toEqual({ userId: b.id, seat: 1, spectator: false, team: null });
  });

  it('非房主不能解散', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const id = room(host, [b]);
    expect(() => abortMatch(id, b)).toThrowError(/只有房主可以解散房间/);
  });
});
