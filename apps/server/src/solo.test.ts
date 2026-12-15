import { describe, expect, it, vi } from 'vitest';

vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});

import { createUser } from './db.js';
import {
  abortMatch,
  applyAction,
  buildView,
  createMatch,
  getMatchRow,
  getSummary,
  joinMatch,
  listMatches,
  rematch,
  setReady,
  startMatch,
} from './matches.js';
import { getPlayerProfile } from './profiles.js';
import { registerGame } from './games/registry.js';
import { plugin } from './games/yatzy/index.js';
import { plugin as reversiPlugin } from './games/reversi/index.js';
import { YATZY_CATEGORIES } from '@bgx/protocol/games/yatzy';

registerGame(plugin);
registerGame(reversiPlugin);

describe('Yatzy 1–4 人接入框架', () => {
  it('房间可选公开或私密；公开房进大厅并可旁观，等待期不自动开局', () => {
    const host = createUser('单人玩家');
    const publicMatch = createMatch('yatzy', host, 'public', {});

    expect(publicMatch.solo).toBe(false);
    expect(publicMatch.visibility).toBe('public');
    expect(publicMatch.minPlayers).toBe(1);
    expect(publicMatch.maxPlayers).toBe(4);
    expect(publicMatch.playerCount).toBe(1);
    expect(getMatchRow(publicMatch.id)!.status).toBe('waiting');
    expect(getSummary(publicMatch.id)!.visibility).toBe('public');
    expect(listMatches('all').some((match) => match.id === publicMatch.id)).toBe(true);

    const hostView = buildView(publicMatch.id, host.id);
    expect(hostView.solo).toBe(false);
    expect(hostView.game).toBeNull();
    expect(hostView.you).toEqual({ userId: host.id, seat: 0, spectator: false, team: null });

    const spectator = createUser('围观群众');
    const spectatorView = buildView(publicMatch.id, spectator.id);
    expect(spectatorView.you).toEqual({
      userId: spectator.id,
      seat: null,
      spectator: true,
      team: null,
    });

    const privateMatch = createMatch('yatzy', host, 'private', {});
    expect(privateMatch.visibility).toBe('private');
    expect(listMatches('all').some((match) => match.id === privateMatch.id)).toBe(false);
  });

  it('一人开局后仍是同时行动，没有当前座位，也没有认输', () => {
    const host = createUser('单人玩家');
    const summary = createMatch('yatzy', host, 'public', {});
    startMatch(summary.id, host);

    const view = buildView(summary.id, host.id);
    expect(view.status).toBe('active');
    expect(view.solo).toBe(false);
    expect(view.currentSeat).toBeNull();
    expect(view.canResign).toBe(false);
    expect(view.game).not.toBeNull();
    if (!view.game || view.game.finished) throw new Error('expected an active Yatzy view');
    expect(view.game.round).toBe(1);
    expect(view.game.players).toHaveLength(1);
    expect(view.game.players[0].dice).toHaveLength(5);
    expect(view.game.players[0].total).toBe(0);
  });

  it('一个人填满十五格后，个人主页仍记为单人而非胜负', () => {
    const host = createUser('单人玩家');
    const summary = createMatch('yatzy', host, 'public', {});
    startMatch(summary.id, host);

    for (const [index, category] of YATZY_CATEGORIES.entries()) {
      applyAction(summary.id, host, { type: 'score', category }, `solo-${index}`);
    }

    const row = getMatchRow(summary.id)!;
    expect(row.status).toBe('finished');
    expect(row.aborted).toBe(0);

    const view = buildView(summary.id, host.id);
    expect(view.status).toBe('finished');
    expect(view.winner).toBeNull();
    expect(view.game?.finished).toBe(true);
    expect(view.game?.players[0].finished).toBe(true);

    const profile = getPlayerProfile(host.id, host.id);
    const match = profile.matches.find((item) => item.matchId === summary.id)!;
    expect(match.solo).toBe(true);
    expect(match.result).toBe('solo');
    expect(match.opponentName).toBeNull();
    expect(profile.stats).toMatchObject({
      total: 1,
      wins: 0,
      losses: 0,
      draws: 0,
      solo: 1,
      active: 0,
    });

    const nextId = rematch(summary.id, host);
    const next = getSummary(nextId)!;
    expect(next.status).toBe('waiting');
    expect(next.visibility).toBe('public');
    expect(next.solo).toBe(false);
    expect(next.playerCount).toBe(1);
    expect(buildView(nextId, host.id).game).toBeNull();
  });

  it('两个人可以同时填分；先填的人等待，下一轮一起重置', () => {
    const host = createUser('房主甲');
    const guest = createUser('玩家乙');
    const summary = createMatch('yatzy', host, 'public', {});
    joinMatch(summary.id, guest);
    setReady(summary.id, guest, true);
    startMatch(summary.id, host);

    const started = buildView(summary.id, host.id);
    expect(started.status).toBe('active');
    expect(started.game?.players).toHaveLength(2);
    expect(started.currentSeat).toBeNull();

    applyAction(summary.id, host, { type: 'score', category: 'chance' }, 'multi-0');
    const waiting = buildView(summary.id, guest.id);
    expect(waiting.game?.round).toBe(1);
    expect(waiting.game?.players[0].waiting).toBe(true);
    expect(waiting.game?.players[1].waiting).toBe(false);
    expect(waiting.game?.players[0].dice).toEqual([]);

    applyAction(summary.id, guest, { type: 'score', category: 'chance' }, 'multi-1');
    const next = buildView(summary.id, host.id);
    expect(next.game?.round).toBe(2);
    expect(next.game?.players.every((player) => !player.waiting)).toBe(true);
    expect(next.game?.players[0].dice).toHaveLength(5);
    expect(next.game?.players[1].dice).toHaveLength(5);

    abortMatch(summary.id, host);
  });
});

