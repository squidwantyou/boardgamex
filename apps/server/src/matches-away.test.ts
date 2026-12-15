import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  addChat,
  applyAction,
  buildView,
  createMatch,
  getMatchRow,
  joinMatch,
  listSeats,
  setAway,
  setReady,
  startMatch,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin as reversiPlugin } from './games/reversi/index.js';

registerGame(reversiPlugin);

function room(host: ReturnType<typeof createUser>, guest: ReturnType<typeof createUser>) {
  const match = createMatch('reversi', host, 'public', {});
  joinMatch(match.id, guest);
  setReady(match.id, guest, true);
  return match.id;
}

function awayOf(id: string, userId: string): boolean | undefined {
  return buildView(id, userId).players.find((player) => player.isYou)?.away;
}

describe('暂离（反馈 #87）', () => {
  it('默认不标暂离；标记后本人和同桌都能看到，且不推进 seq', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room(host, guest);

    expect(awayOf(id, host.id)).toBeUndefined();
    expect(listSeats(id)[0]!.away).toBe(false);

    const seqBefore = getMatchRow(id)!.seq;
    expect(setAway(id, host, true).playerCount).toBe(2);

    expect(getMatchRow(id)!.seq).toBe(seqBefore);
    expect(awayOf(id, host.id)).toBe(true);
    expect(buildView(id, guest.id).players.find((player) => player.seat === 0)?.away).toBe(true);
    expect(buildView(id, host.id).players.find((player) => player.seat === 1)?.away).toBeUndefined();
  });

  it('只有坐着的玩家能标记；重复设置幂等；终局不能改', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const watcher = createUser('旁观');
    const id = room(host, guest);

    expect(() => setAway(id, watcher, true)).toThrowError(/不是这局的玩家/);
    expect(setAway(id, host, true).playerCount).toBe(2);
    expect(setAway(id, host, true).playerCount).toBe(2);
    expect(awayOf(id, host.id)).toBe(true);

    startMatch(id, host);
    applyAction(id, guest, { type: 'resign' }, 'away-resign');
    expect(() => setAway(id, host, true)).toThrowError(/这局已经结束了/);
  });

  it('玩家做了任意一步就自动回来，广播的视图里已清除', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room(host, guest);
    startMatch(id, host);

    setAway(id, host, true);
    expect(awayOf(id, host.id)).toBe(true);

    // 黑白棋第一步：黑棋落在 c4（cell 19）。
    applyAction(id, host, { type: 'move', cell: 19 }, 'away-move-1');

    expect(awayOf(id, host.id)).toBeUndefined();
    expect(buildView(id, guest.id).players.find((player) => player.seat === 0)?.away).toBeUndefined();
  });

  it('发一条聊天也算回到房间', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room(host, guest);

    setAway(id, host, true);
    addChat(id, host, '我回来了');

    expect(awayOf(id, host.id)).toBeUndefined();
    expect(listSeats(id)[0]!.away).toBe(false);
  });
});
