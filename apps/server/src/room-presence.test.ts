import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  bus,
  buildView,
  createMatch,
  joinMatch,
  notifyPresenceChanged,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin as reversiPlugin } from './games/reversi/index.js';
import {
  addRoomSocket,
  isUserInRoom,
  removeRoomSocket,
  resetPresence,
} from './presence.js';

registerGame(reversiPlugin);

function room() {
  const host = createUser('房主');
  const guest = createUser('客人');
  const match = createMatch('reversi', host, 'public', {});
  joinMatch(match.id, guest);
  return { host, guest, id: match.id };
}

describe('B50 房间在场状态', () => {
  beforeEach(() => {
    resetPresence();
  });

  it('按房间 socket 标记玩家在线：重复连接计数，全部断开才离线', () => {
    const { host, guest, id } = room();
    const onlineOf = (viewerId: string, userId: string) =>
      buildView(id, viewerId).players.find((player) => player.userId === userId)?.online;

    expect(onlineOf(host.id, host.id)).toBe(false);
    expect(onlineOf(host.id, guest.id)).toBe(false);

    addRoomSocket(id, host.id);
    addRoomSocket(id, host.id);
    expect(onlineOf(host.id, host.id)).toBe(true);
    expect(onlineOf(host.id, guest.id)).toBe(false);
    // 旁观者也能看到同一个在场状态
    expect(onlineOf('watcher', host.id)).toBe(true);

    removeRoomSocket(id, host.id);
    expect(isUserInRoom(id, host.id)).toBe(true);
    removeRoomSocket(id, host.id);
    expect(isUserInRoom(id, host.id)).toBe(false);
    expect(onlineOf(host.id, host.id)).toBe(false);
  });

  it('别的房间的连接不算这个房间在线', () => {
    const { host, id } = room();
    addRoomSocket('another-room', host.id);
    expect(buildView(id, host.id).players.find((p) => p.userId === host.id)?.online).toBe(false);
    expect(isUserInRoom(id, host.id)).toBe(false);
  });

  it('notifyPresenceChanged 广播空事件 update，不推进 seq/version；未知房间不广播', () => {
    const { id } = room();
    const events: unknown[] = [];
    const listener = (payload: unknown) => events.push(payload);
    bus.on('update', listener);
    try {
      const before = buildView(id, 'watcher');
      notifyPresenceChanged(id);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ matchId: id, events: [] });
      const after = buildView(id, 'watcher');
      expect(after.seq).toBe(before.seq);
      expect(after.version).toBe(before.version);

      notifyPresenceChanged('missing-room');
      expect(events).toHaveLength(1);
    } finally {
      bus.off('update', listener);
    }
  });
});
