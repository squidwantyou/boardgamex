import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  applyAction,
  buildView,
  bus,
  createMatch,
  getMatchRow,
  joinMatch,
  listMatches,
  listMatchesForUser,
  setReady,
  startMatch,
} from './matches.js';
import { registerGame } from './games/registry.js';
import { plugin as reversiPlugin } from './games/reversi/index.js';

registerGame(reversiPlugin);

/** 两位真人的黑白棋，已开局（黑先，座位 0 = 房主）。 */
function startedRoom() {
  const host = createUser('房主');
  const guest = createUser('客人');
  const match = createMatch('reversi', host, 'public', {});
  joinMatch(match.id, guest);
  setReady(match.id, guest, true);
  startMatch(match.id, host);
  return { host, guest, id: match.id };
}

const mineOf = (userId: string, matchId: string) =>
  listMatchesForUser(userId).find((entry) => entry.id === matchId);

describe('B51「轮到你」：大厅 yourTurn 与点对点提醒', () => {
  it('开局后在「你的对局」里只给当前行动者的 yourTurn 置真，等待房不带', () => {
    const { host, guest, id } = startedRoom();
    const waiting = createMatch('reversi', host, 'public', {});

    expect(mineOf(host.id, id)?.yourTurn).toBe(true);
    // 没轮到行动的一方不标（undefined，大厅按「进行中」显示）
    expect(mineOf(guest.id, id)?.yourTurn).toBeUndefined();
    // 等待中的房间还没有行动权
    expect(mineOf(host.id, waiting.id)?.yourTurn).toBeUndefined();
    // 公开大厅列表（listMatches）不带 yourTurn，也不暴露给没入座的人
    expect(listMatches('all').every((entry) => entry.yourTurn === undefined)).toBe(true);
  });

  it('行动权换手时只提醒新行动的真人；同人连走与终局不提醒，yourTurn 同步翻转', () => {
    const { host, guest, id } = startedRoom();
    const notices: Array<{ matchId: string; userId: string; seat: number; gameId: string }> = [];
    const onTurn = (payload: (typeof notices)[number]) => notices.push(payload);
    bus.on('turn', onTurn);
    try {
      for (let step = 0; step < 200; step += 1) {
        const row = getMatchRow(id)!;
        if (row.status !== 'active') break;
        const current = buildView(id, host.id).currentSeat;
        expect(current).not.toBeNull();
        const actor = current === 0 ? host : guest;
        const actorView = buildView(id, actor.id);
        const legal = (actorView.game as { legal: number[] }).legal;
        expect(legal.length).toBeGreaterThan(0);

        const before = notices.length;
        applyAction(id, actor, { type: 'move', cell: legal[0]! }, `b51-${step}`);
        const after = buildView(id, host.id);

        if (after.status === 'active' && after.currentSeat !== current) {
          // 换手：只多一条，且收件人就是新行动的座位玩家
          expect(notices.length).toBe(before + 1);
          const notice = notices[before]!;
          expect(notice.userId).toBe(after.currentSeat === 0 ? host.id : guest.id);
          expect(notice.seat).toBe(after.currentSeat);
          expect(notice.matchId).toBe(id);
          expect(notice.gameId).toBe('reversi');
        } else {
          // 同一玩家连走（对手无子可下）或终局：不提醒
          expect(notices.length).toBe(before);
        }

        // 大厅标记跟着当前行动权走：轮到谁谁 yourTurn
        expect(mineOf(host.id, id)?.yourTurn === true).toBe(
          after.status === 'active' && after.currentSeat === 0,
        );
        expect(mineOf(guest.id, id)?.yourTurn === true).toBe(
          after.status === 'active' && after.currentSeat === 1,
        );
      }
      // 这局（黑棋贪心第一手）必然走完；至少出现过一次换手提醒
      expect(getMatchRow(id)!.status).toBe('finished');
      expect(notices.length).toBeGreaterThan(0);
      expect(mineOf(host.id, id)).toBeUndefined();
    } finally {
      bus.off('turn', onTurn);
    }
  });
});
