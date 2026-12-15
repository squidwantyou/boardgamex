import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser, db } from './db.js';
import {
  buildView,
  createMatch,
  getMatchRow,
  getSummary,
  joinMatch,
  listMatches,
  setExpectedPlayers,
  setReady,
  startMatch,
} from './matches.js';
import { registerGame } from './games/registry.js';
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

describe('expected players（反馈 #134：等待房本局人数）', () => {
  it('新建房间默认等于 minPlayers，视图/摘要都带该字段', () => {
    const host = createUser('房主');
    const id = room(host);

    expect(getMatchRow(id)!.expected_players).toBe(2);
    expect(getSummary(id)!.expectedPlayers).toBe(2);
    expect(buildView(id, host.id).expectedPlayers).toBe(2);
    expect(listMatches('waiting').find((item) => item.id === id)!.expectedPlayers).toBe(2);
  });

  it('房主设成 4 人后，2 人不能开局；满 4 人才能开', () => {
    const host = createUser('房主');
    const b = createUser('乙');
    const c = createUser('丙');
    const d = createUser('丁');
    const id = room(host, [b]);

    expect(setExpectedPlayers(id, host, 4).expectedPlayers).toBe(4);

    try {
      startMatch(id, host);
      throw new Error('应当拒绝不足人数开局');
    } catch (error) {
      expect((error as { code?: string }).code).toBe('expected_not_reached');
      expect((error as Error).message).toContain('本局设置为 4 人');
    }

    joinMatch(id, c);
    joinMatch(id, d);
    setReady(id, b, true);
    setReady(id, c, true);
    setReady(id, d, true);
    const started = startMatch(id, host);
    expect(started.status).toBe('active');
    expect(started.playerCount).toBe(4);
    expect(started.expectedPlayers).toBe(4);
  });

  it('非房主、越界人数、开局后改人数都被拒绝', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room(host, [guest]);

    expect(() => setExpectedPlayers(id, guest, 3)).toThrowError(/只有房主/);
    expect(() => setExpectedPlayers(id, host, 1)).toThrowError(/本局人数需在 2–4 人之间/);
    expect(() => setExpectedPlayers(id, host, 5)).toThrowError(/本局人数需在 2–4 人之间/);

    startMatch(id, host);
    expect(() => setExpectedPlayers(id, host, 3)).toThrowError(/已锁定/);
  });

  it('老房间 expected_players 为 NULL 时回落 minPlayers', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const id = room(host, [guest]);
    db.prepare('UPDATE matches SET expected_players = NULL WHERE id = ?').run(id);

    expect(getMatchRow(id)!.expected_players).toBeNull();
    expect(getSummary(id)!.expectedPlayers).toBe(2);
    expect(buildView(id, host.id).expectedPlayers).toBe(2);
    // 旧行也仍然可以按 minPlayers 开局
    expect(startMatch(id, host).status).toBe('active');
  });
});
