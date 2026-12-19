import { gzipSync, gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import type { GameEvent, ReplayRound } from '@bgx/protocol';
import { db, tx } from './db.js';
import type { AnyGamePlugin } from './games/types.js';
import type { MatchRow } from './matches.js';
import { createRng } from './random.js';
import { AppError } from './errors.js';

type Description = ReturnType<NonNullable<AnyGamePlugin['replay']>['describe']>;
type Frame = { seq: number; metadata: string };
type Step = { seq: number; logCount: number; round: number | null };
type Index = { steps: Step[]; rounds: ReplayRound[] };
const indexes = new Map<string, Index>();
const MAX_ACTIONS = 20_000;
const incompatible = () => new AppError('replay_incompatible', '此旧对局的记录与当前规则不一致，不能可靠回放', 409);

export function recordReplayFrame(
  matchId: string, seq: number, engine: AnyGamePlugin, state: unknown, events: GameEvent[] = [],
): void {
  if (!engine.replay) return;
  const undo = events.find((event) => event.type === 'undo');
  if (undo && Number.isInteger(undo.restoredActionSeq)) {
    db.prepare('DELETE FROM match_replay_frames WHERE match_id = ? AND state_seq > ?')
      .run(matchId, Number(undo.restoredActionSeq));
    indexes.delete(matchId);
    return;
  }
  const snapshot = engine.replay.snapshot(state);
  const metadata = engine.replay.describe(snapshot);
  db.prepare(`INSERT OR REPLACE INTO match_replay_frames
    (match_id, seq, state_seq, metadata, snapshot) VALUES (?, ?, ?, ?, ?)`)
    .run(matchId, seq, metadata.actionSeq, JSON.stringify(metadata), gzipSync(JSON.stringify(snapshot)));
  indexes.delete(matchId);
}

export function hasReplayFrames(matchId: string): boolean {
  return !!db.prepare('SELECT 1 FROM match_replay_frames WHERE match_id = ? LIMIT 1').get(matchId);
}

/** Reconstruct old matches only when every action and the final state verify exactly. */
function recoverReplay(row: MatchRow, engine: AnyGamePlugin, playerCount: number): void {
  if (!engine.replay) throw new AppError('replay_unsupported', '此游戏暂不支持回放', 409);
  const actions = db.prepare('SELECT seq, seat, payload, created_at FROM match_actions WHERE match_id = ? ORDER BY seq LIMIT ?')
    .all(row.id, MAX_ACTIONS + 1) as Array<{ seq: number; seat: number; payload: string; created_at: number }>;
  if (!actions.length || actions.length > MAX_ACTIONS) throw incompatible();
  let state: unknown;
  const frames: Array<{ seq: number; state: unknown; events: GameEvent[] }> = [];
  try {
    state = engine.setup(
      playerCount,
      engine.optionSchema.parse({ ...engine.defaultOptions, ...JSON.parse(row.options) }),
      createRng(row.seed || row.id),
    );
    frames.push({ seq: Number(actions[0]!.seq) - 1, state, events: [] });
    for (const action of actions) {
      const parsed = engine.actionSchema.parse(JSON.parse(action.payload));
      const result = engine.reduce(state, Number(action.seat), parsed, {
        now: Number(action.created_at), rng: createRng(`${row.seed || row.id}:${action.seq}`),
      });
      if (!result.ok) throw incompatible();
      state = result.state;
      frames.push({ seq: Number(action.seq), state, events: result.events });
    }
    const canonical = (value: unknown): unknown => JSON.parse(JSON.stringify(engine.replay!.snapshot(value)),
      (key, item) => key === 'seq' ? undefined : item);
    if (!isDeepStrictEqual(canonical(state), canonical(JSON.parse(row.state)))) throw incompatible();
  } catch {
    throw incompatible();
  }
  tx(() => {
    for (const frame of frames) recordReplayFrame(row.id, frame.seq, engine, frame.state, frame.events);
  });
}

export function replayIndex(row: MatchRow, engine: AnyGamePlugin, playerCount: number): Index {
  if (row.status !== 'finished' || row.aborted) throw new AppError('replay_not_finished', '仅已完整结束的对局开放回放', 409);
  if (!engine.replay) throw new AppError('replay_unsupported', '此游戏暂不支持回放', 409);
  const cached = indexes.get(row.id);
  if (cached) return cached;
  if (!hasReplayFrames(row.id)) recoverReplay(row, engine, playerCount);
  const frames = db.prepare('SELECT seq, metadata FROM match_replay_frames WHERE match_id = ? ORDER BY seq')
    .all(row.id) as Frame[];
  const steps: Step[] = [];
  const rounds: ReplayRound[] = [];
  let previousCount = 0;
  let roundKey: number | undefined;
  for (const frame of frames) {
    const meta = JSON.parse(frame.metadata) as Description;
    if (meta.stepVersion === 2) {
      if (meta.round && meta.round.key !== roundKey) {
        roundKey = meta.round.key;
        rounds.push({ round: rounds.length + 1, year: meta.round.year, month: meta.round.month, step: steps.length });
      }
      steps.push({ seq: frame.seq, logCount: meta.logCount, round: rounds.length || null });
      previousCount = meta.logCount;
      continue;
    }
    const firstCount = Math.min(previousCount + 1, meta.logCount);
    for (let count = firstCount; count <= meta.logCount; count++) {
      if (meta.round && meta.round.key !== roundKey && count > meta.round.logIndex) {
        roundKey = meta.round.key;
        rounds.push({ round: rounds.length + 1, year: meta.round.year, month: meta.round.month, step: steps.length });
      }
      steps.push({ seq: frame.seq, logCount: count, round: rounds.length || null });
    }
    previousCount = meta.logCount;
  }
  if (!steps.length) throw incompatible();
  const index = { steps, rounds };
  if (indexes.size >= 8) indexes.delete(indexes.keys().next().value!);
  indexes.set(row.id, index);
  return index;
}

export function replayFrame(row: MatchRow, engine: AnyGamePlugin, playerCount: number, step: number, seat: number) {
  const index = replayIndex(row, engine, playerCount);
  const marker = index.steps[step];
  if (!marker) throw new AppError('replay_bad_step', '回放步骤超出范围', 400);
  if (!Number.isInteger(seat) || seat < 0 || seat >= playerCount) throw new AppError('replay_bad_seat', '回放视角不存在', 400);
  const frame = db.prepare('SELECT snapshot FROM match_replay_frames WHERE match_id = ? AND seq = ?')
    .get(row.id, marker.seq) as { snapshot: Uint8Array } | undefined;
  if (!frame) throw incompatible();
  const state = JSON.parse(gunzipSync(frame.snapshot, { maxOutputLength: 16 * 1024 * 1024 }).toString('utf8'));
  return { game: engine.replay!.project(state, seat, marker.logCount), step, totalSteps: index.steps.length,
    rounds: index.rounds, currentRound: marker.round };
}
