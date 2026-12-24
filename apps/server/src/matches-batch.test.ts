import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser, db } from './db.js';
import {
  abortMatch,
  applyAction,
  backfillWinners,
  buildView,
  buildViews,
  createMatch,
  getMatchRow,
  joinMatch,
  listMatches,
  setReady,
  startMatch,
} from './matches.js';
import { getPlayerProfile } from './profiles.js';
import { registerGame } from './games/registry.js';
import { plugin as reversiPlugin } from './games/reversi/index.js';

registerGame(reversiPlugin);

function resignMatch() {
  const host = createUser('房主');
  const guest = createUser('客人');
  const match = createMatch('reversi', host, 'public', {});
  joinMatch(match.id, guest);
  setReady(match.id, guest, true);
  startMatch(match.id, host);
  applyAction(match.id, host, { type: 'resign' }, 'resign-1');
  return { host, guest, match };
}

describe('批量视图与主页查询', () => {
  it('buildViews 与逐个 buildView 的结果一致，并按用户区分 isYou/you', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const watcher = createUser('旁观');
    const match = createMatch('reversi', host, 'public', {});
    joinMatch(match.id, guest);
    setReady(match.id, guest, true);
    startMatch(match.id, host);

    const views = buildViews(match.id, [host.id, guest.id, watcher.id, host.id]);
    expect(views.size).toBe(3);
    for (const userId of [host.id, guest.id, watcher.id]) {
      expect(views.get(userId)).toEqual(buildView(match.id, userId));
    }
    expect(views.get(host.id)!.players.filter((player) => player.isYou)).toHaveLength(1);
    expect(views.get(watcher.id)!.you.spectator).toBe(true);
  });

  it('大厅一次查完座位，仍只返回最近 60 间公开房', () => {
    const host = createUser('房主');
    for (let i = 0; i < 61; i += 1) createMatch('reversi', host, 'public', {});
    const list = listMatches('all');
    expect(list).toHaveLength(60);
    expect(list.every((item) => item.playerCount === 1)).toBe(true);
    expect(list.every((item) => item.hostName === '房主')).toBe(true);
  });

  it('认输结束时把 winner_seat 落库，主页优先读列而不是解析 state', () => {
    const { host, match } = resignMatch();
    const row = getMatchRow(match.id)!;
    expect(row.status).toBe('finished');
    expect(row.winner_seat).toBe(1);

    const profile = getPlayerProfile(host.id, host.id);
    const item = profile.matches.find((entry) => entry.matchId === match.id)!;
    expect(item.winner).toBe(1);
    expect(item.result).toBe('loss');
    // 测试用的 reversi 插件未声明 replay，即使正常结束也不开放回放。
    expect(item.replay).toBe(false);

    // 故意写反，确认主页以列为准；清空后回退解析 state，结果仍一致。
    db.prepare('UPDATE matches SET winner_seat = 0 WHERE id = ?').run(match.id);
    expect(getPlayerProfile(host.id, host.id).matches[0]!.result).toBe('win');
    db.prepare('UPDATE matches SET winner_seat = NULL, winner_known = 0 WHERE id = ?').run(match.id);
    expect(getPlayerProfile(host.id, host.id).matches[0]!.result).toBe('loss');
  });

  it('backfillWinners 只补非空 winner，平局保持 NULL', () => {
    const { match } = resignMatch();
    // 测试共用一个内存库：先把其他已结束局填上，确保待补的只有本局。
    db.prepare("UPDATE matches SET winner_seat = 0, winner_known = 1 WHERE status = 'finished'").run();
    db.prepare('UPDATE matches SET winner_seat = NULL, winner_known = 0 WHERE id = ?').run(match.id);
    expect(backfillWinners()).toBe(1);
    expect(getMatchRow(match.id)!.winner_seat).toBe(1);
    // 已补齐后再次执行不会重复写。
    expect(backfillWinners()).toBe(0);
  });

  it('中止对局在主页标记 aborted，不算胜/负/和（反馈 #132）', () => {
    const host = createUser('房主');
    const guest = createUser('客人');
    const match = createMatch('reversi', host, 'public', {});
    joinMatch(match.id, guest);
    setReady(match.id, guest, true);
    startMatch(match.id, host);

    abortMatch(match.id, host);

    for (const user of [host, guest]) {
      const profile = getPlayerProfile(user.id, user.id);
      const item = profile.matches.find((entry) => entry.matchId === match.id)!;
      expect(item.status).toBe('finished');
      expect(item.aborted).toBe(true);
      expect(item.result).toBe('aborted');
      // 中止局没有赢家，不能回退解析棋盘猜一个。
      expect(item.winner).toBeNull();
      expect(item.ratingDelta).toBeNull();
      expect(profile.stats).toMatchObject({
        total: 1,
        wins: 0,
        losses: 0,
        draws: 0,
        solo: 0,
        aborted: 1,
        active: 0,
      });
    }
  });
});
