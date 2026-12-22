import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  addLiveSocket,
  applyAction,
  bus,
  createMatch,
  joinMatch,
  rematch,
  removeLiveSocket,
  resetLiveSockets,
  setReady,
  startMatch,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin as reversiPlugin } from './games/reversi/index.js';

registerGame(reversiPlugin);

/** 记录大厅轻信号次数；每个用例自己回收监听器，避免跨用例串数。 */
function watchLobby() {
  let count = 0;
  const listener = () => {
    count += 1;
  };
  bus.on('lobby', listener);
  return {
    get count() {
      return count;
    },
    stop: () => bus.off('lobby', listener),
  };
}

describe('大厅 push 轻信号（lobby event）', () => {
  const stops: Array<() => void> = [];
  afterEach(() => {
    for (const stop of stops.splice(0)) stop();
    resetLiveSockets();
  });

  it('建房/入座/开局/退出座位都发 lobby 信号', () => {
    const watch = watchLobby();
    stops.push(watch.stop);
    const host = createUser('大厅甲');
    const guest = createUser('大厅乙');

    const match = createMatch('reversi', host, 'public', {});
    expect(watch.count).toBe(1);
    joinMatch(match.id, guest);
    expect(watch.count).toBe(2);
    setReady(match.id, guest, true);
    expect(watch.count).toBe(3);
    startMatch(match.id, host);
    expect(watch.count).toBe(4);

    addLiveSocket(match.id);
    expect(watch.count).toBe(5);
    removeLiveSocket(match.id);
    expect(watch.count).toBe(6);
  });

  it('对局每步动作不刷大厅，只有终局和重开才再发信号', () => {
    const watch = watchLobby();
    stops.push(watch.stop);
    const host = createUser('大厅丙');
    const guest = createUser('大厅丁');
    const match = createMatch('reversi', host, 'public', {});
    joinMatch(match.id, guest);
    setReady(match.id, guest, true);
    startMatch(match.id, host);
    const beforeMoves = watch.count;

    // cell 19 是黑棋（先手）合法开局点；只落一子远没结束。
    applyAction(match.id, host, { type: 'move', cell: 19 }, 'lobby-move-1');
    expect(watch.count).toBe(beforeMoves);

    applyAction(match.id, guest, { type: 'resign' }, 'lobby-resign-1');
    expect(watch.count).toBe(beforeMoves + 1);

    rematch(match.id, host);
    expect(watch.count).toBe(beforeMoves + 2);
  });
});
