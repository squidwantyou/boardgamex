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
  joinMatch,
  LIST_GRACE_MS,
  listMatches,
  removeLiveSocket,
  resetLiveSockets,
  startMatch,
  WAITING_IDLE_MS,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin } from './games/yatzy/index.js';

registerGame(plugin);

/** 把一局的所有活动时间（建房/开局/入座/事件/聊天）一起拨回 ageMs 前。 */
const ageMatch = (matchId: string, ageMs: number) => {
  const at = Date.now() - ageMs;
  db.prepare(
    `UPDATE matches
        SET created_at = ?,
            started_at = CASE WHEN started_at IS NULL THEN NULL ELSE ? END
      WHERE id = ?`,
  ).run(at, at, matchId);
  db.prepare('UPDATE match_seats SET joined_at = ? WHERE match_id = ?').run(at, matchId);
  db.prepare('UPDATE match_events SET created_at = ? WHERE match_id = ?').run(at, matchId);
  db.prepare('UPDATE chat_messages SET created_at = ? WHERE match_id = ?').run(at, matchId);
};

const inLobby = (matchId: string) => listMatches('all').some((match) => match.id === matchId);

describe('大厅：只在有人连着时展示进行中的房', () => {
  afterEach(() => resetLiveSockets());

  it('刚建的公开房在宽限期内一直可见', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    expect(inLobby(match.id)).toBe(true);
  });

  it('等待房闲置超过等待时长且无人连接时从大厅隐藏，有人连上又出现，人走后再次隐藏', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    ageMatch(match.id, WAITING_IDLE_MS + 60_000);

    expect(inLobby(match.id)).toBe(false);

    addLiveSocket(match.id);
    expect(inLobby(match.id)).toBe(true);

    removeLiveSocket(match.id);
    expect(inLobby(match.id)).toBe(false);
  });

  it('隐藏的房间仍能按 id 打开，不会被删', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    ageMatch(match.id, WAITING_IDLE_MS + 60_000);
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

  it('等待房闲置 10 分钟仍在列表（反馈 #145：房主走回大厅后房间看不见了）', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    ageMatch(match.id, 10 * 60_000);
    expect(inLobby(match.id)).toBe(true);
  });

  it('新的入座活动让等待房重新回到大厅', () => {
    const host = createUser('房主');
    const other = createUser('新来的');
    const match = createMatch('yatzy', host, 'public', {});
    ageMatch(match.id, WAITING_IDLE_MS + 60_000);
    expect(inLobby(match.id)).toBe(false);

    joinMatch(match.id, other);
    expect(inLobby(match.id)).toBe(true);
  });

  it('进行中的房按最近活动计算：闲置超过 5 分钟无人连接才隐藏，有人连上又能看见', () => {
    const host = createUser('房主');
    const match = createMatch('yatzy', host, 'public', {});
    startMatch(match.id, host);

    ageMatch(match.id, LIST_GRACE_MS - 30_000);
    expect(inLobby(match.id)).toBe(true);

    ageMatch(match.id, LIST_GRACE_MS + 60_000);
    expect(inLobby(match.id)).toBe(false);

    addLiveSocket(match.id);
    expect(inLobby(match.id)).toBe(true);
  });
});
