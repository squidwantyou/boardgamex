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
  createMatch,
  getMatchRow,
  getSummary,
  listMatches,
  rematch,
  startMatch,
} from './matches.js';
import { getPlayerProfile } from './profiles.js';
import { registerGame } from './games/registry.js';
import { plugin } from './games/yatzy/index.js';
import { YATZY_CATEGORIES } from '@bgx/protocol/games/yatzy';

registerGame(plugin);

describe('单人模式：Yatzy 接入框架', () => {
  it('单人房可选公开或私密；公开房进大厅并可旁观，等待期不自动开局', () => {
    const host = createUser('单人玩家');
    const publicMatch = createMatch('yatzy', host, 'public', {});

    expect(publicMatch.solo).toBe(true);
    expect(publicMatch.visibility).toBe('public');
    expect(publicMatch.minPlayers).toBe(1);
    expect(publicMatch.maxPlayers).toBe(1);
    expect(publicMatch.playerCount).toBe(1);
    expect(getMatchRow(publicMatch.id)!.status).toBe('waiting');
    expect(getSummary(publicMatch.id)!.visibility).toBe('public');
    expect(listMatches('all').some((match) => match.id === publicMatch.id)).toBe(true);

    const hostView = buildView(publicMatch.id, host.id);
    expect(hostView.solo).toBe(true);
    expect(hostView.game).toBeNull();
    expect(hostView.you).toEqual({ userId: host.id, seat: 0, spectator: false });

    const spectator = createUser('围观群众');
    const spectatorView = buildView(publicMatch.id, spectator.id);
    expect(spectatorView.you).toEqual({
      userId: spectator.id,
      seat: null,
      spectator: true,
    });

    const privateMatch = createMatch('yatzy', host, 'private', {});
    expect(privateMatch.visibility).toBe('private');
    expect(listMatches('all').some((match) => match.id === privateMatch.id)).toBe(false);
  });

  it('房主开始后进入 active，单人没有认输，回合属于 0 号座', () => {
    const host = createUser('单人玩家');
    const summary = createMatch('yatzy', host, 'public', {});
    startMatch(summary.id, host);

    const view = buildView(summary.id, host.id);
    expect(view.status).toBe('active');
    expect(view.solo).toBe(true);
    expect(view.currentSeat).toBe(0);
    expect(view.canResign).toBe(false);
    expect(view.game).not.toBeNull();
    if (!view.game || view.game.finished) throw new Error('expected an active Yatzy view');
    expect(view.game.round).toBe(1);
    expect(view.game.dice).toHaveLength(5);
    expect(view.game.total).toBe(0);
  });

  it('填满十五格后结束，个人主页记为单人而非胜负', () => {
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
    expect(next.solo).toBe(true);
    expect(next.playerCount).toBe(1);
    expect(buildView(nextId, host.id).game).toBeNull();
  });
});
