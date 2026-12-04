import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser, db } from './db.js';
import {
  addLiveSocket,
  createMatch,
  LIST_GRACE_MS,
  listMatches,
  removeLiveSocket,
  resetLiveSockets,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin } from './games/yatzy/index.js';

registerGame(plugin);

const ageMatch = (matchId: string, ageMs: number) => {
  db.prepare('UPDATE matches SET created_at = ? WHERE id = ?').run(Date.now() - ageMs, matchId);
};

const inLobby = (matchId: string) => listMatches('all').some((match) => match.id === matchId);

describe('大厅：只在有人连着时展示进行中的房', () => {
  afterEach(() => resetLiveSockets());

  it('刚建的公开房在宽限期内一直可见', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    expect(inLobby(match.id)).toBe(true);
  });

  it('超过宽限期且无人连接时从大厅隐藏，有人连上又出现，人走后再次隐藏', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    ageMatch(match.id, LIST_GRACE_MS + 60_000);

    expect(inLobby(match.id)).toBe(false);

    addLiveSocket(match.id);
    expect(inLobby(match.id)).toBe(true);

    removeLiveSocket(match.id);
    expect(inLobby(match.id)).toBe(false);
  });

  it('隐藏的房间仍能按 id 打开，不会被删', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    ageMatch(match.id, LIST_GRACE_MS + 60_000);
    expect(inLobby(match.id)).toBe(false);
    const row = db.prepare('SELECT id, status FROM matches WHERE id = ?').get(match.id) as
      | { id: string; status: string }
      | undefined;
    expect(row?.status).toBe('waiting');
  });

  it('私密房无论有没有连接都不进大厅', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'private', {});
    addLiveSocket(match.id);
    expect(inLobby(match.id)).toBe(false);
  });
});