describe('重开对局：发起者成为新房主', () => {
  it('非房主发起重开也能直接开始，不再卡在等待页', () => {
    const host = createUser('房主甲');
    const guest = createUser('玩家乙');
    const summary = createMatch('reversi', host, 'public', {});
    joinMatch(summary.id, guest);
    setReady(summary.id, guest, true);
    startMatch(summary.id, host);
    abortMatch(summary.id, host);

    const nextId = rematch(summary.id, guest);
    const next = getSummary(nextId)!;
    expect(next.hostId).toBe(guest.id);
    expect(next.playerCount).toBe(2);
    expect(next.status).toBe('waiting');

    setReady(nextId, host, true);
    startMatch(nextId, guest);
    expect(getMatchRow(nextId)!.status).toBe('active');
    expect(getMatchRow(nextId)!.host_id).toBe(guest.id);
  });
});

describe('Yatzy AI 对手', () => {
  it('开局按选项补 AI 座位，AI 会自动完成自己的回合', { timeout: 10000 }, async () => {
    const host = createUser('和 AI 玩的人');
    const summary = createMatch('yatzy', host, 'public', { opponents: '1' });
    const started = startMatch(summary.id, host);

    expect(started.playerCount).toBe(2);
    expect(started.players.filter((player) => player.bot)).toHaveLength(1);
    expect(started.players[1].userId.startsWith('bot:')).toBe(true);

    const waitFor = async (predicate: () => boolean) => {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (predicate()) return true;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return false;
    };

    expect(
      await waitFor(() => {
        const game = buildView(summary.id, host.id).game;
        return !!game && game.players[1].waiting;
      }),
    ).toBe(true);

    const afterBot = buildView(summary.id, host.id).game;
    if (!afterBot) throw new Error('expected a game');
    expect(Object.values(afterBot.players[1].scores).filter((value) => value !== null)).toHaveLength(1);
    expect(Object.values(afterBot.players[0].scores).filter((value) => value !== null)).toHaveLength(0);

    applyAction(summary.id, host, { type: 'score', category: 'chance' }, 'human-chance');
    expect(
      await waitFor(() => {
        const game = buildView(summary.id, host.id).game;
        return !!game && Object.values(game.players[1].scores).filter((value) => value !== null).length >= 2;
      }),
    ).toBe(true);
  });
});
