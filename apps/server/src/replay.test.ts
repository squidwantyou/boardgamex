import { afterAll, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import type { SeasonsAction, SeasonsGameView } from '@bgx/seasons/protocol/seasons';
import type { SeasonsState } from '@bgx/seasons/server/engine.js';
// Vite 5 does not recognize this prefix-only builtin; this is the real Node SQLite module.
vi.mock('node:sqlite', () => process.getBuiltinModule('node:sqlite'));
vi.mock('./config.js', async (original) => {
  const module = await original<typeof import('./config.js')>();
  return { config: { ...module.config, dbPath: ':memory:' } };
});
import { db, createUser, type UserRow } from './db.js';
import { applyAction, buildReplay, createMatch, getMatchRow, joinMatch, setReady, startMatch } from './matches.js';
import { replayIndex } from './replay.js';
import { getGame, registerGame } from './games/registry.js';
import { getPlayerProfile } from './profiles.js';
import { plugin } from '@bgx/seasons/server';
import { registerHttp } from './http.js';

const users = [createUser('A'), createUser('B')];
registerGame(plugin);
let serial = 0;
let rooms = 0;
function start() {
  const room = createMatch('seasons', users[0]!, 'private', { extensions: ['base', 'ext1', 'ext2', 'promo'] });
  joinMatch(room.id, users[1]!);
  setReady(room.id, users[1]!, true);
  db.prepare('UPDATE matches SET seed = ? WHERE id = ?').run('replay-suite-' + ++rooms, room.id);
  startMatch(room.id, users[0]!);
  return room.id;
}
function action(id: string, seat: number, value: SeasonsAction, user?: UserRow) {
  return applyAction(id, user ?? users[seat]!, value, 'replay-test-' + ++serial);
}
function finish(id: string, stopAtPlay = false) {
  for (let index = 0; index < 1000; index++) {
    const row = getMatchRow(id)!;
    if (row.status === 'finished') return;
    const state = JSON.parse(row.state) as SeasonsState;
    if (stopAtPlay && state.phase === 'play' && !state.pendingChoice && state.turnOwner !== null) return;
    if (state.phase === 'draft') {
      const seat = state.players.find((player) => player.drafted.length === state.draftRound)!.seat;
      action(id, seat, { type: 'draft-pick', cardUid: state.players[seat]!.draftHand[0]!.u });
    } else if (state.phase === 'organize' && !state.pendingChoice) {
      const me = state.players.find((player) => !player.organizeDone)!;
      const picked = new Set([...me.organizeYear1, ...me.organizeYear2]);
      const cards = me.drafted.filter((card) => !picked.has(card.u));
      action(id, me.seat, { type: 'organize', cardUids: cards.slice(0, 3).map((card) => card.u) as [number, number, number] });
    } else if (state.pendingChoice) {
      const pending = state.pendingChoice;
      if (pending.key === 'die_draw_bonus') action(id, pending.choosingSeat, { type: 'resolve-choice', choice: 'normal' });
      else if (pending.key === 'draft_twist') action(id, pending.choosingSeat, {
        type: 'resolve-choice', choice: { uid: state.pendingCards!.find((card) => card.i !== 73)!.u },
      });
      else if (pending.key === 'die_draw') action(id, pending.choosingSeat, { type: 'resolve-choice', choice: [] });
      else if (pending.key === 'energy_swap') {
        const current = pending.options.current as Record<string, number>;
        const incoming = pending.options.incoming as Record<string, number>;
        let remaining = Number(pending.options.discardAmount);
        const discard = Object.fromEntries(['water', 'air', 'fire', 'earth'].map((element) => {
          const count = Math.min(remaining, (current[element] ?? 0) + (incoming[element] ?? 0));
          remaining -= count;
          return [element, count];
        }));
        action(id, pending.choosingSeat, { type: 'resolve-choice', choice: { discard } });
      }
      else throw new Error('unexpected pending ' + pending.key);
    } else if (state.turnOwner === null) {
      action(id, state.currentPicker, { type: 'draft-dice',
        dieIndex: state.season!.dice.findIndex((die) => die.pickedBy === null) });
    } else action(id, state.turnOwner, { type: 'end-turn' });
  }
  throw new Error('match did not finish');
}
afterAll(() => db.close());

describe('completed match replay', () => {
  it('records setup and actions atomically, forbids active-match access, and never returns raw state', () => {
    const id = start();
    expect(db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(id)?.n).toBe(1);
    expect(() => buildReplay(id, 'spectator', 0, 0)).toThrow(/完整结束/);
    const state = JSON.parse(getMatchRow(id)!.state) as SeasonsState;
    const first = state.players[0]!.draftHand[0]!;
    const sent = { type: 'draft-pick', cardUid: first.u } as const;
    action(id, 0, sent);
    const count = db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(id)?.n;
    expect(() => action(id, 0, { type: 'summon', cardUid: first.u })).toThrow();
    expect(db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(id)?.n).toBe(count);
    finish(id);
    const initial = buildReplay(id, 'spectator', 0, 0);
    const game = initial.view.game as SeasonsGameView;
    expect(game.phase).toBe('draft');
    expect(game.players[0]!.draftHand).toHaveLength(9);
    expect(game.players[1]!.draftHand).toBeNull();
    expect(game.log).toHaveLength(1);
    expect(game.log[0]!.seq).toBe(1);
    expect(initial).not.toHaveProperty('snapshot');
    expect(game).not.toHaveProperty('deck');
    expect(game).not.toHaveProperty('undo');
    expect(game).not.toHaveProperty('rngSeed');
    const other = buildReplay(id, 'spectator', 0, 1).view.game as SeasonsGameView;
    expect(other.players[0]!.draftHand).toBeNull();
    expect(other.players[1]!.draftHand).toHaveLength(9);
    expect(initial.rounds.length).toBeGreaterThan(10);
    for (const round of initial.rounds) {
      const jumped = buildReplay(id, 'spectator', round.step, 1);
      expect(jumped.currentRound).toBe(round.round);
      expect((jumped.view.game as SeasonsGameView).turnOwner).toBeNull();
      expect((jumped.view.game as SeasonsGameView).dice.every((die) => !die.picked)).toBe(true);
      expect(round.month).toBeGreaterThanOrEqual(1);
      expect(round.month).toBeLessThanOrEqual(12);
    }
    const last = buildReplay(id, 'spectator', initial.totalSteps - 1, 0);
    expect((last.view.game as SeasonsGameView).phase).toBe('ended');
    expect((last.view.game as SeasonsGameView).canUndo).toBe(false);
    expect(() => buildReplay(id, 'spectator', initial.totalSteps, 0)).toThrow(/步骤/);
    expect(() => buildReplay(id, 'spectator', 0, 3)).toThrow(/视角/);
    expect(buildReplay(id, 'spectator', 0, 0)).toEqual(initial);
  });
  it('old completed matches can be recovered only after exact action/final-state verification', () => {
    const id = start();
    finish(id);
    db.prepare('DELETE FROM match_replay_frames WHERE match_id = ?').run(id);
    const row = getMatchRow(id)!;
    const index = replayIndex(row, getGame('seasons'), 2);
    expect(index.steps.length).toBeGreaterThan(50);
    expect(buildReplay(id, 'guest', 0, 1).view.game).toHaveProperty('phase', 'draft');
    const bad = start();
    finish(bad);
    db.prepare('DELETE FROM match_replay_frames WHERE match_id = ?').run(bad);
    const broken = JSON.parse(getMatchRow(bad)!.state) as SeasonsState;
    broken.players[0]!.crystals += 1234;
    db.prepare('UPDATE matches SET state = ? WHERE id = ?').run(JSON.stringify(broken), bad);
    expect(() => buildReplay(bad, 'guest', 0, 0)).toThrow(/不能可靠回放/);
    expect(db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(bad)?.n).toBe(0);
  });
  it('v2 uses one real frame per atomic action, including draft actions with no new log', () => {
    const id = start();
    const before = JSON.parse(getMatchRow(id)!.state) as SeasonsState;
    action(id, 0, { type: 'draft-pick', cardUid: before.players[0]!.draftHand[0]!.u });
    finish(id);
    const frames = db.prepare('SELECT seq, metadata FROM match_replay_frames WHERE match_id = ? ORDER BY seq')
      .all(id) as Array<{ seq: number; metadata: string }>;
    const index = replayIndex(getMatchRow(id)!, getGame('seasons'), 2);
    expect(index.steps).toHaveLength(frames.length);
    expect(index.steps.map((step) => step.seq)).toEqual(frames.map((frame) => frame.seq));
    expect(index.steps[1]!.logCount).toBe(index.steps[0]!.logCount);
    const draft = buildReplay(id, 'guest', 1, 0).view.game as SeasonsGameView;
    expect(draft.players[0]!.drafted).toHaveLength(1);
    expect(draft.players[1]!.drafted).toBeNull();
    for (let i = 0; i < frames.length; i++) {
      expect(index.steps[i]!.logCount).toBe(JSON.parse(frames[i]!.metadata).logCount);
      expect(JSON.parse(frames[i]!.metadata).stepVersion).toBe(2);
    }
  });
  it('legacy saved snapshots retain their per-log index without pretending to have intermediate states', () => {
    const id = start();
    finish(id);
    const frames = db.prepare('SELECT seq, metadata FROM match_replay_frames WHERE match_id = ? ORDER BY seq')
      .all(id) as Array<{ seq: number; metadata: string }>;
    let count = 0;
    let expected = 0;
    for (const frame of frames) {
      const metadata = JSON.parse(frame.metadata);
      delete metadata.stepVersion;
      expected += Math.max(1, metadata.logCount - count);
      count = metadata.logCount;
      db.prepare('UPDATE match_replay_frames SET metadata = ? WHERE match_id = ? AND seq = ?')
        .run(JSON.stringify(metadata), id, frame.seq);
    }
    const index = replayIndex(getMatchRow(id)!, getGame('seasons'), 2);
    expect(index.steps).toHaveLength(expected);
    expect(index.steps.length).toBeGreaterThan(frames.length);
    expect(buildReplay(id, 'guest', expected - 1, 1).view.game).toHaveProperty('phase', 'ended');
  });
  it('undo removes abandoned frames and duplicate network sends cannot duplicate replay steps', () => {
    const id = start();
    finish(id, true);
    const state = JSON.parse(getMatchRow(id)!.state) as SeasonsState;
    const seat = state.turnOwner!;
    const before = Number(db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(id)?.n);
    action(id, seat, { type: 'use-badge', badgeType: 3 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(id)?.n).toBe(before + 1);
    action(id, seat, { type: 'undo' });
    expect(db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(id)?.n).toBe(before);
    const actionId = 'idempotent-' + ++serial;
    for (let repeat = 0; repeat < 2; repeat++) {
      applyAction(id, users[seat]!, { type: 'use-badge', badgeType: 3 }, actionId);
    }
    expect(db.prepare('SELECT COUNT(*) AS n FROM match_replay_frames WHERE match_id = ?').get(id)?.n).toBe(before + 1);
    finish(id);
    const replay = buildReplay(id, 'guest', 0, seat);
    const final = buildReplay(id, 'guest', replay.totalSteps - 1, seat).view.game as SeasonsGameView;
    expect(final.players[seat]!.badgesUsed).toBe(1);
    expect(final.log.filter((entry) => entry.t === 'badge')).toHaveLength(1);
  });
  it('profile history marks replay only for finished, non-aborted matches with a replay-capable game', () => {
    const id = start();
    finish(id);
    const item = getPlayerProfile(users[0]!.id, users[0]!.id).matches.find((entry) => entry.matchId === id)!;
    expect(item.replay).toBe(true);
    db.prepare('UPDATE matches SET aborted = 1 WHERE id = ?').run(id);
    const aborted = getPlayerProfile(users[0]!.id, users[0]!.id).matches.find((entry) => entry.matchId === id)!;
    expect(aborted.replay).toBe(false);
    const active = start();
    const playing = getPlayerProfile(users[0]!.id, users[0]!.id).matches.find((entry) => entry.matchId === active)!;
    expect(playing.replay).toBe(false);
  });
  it('HTTP replay is read-only, validates inputs and blocks active/aborted matches', async () => {
    const app = Fastify();
    await app.register(cookie);
    await registerHttp(app);
    const id = start();
    const denied = await app.inject('/api/matches/' + id + '/replay?step=0&seat=0');
    expect(denied.statusCode).toBe(409);
    finish(id);
    const response = await app.inject('/api/matches/' + id + '/replay?step=0&seat=1');
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.json().view.you.seat).toBe(1);
    expect(response.json().view.game.players[1].draftHand).toHaveLength(9);
    for (const query of ['step=-1', 'step=0.5', 'seat=4', 'step=90000000', 'seat=foo']) {
      expect((await app.inject('/api/matches/' + id + '/replay?' + query)).statusCode).not.toBe(200);
    }
    db.prepare('UPDATE matches SET aborted = 1 WHERE id = ?').run(id);
    expect((await app.inject('/api/matches/' + id + '/replay')).statusCode).toBe(409);
    await app.close();
  });
});
